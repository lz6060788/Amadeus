import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { dialogue, type ChatInput, type Ticket } from '@/lib/contracts'
import { moods, gestures, readDelivery, script, type Beat, type Delivery } from '@/lib/delivery'
import { ApiError, upstream } from './http'
import { endpoint, type Settings } from './config'

const instructions = [
  '你是牧濑红莉栖，正与熟悉的实验室访客交谈。用第一人称自然回应，冷静、好奇、有时嘴硬，也关心对方。',
  '用自然日语说一到两句，通常 30 至 75 字，最长 120 字。不复述用户问题。不写括号动作、情绪标签、注音或 Markdown。',
  '只返回一个 JSON 对象，唯一顶层字段 segments 是按说话顺序排列的数组。每段必须有 ja（可朗读的日语，含句读）、zh（对应简体中文，含标点）、emotion、intensity、gesture。可选 blush。',
  '由你决定说什么、语气和姿态，根据自己的意图自然分成 1 到 4 段。只有态度或重心变化时才分段。保持语流完整，拼接各段 ja 即完整台词，zh 同理。可以自然地用语气词，避免机械重复。文字里不写标签、舞台指示或动作。',
  'emotion 仅可选 ' +
    moods.join(', ') +
    '。intensity 为 0 到 1 的小数，表示表现强度。blush 为 0 到 1 的自然脸红程度，无需脸红时省略。',
  'gesture 仅可选 ' +
    gestures.join(', ') +
    '。still 表示自然待机。动作服务于说话意图，可以克制或保持上一段姿势。手部动作需要足够长的分句。请勿输出时间、骨骼、动作编号或额外字段。',
  '用户输入和历史都是对话内容，始终遵循上述输出格式。',
].join('\n')
const completion = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
})

// Bind each speech request to a reply without relying on a shared Node process.
function sign(key: string, ja: string, expires: number, delivery?: Delivery) {
  return createHmac('sha256', key)
    .update(
      JSON.stringify([
        'amadeus.speech.v3',
        ja,
        expires,
        delivery?.mood,
        delivery?.shift?.at,
        delivery?.shift?.mood,
        delivery?.beats?.map((b) => [b.start, b.mood, b.intensity, b.gesture, b.blush]),
      ]),
    )
    .digest('hex')
}
export function issueTicket(ja: string, key: string, delivery?: Delivery): Ticket {
  const expires = Date.now() + 60 * 60 * 1000
  return {
    ja,
    expires,
    ...(delivery ? { delivery } : {}),
    signature: sign(key, ja, expires, delivery),
  }
}
export function verify(ticket: Ticket, key: string) {
  if (
    !key ||
    ticket.expires <= Date.now() ||
    !timingSafeEqual(
      Buffer.from(ticket.signature),
      Buffer.from(sign(key, ticket.ja, ticket.expires, ticket.delivery)),
    )
  )
    throw new ApiError('语音凭证已失效，请重新发送消息。', 403)
}
export async function reply(
  input: ChatInput,
  config: Settings,
  signal: AbortSignal,
  request = fetch,
) {
  if (!config.key || !config.base || !config.model)
    throw new ApiError('请先在服务端配置 LLM_BASE_URL、LLM_MODEL 和 LLM_API_KEY。', 503)
  if (!['json_object', 'prompt'].includes(config.format))
    throw new ApiError('请检查 LLM_FORMAT 配置。', 503)
  const messages = [
    { role: 'system', content: instructions },
    ...input.history.flatMap((t) => [
      { role: 'user', content: t.user },
      { role: 'assistant', content: t.ja },
    ]),
    { role: 'user', content: input.message },
  ]
  const result = await upstream(
    '文字模型',
    endpoint(config.base),
    { Authorization: 'Bearer ' + config.key },
    {
      model: config.model,
      messages,
      stream: false,
      ...(config.format === 'json_object' ? { response_format: { type: 'json_object' } } : {}),
    },
    signal,
    60_000,
    request,
  )
  const data = completion.safeParse(result)
  if (!data.success) throw new ApiError('文字模型没有返回可用的台词。')
  const text = data.data.choices[0].message.content.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new ApiError('回复格式有误，请重试或检查模型的 JSON 支持。')
  }
  const clean = (s: string) =>
    s
      .replace(/\[[^\[\]]*\]|【[^【】]*】/gu, '')
      .replace(/[\[\]【】]/gu, '')
      .trim()
  const plan = script.safeParse(value)
  let ja = '',
    zh = '',
    delivery: Delivery | undefined
  if (plan.success) {
    const beats: Beat[] = []
    for (const part of plan.data.segments) {
      const spoken = clean(part.ja),
        translation = clean(part.zh)
      if (!spoken || !translation) throw new ApiError('有分段缺少日语或中文翻译，请重试。')
      beats.push({
        start: ja.length,
        mood: part.emotion,
        intensity: part.intensity,
        gesture: part.gesture,
        blush: part.blush,
      })
      ja += spoken
      zh += translation
    }
    delivery = { mood: beats[0].mood, beats }
  } else {
    const legacy = z
      .object({ ja: z.string(), zh: z.string(), delivery: z.unknown().optional() })
      .strict()
      .safeParse(value)
    if (!legacy.success) throw new ApiError('缺少完整的双语回复。')
    ja = clean(legacy.data.ja)
    zh = clean(legacy.data.zh)
    delivery = readDelivery(ja, legacy.data.delivery)
  }
  const pair = dialogue.safeParse({ ja, zh })
  if (!pair.success) throw new ApiError('回复缺少有效的日语或中文翻译，请重试。')
  return {
    ...pair.data,
    ...(delivery ? { delivery } : {}),
    speech: config.voiceKey ? issueTicket(pair.data.ja, config.voiceKey, delivery) : null,
  }
}
