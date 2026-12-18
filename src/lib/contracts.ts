import { z } from 'zod'
import { deliverySchema } from './delivery'

export const messageSchema = z.string().trim().min(1).max(500)
const japanese = z.string().trim().min(1).max(240)
export const chatInput = z
  .object({
    message: messageSchema,
    history: z
      .array(z.object({ user: messageSchema, ja: japanese }))
      .max(6)
      .default([]),
  })
  .strict()
export const dialogue = z
  .object({
    ja: japanese.regex(/[ぁ-ヿ一-龥]/),
    zh: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .regex(/[一-龥]/),
  })
  .strict()

export const ticket = z
  .object({
    ja: japanese,
    delivery: deliverySchema.optional(),
    expires: z.number().int().positive(),
    signature: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict()
export const timing = z.object({
  char: z.string(),
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
})
export const replySchema = dialogue.extend({
  delivery: deliverySchema.optional(),
  speech: ticket.nullable(),
})
const synthesisSchema = z.object({
  model: z.string().min(1).max(100),
  tags: z
    .array(
      z
        .string()
        .regex(/^\[[a-z ]{1,32}\]$/)
        .nullable(),
    )
    .max(4)
    .optional(),
})
export type Synthesis = z.infer<typeof synthesisSchema>
export const audioSchema = z.object({
  synthesis: synthesisSchema.optional(),
  audio: z
    .string()
    .min(32)
    .max(8_000_000)
    .regex(/^[A-Za-z0-9+/]+=*$/),
  cues: z.array(timing),
  turnAt: z.number().nonnegative().optional(),
  turns: z.array(z.number().nonnegative().nullable()).max(3).optional(),
})
export type ChatInput = z.infer<typeof chatInput>
export type Ticket = z.infer<typeof ticket>
export type Cue = z.infer<typeof timing>
export type Pair = z.infer<typeof dialogue>
export type Status = {
  chat: boolean
  voice: boolean
  chatModel: string
  voiceId: string
  voiceModel: string
}
