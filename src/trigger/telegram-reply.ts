import { task } from '@trigger.dev/sdk'
import { FALLBACK_TEXT, generateReply, sendText, sendTyping } from '../telegram.js'

export type TelegramReplyPayload = {
  chatId: number
  text: string
}

/**
 * Answer a Telegram message in the background, so the webhook can return to
 * Telegram immediately while the model generates a reply.
 */
export const telegramReply = task({
  id: 'telegram-reply',
  maxDuration: 120,
  run: async ({ chatId, text }: TelegramReplyPayload) => {
    await sendTyping(chatId)

    let reply: string
    try {
      reply = await generateReply(text)
    } catch (error) {
      console.error('Failed to generate a reply', chatId, error)
      reply = FALLBACK_TEXT
    }

    await sendText(chatId, reply.length > 0 ? reply : FALLBACK_TEXT)

    return { chatId, reply }
  },
})
