import { Hono } from 'hono'
import { timingSafeEqual } from 'node:crypto'

const TELEGRAM_API = 'https://api.telegram.org'
const MAX_TEXT_LENGTH = 4096
const SECRET_HEADER = 'X-Telegram-Bot-Api-Secret-Token'

/** The subset of the Telegram Bot API objects this bot needs. */
export type TelegramChat = {
  id: number
  type: 'private' | 'group' | 'supergroup' | 'channel'
  title?: string
  username?: string
  first_name?: string
}

export type TelegramMessage = {
  message_id: number
  date: number
  chat: TelegramChat
  text?: string
  caption?: string
  [key: string]: unknown
}

export type TelegramUpdate = {
  update_id: number
  message?: TelegramMessage
  edited_message?: TelegramMessage
  channel_post?: TelegramMessage
  edited_channel_post?: TelegramMessage
  [key: string]: unknown
}

type TelegramResponse<T> = {
  ok: boolean
  result?: T
  description?: string
  error_code?: number
}

/** Call any Bot API method and return its `result`. */
export async function callTelegram<T = unknown>(method: string, payload: Record<string, unknown>): Promise<T> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN is not set')

  const response = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })

  const data = (await response.json().catch(() => null)) as TelegramResponse<T> | null
  if (!response.ok || !data?.ok) {
    throw new Error(`Telegram ${method} failed (${response.status}): ${data?.description ?? response.statusText}`)
  }
  return data.result as T
}

/** Split long text into Bot API sized chunks without breaking surrogate pairs. */
export function splitText(text: string, limit = MAX_TEXT_LENGTH): string[] {
  if (text.length <= limit) return [text]

  const chunks: string[] = []
  let rest = text
  while (rest.length > limit) {
    let cut = limit
    const code = rest.charCodeAt(cut - 1)
    if (code >= 0xd800 && code <= 0xdbff) cut -= 1 // don't split an emoji / surrogate pair
    chunks.push(rest.slice(0, cut))
    rest = rest.slice(cut)
  }
  if (rest.length > 0) chunks.push(rest)
  return chunks
}

/** Send text back to the chat it came from. */
export async function sendEcho(chatId: number, text: string): Promise<void> {
  for (const chunk of splitText(text)) {
    await callTelegram('sendMessage', {
      chat_id: chatId,
      text: chunk,
      link_preview_options: { is_disabled: true },
    })
  }
}

/** Echo a message with no text (photo, sticker, voice, ...) by copying it. */
export async function copyEcho(chatId: number, messageId: number): Promise<void> {
  await callTelegram('copyMessage', {
    chat_id: chatId,
    from_chat_id: chatId,
    message_id: messageId,
  })
}

/** Echo the text or media of one incoming message. */
export async function echoMessage(message: TelegramMessage): Promise<void> {
  const text = message.text ?? message.caption
  if (typeof text === 'string' && text.length > 0) {
    await sendEcho(message.chat.id, text)
    return
  }
  await copyEcho(message.chat.id, message.message_id)
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

export const telegram = new Hono()

// Health check, handy when wiring the webhook up.
telegram.get('/webhook', (c) => c.json({ ok: true, webhook: 'telegram' }))

// Telegram POSTs one JSON-serialized Update per request here.
telegram.post('/webhook', async (c) => {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET
  if (secret) {
    const provided = c.req.header(SECRET_HEADER) ?? ''
    if (!safeEqual(provided, secret)) {
      return c.json({ ok: false, error: 'unauthorized' }, 401)
    }
  }

  let update: TelegramUpdate
  try {
    update = await c.req.json<TelegramUpdate>()
  } catch {
    return c.json({ ok: false, error: 'invalid json' }, 400)
  }

  const message = update.message ?? update.edited_message ?? update.channel_post ?? update.edited_channel_post

  // Always answer 2XX: a non-2XX makes Telegram retry the same update.
  if (!message) return c.json({ ok: true })

  try {
    await echoMessage(message)
  } catch (error) {
    console.error('Failed to echo update', update.update_id, error)
  }

  return c.json({ ok: true })
})
