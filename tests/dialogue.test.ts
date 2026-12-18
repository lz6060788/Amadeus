import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { chatInput, ticket } from '../src/lib/contracts'
import { analyze } from '../src/lib/lips'
import { settings, endpoint, publicStatus } from '../src/server/config'
import { handler } from '../src/server/http'
import { reply, verify, issueTicket } from '../src/server/conversation'
import { speech } from '../src/server/speech'

const config = {
  ...settings(),
  key: 'text-test',
  voiceKey: 'audio-test',
  model: 'test',
  format: 'json_object',
  voiceId: '8e19xtAd0zA1JACSYDSd',
  base: 'https://chat.invalid/v1',
}
const signal = new AbortController().signal
const turn = { message: '早上好', history: [{ user: '你好', ja: 'こんにちは。' }] }
const pair = { ja: 'おはよう。', zh: '早上好。' }
const local = 'http://127.0.0.1:3000'
function post(data: unknown, origin = local) {
  return new Request(local + '/api/reply', {
    method: 'POST',
    headers: { host: '127.0.0.1:3000', origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
}
test('only same-origin local requests with bounded JSON reach the model', async () => {
  let calls = 0
  const route = handler(chatInput, async (input) => {
    calls++
    return input
  })
  assert.equal((await route(post(turn, 'https://other.invalid'))).status, 403)
  assert.equal((await route(post({ message: 'x'.repeat(24_001) }))).status, 413)
  assert.equal(
    (await route(post({ ...turn, history: Array(7).fill(turn.history[0]) }))).status,
    400,
  )
  assert.equal((await route(post({ message: '  ' }))).status, 400)
  assert.equal((await route(post({ message: 'x'.repeat(501) }))).status, 400)
  assert.equal((await route(post(turn))).status, 200)
  assert.equal(calls, 1)
})
test('HTTP integration preserves roles, base URL, JSON and language boundaries', async (t) => {
  let captured: {
    url?: string
    auth?: string
    payload?: {
      messages: Array<{ role: string; content: string }>
      model: string
      response_format: { type: string }
    }
  } = {}
  const provider = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    captured = { url: req.url, auth: req.headers.authorization, payload: JSON.parse(raw) }
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(pair) } }] }))
  })
  provider.listen(0, '127.0.0.1')
  await once(provider, 'listening')
  t.after(() => provider.close())
  const address = provider.address()
  assert.ok(address && typeof address !== 'string')
  const route = handler(chatInput, (input, sig) =>
    reply(input, { ...config, base: 'http://127.0.0.1:' + address.port + '/custom/v1/' }, sig),
  )
  const res = await route(post(turn))
  const body = await res.json()
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('cache-control'), 'private, no-store')
  assert.equal(captured.auth, 'Bearer text-test')
  assert.equal(captured.url, '/custom/v1/chat/completions')
  assert.equal(captured.payload?.model, 'test')
  assert.deepEqual(
    captured.payload?.messages.map((m) => m.role),
    ['system', 'user', 'assistant', 'user'],
  )
  assert.equal(captured.payload?.messages.at(-1)?.content, turn.message)
  assert.deepEqual(captured.payload?.response_format, { type: 'json_object' })
  assert.equal(body.ja, pair.ja)
  assert.equal(body.zh, pair.zh)
  verify(ticket.parse(body.speech), config.voiceKey)
  assert.ok(!JSON.stringify([publicStatus(config), body]).includes('audio-test'))
  assert.ok(!JSON.stringify([publicStatus(config), body]).includes('text-test'))
})
test('missing configuration and upstream failures do not leak upstream text or credentials', async () => {
  assert.throws(() => endpoint('http://remote.invalid/v1'))
  assert.throws(() => endpoint('https://user:pass@chat.invalid/v1'))
  await assert.rejects(reply(turn, { ...config, key: '' }, signal), { status: 503 })
  const route = handler(chatInput, (input, sig) =>
    reply(input, config, sig, async () => new Response('private detail', { status: 401 })),
  )
  const response = await route(post(turn))
  assert.equal(response.status, 502)
  assert.doesNotMatch(await response.text(), /private detail|text-test/)
  await assert.rejects(
    reply(turn, config, signal, async () =>
      Response.json({ choices: [{ message: { content: '{"ja":"はい"}' } }] }),
    ),
    { status: 502 },
  )
})
test('prompt-only providers support fenced JSON, voice is optional', async () => {
  let raw = ''
  const data = await reply(
    turn,
    { ...config, voiceKey: '', format: 'prompt' },
    signal,
    async (_, opts) => {
      raw = String(opts?.body)
      return Response.json({
        choices: [{ message: { content: '```json\n' + JSON.stringify(pair) + '\n```' } }],
      })
    },
  )
  assert.ok(!('response_format' in JSON.parse(raw)))
  assert.deepEqual(data, { ...pair, speech: null })
})
test('speech accepts only the exact Japanese line and chooses normalized kana', async () => {
  const proof = issueTicket(pair.ja, config.voiceKey)
  let count = 0
  const client: typeof fetch = async (url, init) => {
    count++
    assert.equal(
      String(url),
      'https://api.elevenlabs.io/v1/text-to-speech/' +
        config.voiceId +
        '/with-timestamps?output_format=mp3_44100_128',
    )
    assert.equal(new Headers(init?.headers).get('xi-api-key'), config.voiceKey)
    assert.deepEqual(JSON.parse(String(init?.body)), {
      text: pair.ja,
      model_id: config.voiceModel,
      language_code: 'ja',
    })
    return Response.json({
      audio_base64: 'A'.repeat(100),
      normalized_alignment: {
        characters: ['お'],
        character_start_times_seconds: [0],
        character_end_times_seconds: [0.2],
      },
    })
  }
  await assert.rejects(speech({ ...proof, ja: '任意の台詞' }, config, signal, client), {
    status: 403,
  })
  await assert.rejects(speech({ ...proof, expires: 1 }, config, signal, client), { status: 403 })
  assert.equal(count, 0)
  const output = await speech(proof, config, signal, client)
  assert.deepEqual(output.cues, [{ char: 'お', start: 0, end: 0.2 }])
  assert.equal(count, 1)
})
test('V16 model has idle animation and the lip channels used by the audio clock', async () => {
  const glb = await readFile('public/Kurisu.glb')
  assert.equal(glb.toString('ascii', 0, 4), 'glTF')
  const scene = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
  assert.ok(scene.animations.some((clip: { name: string }) => clip.name === 'Idle'))
  const names = scene.meshes.flatMap(
    (m: { extras?: { targetNames?: string[] } }) => m.extras?.targetNames ?? [],
  )
  for (const shape of ['AA', 'Ih', 'Ou', 'Ee', 'Oh', 'MBP', 'Blink'])
    assert.ok(names.includes(shape), shape)
  const wave = new Float32Array(44100)
  wave.fill(0.5, 4410, 22050)
  const track = analyze(wave, 44100, [
    { char: 'あ', start: 0.1, end: 0.3 },
    { char: 'ん', start: 0.3, end: 0.5 },
  ])
  assert.ok(track.frame(0.2)[0] > 0.5)
  assert.ok(track.frame(0.4)[5] > 0.5)
  assert.deepEqual(track.frame(0.8), Array(6).fill(0))
  assert.equal(track.bars.length, 64)
})
