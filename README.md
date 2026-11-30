# komodo

A minimal Hono server with an AI Telegram bot webhook (DeepSeek via the AI SDK).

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
| `DEEPSEEK_API_KEY` | DeepSeek key from the [DeepSeek Platform](https://platform.deepseek.com/api_keys) |
| `DEEPSEEK_MODEL` | Optional model id, defaults to the cheap `deepseek-flash` |
| `PORT` | HTTP port, defaults to `3000` |

## Telegram webhook

`POST /telegram/webhook` receives one JSON-serialized
[`Update`](https://core.telegram.org/bots/api#update) per request and answers the
message with a generated reply: `text`/`caption` is sent to
[`deepseek-flash`](https://ai-sdk.dev/providers/ai-sdk-providers/deepseek) through
[`generateText`](https://ai-sdk.dev/docs/reference/ai-sdk-core/generate-text), and
the answer comes back via `sendMessage` (chunked at 4096 characters). While the
model is working the bot sends a `typing` chat action. Non-text messages get a
short "text only" notice.

The webhook answers `200` right away and generates in the background, so a slow
model response never makes Telegram retry the update.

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
