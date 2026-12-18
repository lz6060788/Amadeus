import { z } from 'zod'

export const moods = [
  'calm',
  'explain',
  'thoughtful',
  'curious',
  'warm',
  'happy',
  'surprised',
  'weary',
  'flustered',
  'confident',
  'stern',
  'skeptical',
] as const
const mood = z.enum(moods)
export type Mood = z.infer<typeof mood>
const change = z.object({ at: z.string().trim().min(1).max(30), mood }).strict()
export const gestures = [
  'still',
  'nod',
  'look_down',
  'look_away',
  'tilt',
  'recoil',
  'chin_up',
  'hand_to_chin',
  'fold_arms',
] as const
const level = z.number().min(0).max(1)
const gesture = z.enum(gestures)
const beat = z
  .object({
    start: z.number().int().min(0).max(239),
    mood,
    intensity: level,
    gesture: gesture.optional(),
    blush: level.optional(),
  })
  .strict()
export type Beat = z.infer<typeof beat>
export const deliverySchema = z
  .object({
    mood,
    shift: change.optional(),
    beats: z.array(beat).min(1).max(4).optional(),
  })
  .strict()
  .refine(
    ({ mood, shift, beats }) =>
      !beats ||
      (!shift &&
        beats[0].mood === mood &&
        beats.every((b, i) => (i === 0 ? b.start === 0 : b.start > beats[i - 1].start))),
  )

// Preserve valid speech when a provider misses a control field. Unrecognized
// gestures never turn into arbitrary clip names or instructions to the voice.
export const script = z.object({
  segments: z
    .array(
      z.object({
        ja: z.string(),
        zh: z.string(),
        emotion: mood.catch('calm'),
        intensity: level.catch(0.5),
        gesture: gesture.catch('still'),
        blush: level.optional().catch(undefined),
      }),
    )
    .min(1)
    .max(4),
})
export type Delivery = z.infer<typeof deliverySchema>
export type Direction = { ja: string; delivery?: Delivery }

// A change is a literal prefix of the next clause. The model never predicts seconds.
export function readDelivery(ja: string, value: unknown): Delivery | undefined {
  if (!value || typeof value !== 'object') return
  const obj = value as Record<string, unknown>
  const first = mood.safeParse(obj.mood)
  if (!first.success) return
  const next = change.safeParse(obj.shift)
  if (next.success && next.data.mood !== first.data) {
    const at = next.data.at
    const index = ja.indexOf(at)
    if (
      index > 0 &&
      index === ja.lastIndexOf(at) &&
      /[、。！？!?…，,」』]\s*$/u.test(ja.slice(0, index)) &&
      /[ぁ-ヿ一-龥]/u.test(at)
    ) {
      return { mood: first.data, shift: next.data }
    }
  }
  return { mood: first.data }
}

export function splitAt({ ja, delivery }: Direction) {
  const at = delivery?.shift?.at
  const index = at ? ja.indexOf(at) : -1
  return index > 0 ? index : null
}

// Already-recorded clips use a single literal anchor. Convert those at the edge.
export function beatsFor(line: Direction): Beat[] {
  const plan = line.delivery
  if (!plan) return []
  if (plan.beats) return plan.beats
  const beats: Beat[] = [{ start: 0, mood: plan.mood, intensity: 1 }]
  const start = splitAt(line)
  if (plan.shift && start !== null) beats.push({ start, mood: plan.shift.mood, intensity: 1 })
  return beats
}

export function supportsTags(model: string) {
  return ['eleven_v3', 'eleven_v4', 'eleven_v4_turbo'].includes(model)
}
