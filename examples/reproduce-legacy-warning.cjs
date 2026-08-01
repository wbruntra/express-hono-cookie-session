// A self-contained, two-request Express reproduction of Node's DEP0115 warning.
const express = require('express')
const cookieSession = require('cookie-session')

const app = express()
app.use(cookieSession({ name: 'session', keys: ['replace-me'] }))
app.get('/', (req, res) => {
  req.session.visits = (req.session.visits || 0) + 1
  res.json({ visits: req.session.visits })
})

const server = app.listen(0, async () => {
  try {
    const first = await fetch(`http://127.0.0.1:${server.address().port}/`)
    const cookie = first.headers.getSetCookie().map((item) => item.split(';', 1)[0]).join('; ')
    await fetch(`http://127.0.0.1:${server.address().port}/`, { headers: { cookie } })
  } finally {
    server.close()
  }
})
