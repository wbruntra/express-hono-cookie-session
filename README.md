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
  name: 'talent-manager',
  keys: [process.env.COOKIE_KEY],
  maxAge: 90 * 24 * 60 * 60 * 1000,
}))
// `req.session` behaves like cookie-session.
```

## Hono

```js
import { honoCookieSession } from 'express-hono-cookie-session/hono'

app.use(honoCookieSession({ name: 'talent-manager', keys: [process.env.COOKIE_KEY] }))
app.get('/', (c) => {
  const session = c.get('session')
  session.userId = '123'
  return c.json(session)
})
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
