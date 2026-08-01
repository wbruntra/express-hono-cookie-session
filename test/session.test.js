import { test, expect } from 'bun:test'
import express from 'express'
import legacyCookieSession from 'cookie-session'
import { Hono } from 'hono'
import cookieSession, { sign } from '../src/express.js'
import { honoCookieSession } from '../src/hono.js'

const keys = ['current-key', 'previous-key']

function cookieHeader(response) {
  const setCookies = response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie')]
  return setCookies.filter(Boolean).map((cookie) => cookie.split(';', 1)[0]).join('; ')
}

function setCookies(response) {
  return response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie')].filter(Boolean)
}

async function requestExpress(app, cookie = '') {
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, () => resolve(listener))
  })
  try {
    return await fetch(`http://127.0.0.1:${server.address().port}/`, { headers: cookie ? { cookie } : {} })
  } finally {
    server.close()
  }
}

test('Express middleware has cookie-session-compatible session semantics', async () => {
  const app = express()
  app.use(cookieSession({ name: 'shared', keys }))
  app.get('/', (req, res) => {
    req.session.count = (req.session.count ?? 0) + 1
    res.json(req.session)
  })

  const first = await requestExpress(app)
  expect(await first.json()).toEqual({ count: 1 })
  const second = await requestExpress(app, cookieHeader(first))
  expect(await second.json()).toEqual({ count: 2 })
})

test('Express rejects a tampered signature and starts a new session', async () => {
  const app = express()
  app.use(cookieSession({ name: 'shared', keys }))
  app.get('/', (req, res) => {
    req.session.user = 'new-user'
    res.json(req.session)
  })

  const response = await requestExpress(app, 'shared=eyJ1c2VyIjoiYXR0YWNrZXIifQ==; shared.sig=not-a-signature')
  expect(await response.json()).toEqual({ user: 'new-user' })
  expect(cookieHeader(response)).not.toContain('eyJ1c2VyIjoiYXR0YWNrZXIifQ==')
})

test('Express accepts an old signing key and renews its signature with the current key', async () => {
  const legacy = express()
  legacy.use(legacyCookieSession({ name: 'shared', keys: [keys[1], keys[0]] }))
  legacy.get('/', (req, res) => {
    req.session.user = 'rotated'
    res.end()
  })
  const legacyResponse = await requestExpress(legacy)

  const replacement = express()
  replacement.use(cookieSession({ name: 'shared', keys }))
  replacement.get('/', (req, res) => res.json(req.session))
  const response = await requestExpress(replacement, cookieHeader(legacyResponse))

  expect(await response.json()).toEqual({ user: 'rotated' })
  expect(setCookies(response)).toHaveLength(1)
  expect(setCookies(response)[0]).toStartWith('shared.sig=')
})

test('Express clears both cookies when req.session is set to null', async () => {
  const app = express()
  app.use(cookieSession({ name: 'shared', keys }))
  app.get('/', (req, res) => {
    req.session = null
    res.status(204).end()
  })

  const response = await requestExpress(app)
  expect(setCookies(response)).toHaveLength(2)
  expect(setCookies(response).every((cookie) => cookie.includes('Expires=Thu, 01 Jan 1970'))).toBe(true)
})

test('Hono reads legacy cookie-session cookies and writes cookies it can read', async () => {
  const legacy = express()
  legacy.use(legacyCookieSession({ name: 'shared', keys }))
  legacy.get('/', (req, res) => {
    req.session.fromExpress = true
    res.end('ok')
  })
  const legacyResponse = await requestExpress(legacy)

  const hono = new Hono()
  hono.use(honoCookieSession({ name: 'shared', keys }))
  hono.get('/', (c) => {
    const session = c.get('session')
    session.fromHono = true
    return c.json(session)
  })
  const honoResponse = await hono.request('http://localhost/', { headers: { cookie: cookieHeader(legacyResponse) } })
  expect(await honoResponse.json()).toEqual({ fromExpress: true, fromHono: true })

  const replacement = express()
  replacement.use(cookieSession({ name: 'shared', keys }))
  replacement.get('/', (req, res) => res.json(req.session))
  const response = await requestExpress(replacement, cookieHeader(honoResponse))
  expect(await response.json()).toEqual({ fromExpress: true, fromHono: true })
})

test('Hono does not persist an untouched empty session, but clears a requested session', async () => {
  const app = new Hono()
  app.use(honoCookieSession({ name: 'shared', keys }))
  app.get('/empty', (c) => c.json(c.get('session')))
  app.get('/logout', (c) => {
    c.set('session', null)
    return c.body(null, 204)
  })

  const empty = await app.request('/empty')
  expect(await empty.json()).toEqual({})
  expect(setCookies(empty)).toEqual([])

  const logout = await app.request('/logout')
  expect(setCookies(logout)).toHaveLength(2)
  expect(setCookies(logout).every((cookie) => cookie.includes('Expires=Thu, 01 Jan 1970'))).toBe(true)
})

