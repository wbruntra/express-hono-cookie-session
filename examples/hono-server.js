import { Hono } from 'hono'
import { honoCookieSession } from '../src/hono.js'

const app = new Hono()
app.use(honoCookieSession({ name: 'session', keys: ['replace-me'], maxAge: 90 * 24 * 60 * 60 * 1000 }))
app.get('/', (c) => {
  const session = c.get('session')
  session.visits = (session.visits || 0) + 1
  return c.json({ visits: session.visits })
})

export default app
