export interface CookieSessionOptions {
  name?: string
  keys?: string[]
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