test('Hono renews an old key signature when the session is unchanged', async () => {
  const legacy = express()
  legacy.use(legacyCookieSession({ name: 'shared', keys: [keys[1], keys[0]] }))
  legacy.get('/', (req, res) => {
    req.session.user = 'rotated'
    res.end()
  })
  const legacyResponse = await requestExpress(legacy)

  const app = new Hono()
  app.use(honoCookieSession({ name: 'shared', keys }))
  app.get('/', (c) => c.json(c.get('session')))
  const response = await app.request('http://localhost/', { headers: { cookie: cookieHeader(legacyResponse) } })

  expect(await response.json()).toEqual({ user: 'rotated' })
  const written = setCookies(response)
  expect(written).toHaveLength(1)
  expect(written[0]).toStartWith('shared.sig=')

  // The renewed signature must verify under the current key on the Express side.
  const replacement = express()
  replacement.use(cookieSession({ name: 'shared', keys: [keys[0]] }))
  replacement.get('/', (req, res) => res.json(req.session))
  const renewedCookie = [cookieHeader(legacyResponse).split('; ')[0], written[0].split(';', 1)[0]].join('; ')
  const verified = await requestExpress(replacement, renewedCookie)
  expect(await verified.json()).toEqual({ user: 'rotated' })
})

test('Hono clears a tampered signature cookie', async () => {
  const app = new Hono()
  app.use(honoCookieSession({ name: 'shared', keys }))
  app.get('/', (c) => c.json(c.get('session')))

  const response = await app.request('http://localhost/', {
    headers: { cookie: 'shared=eyJ1c2VyIjoiYXR0YWNrZXIifQ==; shared.sig=%%%' },
  })
  expect(await response.json()).toEqual({})
  const written = setCookies(response)
  expect(written).toHaveLength(1)
  expect(written[0]).toStartWith('shared.sig=')
  expect(written[0]).toContain('Expires=Thu, 01 Jan 1970')
})

test('Hono uses X-Forwarded-Proto to set Secure', async () => {
  const app = new Hono()
  app.use(honoCookieSession({ name: 'shared', keys }))
  app.get('/', (c) => {
    c.get('session').user = 'proxied'
    return c.json(c.get('session'))
  })

  const response = await app.request('http://localhost/', { headers: { 'x-forwarded-proto': 'https' } })
  expect(setCookies(response).every((cookie) => cookie.includes('Secure'))).toBe(true)
})

test('Cookie options render Secure, SameSite, and maxAge Expires', async () => {
  const app = express()
  app.use(cookieSession({ name: 'shared', keys, secure: true, sameSite: 'lax', maxAge: 3600000 }))
  app.get('/', (req, res) => {
    req.session.user = 'options'
    res.json(req.session)
  })

  const cookie = setCookies(await requestExpress(app)).find((c) => c.startsWith('shared='))
  expect(cookie).toContain('Secure')
  expect(cookie).toContain('SameSite=lax')
  expect(cookie).toMatch(/Expires=/)
})

test('The signing algorithm is configurable and round-trips', async () => {
  const app = express()
  app.use(cookieSession({ name: 'shared', keys, algorithm: 'sha256' }))
  app.get('/', (req, res) => {
    req.session.count = (req.session.count ?? 0) + 1
    res.json(req.session)
  })

  const first = await requestExpress(app)
  const second = await requestExpress(app, cookieHeader(first))
  expect(await second.json()).toEqual({ count: 2 })
})

test('A single secret works in place of a keys array', async () => {
  const app = express()
  app.use(cookieSession({ name: 'shared', secret: 'only-secret' }))
  app.get('/', (req, res) => {
    req.session.count = (req.session.count ?? 0) + 1
    res.json(req.session)
  })

  const first = await requestExpress(app)
  const second = await requestExpress(app, cookieHeader(first))
  expect(await second.json()).toEqual({ count: 2 })
})

test('A Keygrip-compatible keys object is used for signing and lookup', async () => {
  const calls = { sign: 0, index: 0 }
  const keygrip = {
    sign(data) {
      calls.sign += 1
      return sign(data, 'keygrip-key')
    },
    index(data, digest) {
      calls.index += 1
      return digest === sign(data, 'keygrip-key') ? 0 : -1
    },
  }
  const app = express()
  app.use(cookieSession({ name: 'shared', keys: keygrip }))
  app.get('/', (req, res) => {
    req.session.count = (req.session.count ?? 0) + 1
    res.json(req.session)
  })

  const first = await requestExpress(app)
  expect(calls.sign).toBeGreaterThan(0)
  const second = await requestExpress(app, cookieHeader(first))
  expect(await second.json()).toEqual({ count: 2 })
  expect(calls.index).toBeGreaterThan(0)
})

test('The built dist entry points load and expose the drop-in shape', async () => {
  const distExpress = await import('../dist/express.js')
  const distHono = await import('../dist/hono.js')
  expect(typeof distExpress.default).toBe('function')
  expect(typeof distExpress.parseCookies).toBe('function')
  expect(typeof distHono.honoCookieSession).toBe('function')
})
