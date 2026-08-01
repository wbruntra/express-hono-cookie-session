// Run with Node 22+ to see DEP0115 after a second request with these cookies.
const express = require('express')
const cookieSession = require('cookie-session')

const app = express()
app.use(cookieSession({ name: 'session', keys: ['replace-me'] }))
app.get('/', (req, res) => {
  req.session.visits = (req.session.visits || 0) + 1
  res.json({ visits: req.session.visits })
})
app.listen(3000, () => console.log('curl -c jar http://localhost:3000; curl -b jar http://localhost:3000'))
