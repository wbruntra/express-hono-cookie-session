import { test, expect } from 'bun:test'
import express from 'express'
import legacyCookieSession from 'cookie-session'
import { Hono } from 'hono'
import cookieSession from '../src/express.js'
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
