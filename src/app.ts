import { Hono } from 'hono'
import { telegram } from './telegram.js'

const app = new Hono()

app.get('/', (c) => {
  return c.text('Hello Hono and Railway!')
})

app.get('/marxim', (c) => {
  return c.text('Freedom')
})

// POST /telegram/webhook — Telegram sends updates here.
app.route('/telegram', telegram)

export default app
