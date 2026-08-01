import { createHmac, timingSafeEqual } from 'node:crypto'

const base64url = (value) => value.replace(/\//g, '_').replace(/\+/g, '-').replace(/=+$/g, '')
const toBase64 = (value) => Buffer.from(value, 'utf8').toString('base64')
const fromBase64 = (value) => Buffer.from(value, 'base64').toString('utf8')

function sign(data, key, algorithm = 'sha1') {
  return base64url(createHmac(algorithm, key).update(data).digest('base64'))
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}

function keyIndex(data, digest, keys, algorithm) {
  if (Array.isArray(keys)) {
    return keys.findIndex((key) => safeEqual(digest, sign(data, key, algorithm)))
  }
  // Supports a Keygrip-compatible object supplied by existing applications.
  return typeof keys?.index === 'function' ? keys.index(data, digest) : -1
}

function firstSignature(data, keys, algorithm) {
  return Array.isArray(keys) ? sign(data, keys[0], algorithm) : keys.sign(data)
}

function parseCookies(header = '') {
  const cookies = Object.create(null)
  for (const part of header.split(/;\s*/)) {
    const index = part.indexOf('=')
    if (index > 0) cookies[part.slice(0, index)] = part.slice(index + 1).replace(/^"|"$/g, '')
  }
  return cookies
}

function serializeCookie(name, value, options, secure) {
  const attributes = [`${name}=${value}`]
  const maxAge = value ? options.maxAge : null
  const expires = value ? options.expires : new Date(0)
  attributes.push(`Path=${options.path ?? '/'}`)
  if (maxAge) attributes.push(`Expires=${new Date(Date.now() + maxAge).toUTCString()}`)
  else if (expires) attributes.push(`Expires=${new Date(expires).toUTCString()}`)
  if (options.domain) attributes.push(`Domain=${options.domain}`)
  if (options.priority) attributes.push(`Priority=${String(options.priority).toLowerCase()}`)
  if (options.sameSite) attributes.push(`SameSite=${options.sameSite === true ? 'strict' : String(options.sameSite).toLowerCase()}`)
  if (options.secure ?? secure) attributes.push('Secure')
  if (options.httpOnly !== false) attributes.push('HttpOnly')
  if (options.partitioned) attributes.push('Partitioned')
  return attributes.join('; ')
}

class Session {
  #new = true
  #value

  constructor(value, isNew = true, original = undefined) {
    this.#new = isNew
    this.#value = original
    Object.assign(this, value)
  }

  get isNew() { return this.#new }
  get isPopulated() { return Object.keys(this).length > 0 }
  get isChanged() { return this.#new || this.#value !== serializeSession(this) }
}

function serializeSession(session) {
  return toBase64(JSON.stringify(session))
}

function deserializeSession(value) {
  const parsed = JSON.parse(fromBase64(value))
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new TypeError('Invalid session')
  return new Session(parsed, false, value)
}

/**
 * A drop-in Express replacement for `cookie-session`.
 * It writes the same `<name>` and `<name>.sig` cookies, including key rotation.
 */
export default function cookieSession(options = {}) {
  const opts = { overwrite: true, httpOnly: true, signed: true, ...options }
  const name = opts.name || 'session'
  const keys = opts.keys ?? (opts.secret ? [opts.secret] : undefined)
  const algorithm = opts.algorithm || 'sha1'
  if (opts.signed && !keys) throw new Error('.keys required.')

  return function cookieSessionMiddleware(req, res, next) {
    const requestCookies = parseCookies(req.headers.cookie)
    let session
    let signatureIndex = 0
    let invalidSignature = false
    let committed = false
    req.sessionOptions = Object.create(opts)

    Object.defineProperty(req, 'session', {
      configurable: true,
      enumerable: true,
      get() {
        if (session !== undefined) return session || null
        const value = requestCookies[name]
        const signature = requestCookies[`${name}.sig`]
        signatureIndex = signature ? keyIndex(`${name}=${value}`, signature, keys, algorithm) : -1
        const valid = value && (!req.sessionOptions.signed || signatureIndex >= 0)
        invalidSignature = Boolean(value && req.sessionOptions.signed && !valid)
        if (!valid) return (session = new Session({}))
        try { return (session = deserializeSession(value)) } catch { return (session = new Session({})) }
      },
      set(value) {
        if (value == null) return (session = null)
        if (typeof value === 'object' && !Array.isArray(value)) return (session = new Session(value))
        throw new Error('req.session can only be set as null or an object.')
      },
    })

    const writeSession = () => {
      if (committed || session === undefined) return
      committed = true
      const sessionOptions = req.sessionOptions
      const unsignedOptions = Object.assign(Object.create(sessionOptions), { signed: false })
      const secure = req.protocol === 'https' || Boolean(req.socket?.encrypted)
      const append = (cookie, cookieName) => {
        const headers = res.getHeader('Set-Cookie') || []
        const existing = Array.isArray(headers) ? headers : [headers]
        const retained = sessionOptions.overwrite && cookieName
          ? existing.filter((header) => !String(header).startsWith(`${cookieName}=`))
          : existing
        res.setHeader('Set-Cookie', [...retained, cookie])
      }
      if (session === null) {
        append(serializeCookie(name, '', sessionOptions, secure), name)
        if (sessionOptions.signed) append(serializeCookie(`${name}.sig`, '', unsignedOptions, secure), `${name}.sig`)
      } else if ((!session.isNew || session.isPopulated) && session.isChanged) {
        const value = serializeSession(session)
        append(serializeCookie(name, value, sessionOptions, secure), name)
        if (sessionOptions.signed) append(serializeCookie(`${name}.sig`, firstSignature(`${name}=${value}`, keys, algorithm), unsignedOptions, secure), `${name}.sig`)
      } else if (invalidSignature) {
        append(serializeCookie(`${name}.sig`, '', unsignedOptions, secure), `${name}.sig`)
      } else if (sessionOptions.signed && signatureIndex > 0) {
        const value = serializeSession(session)
        append(serializeCookie(`${name}.sig`, firstSignature(`${name}=${value}`, keys, algorithm), unsignedOptions, secure), `${name}.sig`)
      }
    }

    const originalWriteHead = res.writeHead
    res.writeHead = function patchedWriteHead(...args) {
      writeSession()
      return originalWriteHead.apply(this, args)
    }
    next()
  }
}

export { parseCookies, serializeCookie, serializeSession, deserializeSession, safeEqual, sign, keyIndex }
