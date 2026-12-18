import type { Status } from '@/lib/contracts'
import { ApiError } from './http'

export function settings(env: NodeJS.ProcessEnv = process.env) {
  return {
    key: env.LLM_API_KEY?.trim() || '',
    base: env.LLM_BASE_URL?.trim() || '',
    model: env.LLM_MODEL?.trim() || '',
    format: env.LLM_FORMAT?.trim() || 'json_object',
    voiceKey: env.ELEVEN_LABS_TOKEN?.trim() || '',
    voiceId: env.ELEVENLABS_VOICE_ID?.trim() || '8e19xtAd0zA1JACSYDSd',
    voiceModel: env.ELEVENLABS_MODEL_ID?.trim() || 'eleven_flash_v2_5',
  }
}
export type Settings = ReturnType<typeof settings>
export function publicStatus(config: Settings): Status {
  return {
    chat: Boolean(config.key && config.base && config.model),
    voice: !!config.voiceKey,
    chatModel: config.model,
    voiceId: config.voiceId,
    voiceModel: config.voiceModel,
  }
}

export function endpoint(base: string) {
  let url: URL
  try {
    url = new URL(base)
  } catch {
    throw new ApiError('文字模型的服务地址配置有误。', 503)
  }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (
    url.search ||
    url.hash ||
    url.username ||
    url.password ||
    !(url.protocol === 'https:' || (local && url.protocol === 'http:'))
  )
    throw new ApiError('文字模型地址须使用 HTTPS，本机调试可使用 HTTP。', 503)
  url.pathname = url.pathname.replace(/\/+$/, '') + '/chat/completions'
  return url
}
