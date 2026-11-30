import { Hono } from 'hono'

const app = new Hono()

app.get('/', (c) => {
  return c.text('Hello Hono and Railway!')
})

app.get('/marxim', (c) => {
  return c.text('Freedom')
})

export default app
