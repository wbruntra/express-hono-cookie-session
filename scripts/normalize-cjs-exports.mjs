import { appendFile } from 'node:fs/promises'

// Bun preserves ESM's default export as `.default` in CommonJS output.
// Make `require('express-hono-cookie-session')` return the middleware function,
// matching cookie-session, while retaining named properties for Hono users.
const footer = '\nmodule.exports = Object.assign(module.exports.default, module.exports)\n'

await Promise.all([
  appendFile('dist/express.cjs', footer),
  appendFile('dist/hono.cjs', footer),
])
