# express-hono-cookie-session

An npm-compatible, drop-in replacement for `cookie-session` that avoids its
deprecated `keygrip`/`tsscmp` dependency chain. It preserves the existing wire
format: Base64 JSON in `session` (or your configured name) and an HMAC signature
in `session.sig`. Existing Express cookies are therefore readable by Hono and
vice versa.

## Express

```js
import cookieSession from 'express-hono-cookie-session'

app.use(cookieSession({
  name: 'my-app-session',
  keys: [process.env.COOKIE_KEY],
  maxAge: 90 * 24 * 60 * 60 * 1000,
}))
// `req.session` behaves like cookie-session.
```

CommonJS applications can use the same drop-in shape:

```js
const cookieSession = require('express-hono-cookie-session')
```

## Hono

```js
import { honoCookieSession } from 'express-hono-cookie-session/hono'

app.use(honoCookieSession({ name: 'my-app-session', keys: [process.env.COOKIE_KEY] }))
app.get('/', (c) => {
  const session = c.get('session')
  session.userId = '123'
  return c.json(session)
})
```

```js
const { honoCookieSession } = require('express-hono-cookie-session/hono')
```

The same name, keys, signing algorithm (SHA-1 by default for `cookie-session`
compatibility), and cookie options must be used in both applications. Session
contents are signed but not encrypted; do not store secrets in them.

## Examples and verification

`examples/legacy-warning.cjs` is a minimal server that uses the old package.
`examples/reproduce-legacy-warning.cjs` drives that same two-request pattern
automatically; the second request reads a signed cookie and triggers `DEP0115`
in the legacy dependency.

```bash
node --trace-deprecation examples/reproduce-legacy-warning.cjs
```

```bash
bun test
```

The test suite verifies legacy `cookie-session` → Hono → replacement Express
interoperability.

## Package layout

- `src/express.js` and `src/express.d.ts`: Express middleware source and types.
- `src/hono.js` and `src/hono.d.ts`: Hono subpath middleware source and types.
- `test/`: Bun test suite.
- `examples/`: runnable applications, not included in the published package.
- `dist/`: generated ESM and CommonJS files published by npm.

Run `bun run build` before packing manually. `npm publish` runs `prepack`
automatically. Consumers use only the public package entry points:
`express-hono-cookie-session` and `express-hono-cookie-session/hono`.
