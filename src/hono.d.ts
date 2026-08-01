import type { MiddlewareHandler } from 'hono'
import type { CookieSessionOptions } from './express.js'

/** Hono accepts string keys only; Keygrip objects are an Express-only feature. */
export interface HonoCookieSessionOptions extends Omit<CookieSessionOptions, 'keys'> {
  keys?: string[]
}

export declare function honoCookieSession(options?: HonoCookieSessionOptions): MiddlewareHandler
export default honoCookieSession
