/**
 * A Keygrip-compatible signer, accepted for interop with existing apps.
 * When supplied instead of a string array, it is used verbatim for signing
 * and key-index lookup. Not supported by the Hono middleware, which requires
 * a non-empty `string[]`.
 */
export interface KeygripLike {
  sign(data: string): string
  index(data: string, digest: string): number
}

export interface CookieSessionOptions {
  name?: string
  keys?: string[] | KeygripLike
  secret?: string
  algorithm?: string
  signed?: boolean
  overwrite?: boolean
  httpOnly?: boolean
  secure?: boolean
  maxAge?: number
  expires?: Date
  path?: string
  domain?: string
  sameSite?: boolean | 'lax' | 'strict' | 'none'
  priority?: 'low' | 'medium' | 'high'
  partitioned?: boolean
}

export type ExpressSessionMiddleware = (req: any, res: any, next: (error?: unknown) => void) => void

declare function cookieSession(options?: CookieSessionOptions): ExpressSessionMiddleware
export default cookieSession
