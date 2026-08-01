import { parseCookies, serializeCookie, serializeSession, deserializeSession } from './express.js'

const bytesToBase64 = (bytes) => {
  let string = ''
  for (const byte of bytes) string += String.fromCharCode(byte)
  return btoa(string)
}
const base64url = (value) => value.replace(/\//g, '_').replace(/\+/g, '-').replace(/=+$/g, '')
const hmacHash = (algorithm) => algorithm.toUpperCase().replace('SHA', 'SHA-')

function fromBase64url(value) {
  const padded = value.replace(/_/g, '/').replace(/-/g, '+').padEnd(Math.ceil(value.length / 4) * 4, '=')
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

async function importHmacKey(key, algorithm, usages) {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(key),
    { name: 'HMAC', hash: hmacHash(algorithm) },
    false,
    usages,
  )
}

async function sign(data, key, algorithm) {
  const cryptoKey = await importHmacKey(key, algorithm, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(data))
  return base64url(bytesToBase64(new Uint8Array(signature)))
}

/** Hono middleware compatible with sessions written by the Express middleware. */
export function honoCookieSession(options = {}) {
  const opts = { httpOnly: true, signed: true, ...options }
  const name = opts.name || 'session'
  const keys = opts.keys ?? (opts.secret ? [opts.secret] : undefined)
  const algorithm = opts.algorithm || 'sha1'
  if (opts.signed && (!Array.isArray(keys) || keys.length === 0)) throw new Error('.keys must be a non-empty array for Hono.')

  return async (c, next) => {
    const cookies = parseCookies(c.req.header('Cookie'))
    const value = cookies[name]
    const signature = cookies[`${name}.sig`]
    let session = {}
    let original = undefined
    let signatureIndex = 0
    let invalidSignature = false
    if (value && (!opts.signed || signature)) {
      signatureIndex = opts.signed ? await verify(`${name}=${value}`, signature, keys, algorithm) : 0
      if (signatureIndex >= 0) {
        try { session = deserializeSession(value); original = value } catch { /* start empty */ }
      } else {
        invalidSignature = true
      }
    }
    c.set('session', session)
    await next()

    const current = c.get('session')
    const secure = isSecure(c)
    const unsignedOptions = { ...opts, signed: false }
    const clearSig = () => c.header('Set-Cookie', serializeCookie(`${name}.sig`, '', unsignedOptions, secure), { append: true })
    if (current == null) {
      c.header('Set-Cookie', serializeCookie(name, '', opts, secure), { append: true })
      if (opts.signed) clearSig()
      return
    }
    const encoded = serializeSession(current)
    if (Object.keys(current).length && encoded !== original) {
      c.header('Set-Cookie', serializeCookie(name, encoded, opts, secure), { append: true })
      if (opts.signed) c.header('Set-Cookie', serializeCookie(`${name}.sig`, await sign(`${name}=${encoded}`, keys[0], algorithm), unsignedOptions, secure), { append: true })
    } else if (invalidSignature) {
      // Expire the tampered signature cookie left in the browser.
      if (opts.signed) clearSig()
    } else if (opts.signed && signatureIndex > 0) {
      // Session is unchanged but was signed with a rotated key; renew with the current key.
      c.header('Set-Cookie', serializeCookie(`${name}.sig`, await sign(`${name}=${encoded}`, keys[0], algorithm), unsignedOptions, secure), { append: true })
    }
  }
}

function isSecure(c) {
  const forwarded = c.req.header('X-Forwarded-Proto')
  if (forwarded) return forwarded.split(',', 1)[0].trim() === 'https'
  return new URL(c.req.url).protocol === 'https:'
}

async function verify(data, signature, keys, algorithm) {
  for (let index = 0; index < keys.length; index += 1) {
    try {
      const cryptoKey = await importHmacKey(keys[index], algorithm, ['verify'])
      // Web Crypto verifies the HMAC without exposing a string comparison.
      if (await crypto.subtle.verify('HMAC', cryptoKey, fromBase64url(signature), new TextEncoder().encode(data))) return index
    } catch {
      // A malformed signature is simply an invalid session cookie.
    }
  }
  return -1
}

export default honoCookieSession
