import { parseCookies, serializeCookie, serializeSession, deserializeSession, keyIndex } from './index.js'

const bytesToBase64 = (bytes) => {
  let string = ''
  for (const byte of bytes) string += String.fromCharCode(byte)
  return btoa(string)
}
const base64url = (value) => value.replace(/\//g, '_').replace(/\+/g, '-').replace(/=+$/g, '')

async function sign(data, key, algorithm) {
  const keyData = new TextEncoder().encode(key)
  const cryptoKey = await crypto.subtle.importKey('raw', keyData, { name: 'HMAC', hash: algorithm.toUpperCase().replace('SHA', 'SHA-') }, false, ['sign'])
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
    if (value && (!opts.signed || signature)) {
      const index = opts.signed ? await verify(`${name}=${value}`, signature, keys, algorithm) : 0
      if (index >= 0) {
        try { session = deserializeSession(value); original = value } catch { /* start empty */ }
      }
    }
    c.set('session', session)
    await next()

    const current = c.get('session')
    const secure = new URL(c.req.url).protocol === 'https:'
    const unsignedOptions = { ...opts, signed: false }
    if (current == null) {
      c.header('Set-Cookie', serializeCookie(name, '', opts, secure), { append: true })
      if (opts.signed) c.header('Set-Cookie', serializeCookie(`${name}.sig`, '', unsignedOptions, secure), { append: true })
      return
    }
    const encoded = serializeSession(current)
    if (Object.keys(current).length && encoded !== original) {
      c.header('Set-Cookie', serializeCookie(name, encoded, opts, secure), { append: true })
      if (opts.signed) c.header('Set-Cookie', serializeCookie(`${name}.sig`, await sign(`${name}=${encoded}`, keys[0], algorithm), unsignedOptions, secure), { append: true })
    }
  }
}

async function verify(data, signature, keys, algorithm) {
  for (let index = 0; index < keys.length; index += 1) {
    if (await sign(data, keys[index], algorithm) === signature) return index
  }
  return -1
}

export default honoCookieSession
