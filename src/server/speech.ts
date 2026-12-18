import { z } from 'zod'
import { audioSchema, type Cue, type Ticket } from '@/lib/contracts'
import type { Settings } from './config'
import { verify } from './conversation'
import { direction, cleanCues, anchorTimes } from './direction'
import { ApiError, upstream } from './http'

const alignment = z.object({
  characters: z.array(z.string()),
  character_start_times_seconds: z.array(z.number().nonnegative()),
  character_end_times_seconds: z.array(z.number().nonnegative()),
})
function cues(value: unknown): Cue[] {
  const parsed = alignment.safeParse(value)
  if (!parsed.success) return []
  const {
    characters,
    character_start_times_seconds: starts,
    character_end_times_seconds: ends,
  } = parsed.data
  if (starts.length !== characters.length || ends.length !== characters.length) return []
  return characters
    .map((char, i) => ({ char, start: starts[i], end: ends[i] }))
    .filter((c) => c.end >= c.start)
}
const result = z.object({
  audio_base64: z.string(),
  alignment: z.unknown().optional(),
  normalized_alignment: z.unknown().optional(),
})

export async function speech(
  input: Ticket,
  config: Settings,
  signal: AbortSignal,
  request = fetch,
) {
  if (!config.voiceKey) throw new ApiError('服务端尚未配置语音密钥。', 503)
  verify(input, config.voiceKey)
  if (!/^[\w-]{8,100}$/.test(config.voiceId)) throw new ApiError('请检查 ElevenLabs 音色 ID。', 503)
  const url =
    'https://api.elevenlabs.io/v1/text-to-speech/' +
    config.voiceId +
    '/with-timestamps?output_format=mp3_44100_128'
  // Report the exact controls used for this take, without putting metadata in the provider payload.
  const { tags, ...params } = direction(input, config.voiceModel)
  const response = await upstream(
    'ElevenLabs',
    url,
    { 'xi-api-key': config.voiceKey },
    {
      ...params,
      model_id: config.voiceModel,
      language_code: 'ja',
    },
    signal,
    40_000,
    request,
  )
  const data = result.safeParse(response)
  if (!data.success) throw new ApiError('未收到有效的合成结果。')
  const original = cleanCues(cues(data.data.alignment))
  const normalized = cleanCues(cues(data.data.normalized_alignment))
  const useNormalized = normalized.some(({ char }) => /[ぁ-ヿ]/.test(char)) || !original.length
  const audio = audioSchema.safeParse({
    audio: data.data.audio_base64,
    cues: useNormalized ? normalized : original,
    synthesis: { model: config.voiceModel, tags },
  })
  if (!audio.success) throw new ApiError('语音数据不完整。')
  const turns = anchorTimes(input, original, normalized)
  return turns.length ? { ...audio.data, turns, turnAt: turns[0] ?? undefined } : audio.data
}
