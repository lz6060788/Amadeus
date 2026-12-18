import { z } from 'zod'

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message)
  }
}

const limit = 24_000
async function parse(request: Request) {
  const host = request.headers.get('host') ?? ''
  const origin = request.headers.get('origin')
  if (
    !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) ||
    (origin !== 'http://' + host && origin !== 'https://' + host)
  )
    throw new ApiError('只接受本机页面的同源请求。', 403)
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
    throw new ApiError('请求必须使用 JSON。', 415)
  if (Number(request.headers.get('content-length')) > limit) throw new ApiError('请求过长。', 413)
  const reader = request.body?.getReader()
  if (!reader) throw new ApiError('缺少请求内容。', 400)
  const decoder = new TextDecoder()
  let length = 0,
    text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > limit) {
      await reader.cancel()
      throw new ApiError('请求过长。', 413)
    }
    text += decoder.decode(value, { stream: true })
  }
  try {
    return JSON.parse(text + decoder.decode()) as unknown
  } catch {
    throw new ApiError('请求内容不完整。', 400)
  }
}

export function handler<S extends z.ZodType>(
  schema: S,
  run: (input: z.output<S>, signal: AbortSignal) => Promise<unknown>,
) {
  return async function POST(request: Request) {
    const headers = { 'Cache-Control': 'private, no-store' }
    try {
      const parsed = schema.safeParse(await parse(request))
      if (!parsed.success) throw new ApiError('请检查消息或对话上下文。', 400)
      request.signal.throwIfAborted()
      const result = await run(parsed.data, request.signal)
      return Response.json(result, { headers })
    } catch (e) {
      const error = request.signal.aborted
        ? new ApiError('已取消。', 499)
        : e instanceof ApiError
          ? e
          : new ApiError('处理失败，请稍后重试。', 500)
      return Response.json({ error: error.message }, { status: error.status, headers })
    }
  }
}

export async function upstream(
  service: string,
  url: URL | string,
  headers: Record<string, string>,
  body: unknown,
  signal: AbortSignal,
  timeoutMs: number,
  request = fetch,
) {
  const timeout = AbortSignal.timeout(timeoutMs)
  try {
    const result = await request(url, {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, timeout]),
    })
    if (!result.ok) {
      const errors: Record<number, string> = {
        400: '请检查模型、音色或参数格式。',
        401: '请检查服务端密钥和剩余额度。',
        402: '可用额度不足。',
        403: '访问被拒绝，请检查授权。',
        404: '请核对接口地址、模型或音色 ID。',
        422: '请检查请求参数。',
        429: '请求受限，请稍后重试或检查额度。',
      }
      await result.body?.cancel()
      throw new ApiError(
        service + '请求失败。' + (errors[result.status] ?? '请稍后重试。'),
        result.status === 429 ? 429 : 502,
      )
    }
    return (await result.json()) as unknown
  } catch (e) {
    if (e instanceof ApiError || signal.aborted) throw e
    if (timeout.aborted) throw new ApiError(service + '响应超时，请稍后再试。', 504)
    throw new ApiError('无法获取' + service + '的有效响应，请检查服务配置和网络。')
  }
}
