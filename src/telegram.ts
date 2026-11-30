import { Hono } from 'hono'
import { generateText } from 'ai'
import { deepSeek } from '@ai-sdk/deepseek'
import { timingSafeEqual } from 'node:crypto'

const TELEGRAM_API = 'https://api.telegram.org'
const MAX_TEXT_LENGTH = 4096
const SECRET_HEADER = 'X-Telegram-Bot-Api-Secret-Token'

// Cheapest/fastest DeepSeek model. `deepseek-chat` and `deepseek-reasoner` are retired.
const DEFAULT_MODEL_ID = 'deepseek-flash'
const REPLY_TOKEN_LIMIT = 1024
const SYSTEM_PROMPT =
  'You are Komodo, a friendly assistant answering messages in a Telegram chat. ' +
  'Be concise and conversational, and keep replies short enough to read on a phone. ' +
  'Reply in plain text: no Markdown tables or headings.'
export const FALLBACK_TEXT = 'Sorry, I could not come up with a reply just now. Please try again in a moment.'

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
export async function sendText(chatId: number, text: string): Promise<void> {
  for (const chunk of splitText(text)) {
    await callTelegram('sendMessage', {
      chat_id: chatId,
      text: chunk,
      link_preview_options: { is_disabled: true },
    })
  }
}

/** Best-effort typing indicator so a waiting user sees something happening. */
export async function sendTyping(chatId: number): Promise<void> {
  try {
    await callTelegram('sendChatAction', { chat_id: chatId, action: 'typing' })
  } catch (error) {
    console.error('Failed to send typing action', chatId, error)
  }
}

/** Ask the model for a reply to one message. */
export async function generateReply(text: string): Promise<string> {
  const { text: reply } = await generateText({
    model: deepSeek(process.env.DEEPSEEK_MODEL || DEFAULT_MODEL_ID),
    instructions: SYSTEM_PROMPT,
    prompt: text,
    maxOutputTokens: REPLY_TOKEN_LIMIT,
    // Thinking is explicit here so the cheap model replies fast and with a predictable cost.
    providerOptions: {
      deepseek: { thinking: { type: 'disabled' } },
    },
  })
  return reply.trim()
}

/** Answer one incoming message with a generated reply. */
export async function replyToMessage(message: TelegramMessage): Promise<void> {
  const chatId = message.chat.id
  const text = (message.text ?? message.caption ?? '').trim()

  if (!text) {
    await sendText(chatId, 'I can only answer text messages for now.')
    return
  }

  await sendTyping(chatId)

  let reply: string
  try {
    reply = await generateReply(text)
  } catch (error) {
    console.error('Failed to generate a reply', message.message_id, error)
    reply = FALLBACK_TEXT
  }

  await sendText(chatId, reply.length > 0 ? reply : FALLBACK_TEXT)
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

  // Always answer 2XX: a non-2XX makes Telegram retry the same update. Generation can
  // take a while, so it runs after the response instead of blocking it.
  if (!message) return c.json({ ok: true })

  const work = replyToMessage(message).catch((error) => {
    console.error('Failed to answer update', update.update_id, error)
  })

  try {
    c.executionCtx.waitUntil(work)
  } catch {
    // No ExecutionContext (plain Node server): the promise keeps running on its own.
  }

  return c.json({ ok: true })
})
