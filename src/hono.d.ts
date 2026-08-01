import type { MiddlewareHandler } from 'hono'
import type { CookieSessionOptions } from './express.js'

export declare function honoCookieSession(options?: CookieSessionOptions): MiddlewareHandler
export default honoCookieSession
