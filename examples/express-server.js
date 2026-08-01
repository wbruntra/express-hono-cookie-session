import express from 'express'
import cookieSession from '../src/express.js'

const app = express()
app.use(cookieSession({ name: 'session', keys: ['replace-me'], maxAge: 90 * 24 * 60 * 60 * 1000 }))
app.get('/', (req, res) => {
  req.session.visits = (req.session.visits || 0) + 1
  res.json({ visits: req.session.visits })
})
app.listen(3000)
