import { honoCookieSession } from '../src/hono.js'

honoCookieSession({ keys: ['current-key', 'previous-key'] })
honoCookieSession({ secret: 'single-key' })

// Keygrip objects are supported by the Express entry point only.
// @ts-expect-error Hono requires a string array for key rotation and Web Crypto.
honoCookieSession({ keys: { sign: () => 'signature', index: () => 0 } })
