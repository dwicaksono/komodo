# komodo

A minimal Hono server with an echo Telegram bot webhook.

## Setup

```sh
npm install
npm run dev
open http://localhost:3000
```

Variables (`.env` locally, service variables on Railway):

| Variable | Purpose |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Bot token from [@BotFather](https://t.me/BotFather) |
| `TELEGRAM_WEBHOOK_SECRET` | Optional secret, echoed back in `X-Telegram-Bot-Api-Secret-Token` |
| `PORT` | HTTP port, defaults to `3000` |

## Telegram webhook

`POST /telegram/webhook` receives one JSON-serialized
[`Update`](https://core.telegram.org/bots/api#update) per request and echoes the
message back to the chat it came from: `text`/`caption` via `sendMessage`
(chunked at 4096 characters), any other message type via `copyMessage`.

Requests whose `X-Telegram-Bot-Api-Secret-Token` header does not match
`TELEGRAM_WEBHOOK_SECRET` get `401`. If the variable is unset or empty the check
is skipped, so set it in production.

```sh
# point Telegram at the deployed bot (also registers the secret)
npm run webhook:set -- https://your-app.up.railway.app/telegram/webhook

# inspect the current webhook
npm run webhook:info

# remove it
curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" -d "url="
```

`GET /telegram/webhook` is a health check.

## Scripts

```sh
npm run dev        # tsx watch, loads .env
npm run build      # tsc -> dist
npm start          # node dist/index.js
```
