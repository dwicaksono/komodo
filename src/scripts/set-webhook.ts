/**
 * Register (or inspect) this bot's Telegram webhook.
 *
 *   npm run webhook:set -- https://your-app.up.railway.app/telegram/webhook
 *   npm run webhook:info
 *
 * Reads TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET from .env (or the process env).
 */
try {
  process.loadEnvFile('.env')
} catch {
  // No .env file: rely on the environment (e.g. Railway variables).
}

const token = process.env.TELEGRAM_BOT_TOKEN
if (!token) {
  console.error('TELEGRAM_BOT_TOKEN is not set')
  process.exit(1)
}

const mode = process.argv[2] === 'info' ? 'info' : 'set'
const url = mode === 'info' ? undefined : (process.argv[2] ?? process.env.TELEGRAM_WEBHOOK_URL)
const secret = process.env.TELEGRAM_WEBHOOK_SECRET

async function call(method: string, payload?: Record<string, unknown>) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
  })
  const data = (await response.json()) as { ok: boolean; result?: unknown; description?: string }
  if (!data.ok) {
    console.error(`${method} failed: ${data.description ?? response.statusText}`)
    process.exit(1)
  }
  return data.result
}

if (mode === 'info') {
  console.log(JSON.stringify(await call('getWebhookInfo'), null, 2))
  process.exit(0)
}

if (!url) {
  console.error('Usage: npm run webhook:set -- https://<host>/telegram/webhook')
  process.exit(1)
}

const result = await call('setWebhook', {
  url,
  ...(secret ? { secret_token: secret } : {}),
  allowed_updates: ['message', 'edited_message', 'channel_post', 'edited_channel_post'],
})

console.log(`setWebhook: ${result === true ? 'ok' : JSON.stringify(result)}`)
console.log(`url: ${url}`)
console.log(`secret_token: ${secret ? 'configured' : 'not set'}`)
