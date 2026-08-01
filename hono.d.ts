import type { MiddlewareHandler } from 'hono'
import type { CookieSessionOptions } from './index.js'

export declare function honoCookieSession(options?: CookieSessionOptions): MiddlewareHandler
export default honoCookieSession
