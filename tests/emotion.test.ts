import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { reply, verify } from '../src/server/conversation'
import { speech } from '../src/server/speech'
import { settings } from '../src/server/config'
import { cleanCues, direction, anchorTime } from '../src/server/direction'
import { moods, readDelivery } from '../src/lib/delivery'
import { auditions } from '../src/lib/samples'
import { choreography, poses, clipSeconds } from '../src/lib/performance'
import { ticket } from '../src/lib/contracts'

const [surprise, shy] = auditions
const config = {
  ...settings(),
  model: 'stub',
  base: 'https://chat.invalid/v1',
  key: 'llm-test',
  voiceKey: 'speech-test',
  voiceModel: 'eleven_v3',
  voiceId: '8e19xtAd0zA1JACSYDSd',
  format: 'json_object',
}
const signal = new AbortController().signal
test('provider directions are signed, stripped from captions, and sent in one utterance', async () => {
  const raw = { ja: '[surprised] ' + surprise.ja, zh: surprise.zh, delivery: surprise.delivery }
  const result = await reply({ message: '成功了！', history: [] }, config, signal, async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify(raw) } }] }),
  )
  assert.equal(result.ja, surprise.ja)
  assert.deepEqual(result.delivery, surprise.delivery)
  const signed = ticket.parse(result.speech)
  assert.throws(() => verify({ ...signed, delivery: { mood: 'stern' } }, config.voiceKey), {
    status: 403,
  })
  let calls = 0
  const response = await speech(signed, config, signal, async (_, init) => {
    calls++
    const body = JSON.parse(String(init?.body))
    assert.equal(body.text, '[surprised] えっ、本当に？ [happy] ふふっ、やったじゃない。')
    assert.equal(body.model_id, 'eleven_v3')
    assert.ok(!('tags' in body || 'synthesis' in body))
    const characters = [...body.text]
    return Response.json({
      audio_base64: 'A'.repeat(100),
      alignment: {
        characters,
        character_start_times_seconds: characters.map((_, i) => i * 0.1),
        character_end_times_seconds: characters.map((_, i) => (i + 1) * 0.1),
      },
    })
  })
  assert.equal(calls, 1)
  assert.equal(response.cues.map((c) => c.char).join(''), surprise.ja)
  assert.deepEqual(response.synthesis, { model: 'eleven_v3', tags: ['[surprised]', '[happy]'] })
  assert.equal(response.turnAt, response.cues.find((c) => c.char === 'ふ')?.start)
})
test('unsupported tags never reach Flash; malformed or ambiguous changes are ignored', () => {
  assert.deepEqual(direction(surprise, 'eleven_flash_v2_5'), { text: surprise.ja })
  assert.deepEqual(
    direction({ ja: 'そうね。', delivery: { mood: 'thoughtful' } }, 'eleven_flash_v2_5'),
    { text: 'そうね。', voice_settings: { speed: 0.94 } },
  )
  assert.equal(readDelivery(shy.ja, { mood: '[shouts]' }), undefined)
  const value = { mood: 'warm', shift: { at: 'はい', mood: 'happy' } }
  for (const ja of ['そうね。', 'はい。はい。', 'ねはい。'])
    assert.deepEqual(readDelivery(ja, value), { mood: 'warm' })
  assert.deepEqual(readDelivery(shy.ja, shy.delivery), shy.delivery)
  const a = cleanCues([
    { char: '[laughs]', start: 0.1, end: 0.35 },
    { char: 'は', start: 0.44, end: 0.67 },
  ])
  assert.deepEqual(a, [{ char: 'は', start: 0.44, end: 0.67 }])
  assert.equal(anchorTime(shy, a), undefined)
})
test('v3 marks only changes and preserves one inspection slot per segment', () => {
  const line = {
    ja: 'はい。はい。はい。',
    delivery: {
      mood: 'calm' as const,
      beats: [
        { start: 0, mood: 'calm' as const, intensity: 0.5 },
        { start: 3, mood: 'calm' as const, intensity: 0.7 },
        { start: 6, mood: 'curious' as const, intensity: 0.9 },
      ],
    },
  }
  const voiced = direction(line, 'eleven_v3')
  assert.equal(voiced.text, '[calmly] はい。はい。 [curious] はい。')
  assert.deepEqual(voiced.tags, ['[calmly]', null, '[curious]'])
  assert.equal(direction(line, 'eleven_flash_v2_5').text, line.ja)
})

test('a quiet gap followed by a stammer precedes the provider anchor; seeking is deterministic', () => {
  const rms = Array(576).fill(0)
  rms.fill(1, 12, 126)
  rms.fill(0.35, 167, 195)
  rms.fill(0.7, 225, 460)
  const timeline = choreography(shy, shy.cues!, rms, 0.01, 1, 5.76)
  assert.equal(shy.turnAt, 2.387)
  assert.ok(Math.abs(timeline.parts[1].start - 1.67) < 0.01)
  const a = timeline.at(2.1)
  assert.equal(a[0].pose, 'E1')
  assert.equal(timeline.at(0.9)[0].pose, 'B1')
  assert.deepEqual(timeline.at(2.1), a)
  assert.deepEqual(timeline.at(5.75), [])
  assert.equal(choreography(shy, [], Array(20).fill(0), 0.01, 1, 0.2).parts.length, 0)
})
test('C2 surprise closes the eyes only for a chuckle then opens into B1', () => {
  const rms = Array(448).fill(0)
  rms.fill(0.9, 13, 150)
  rms.fill(0.7, 219, 386)
  const timeline = choreography(surprise, surprise.cues!, rms, 0.01, 1, 4.48)
  assert.equal(timeline.at(0.5)[0].pose, 'C2')
  assert.equal(timeline.at(2.52)[0].pose, 'B2')
  assert.equal(timeline.at(3.52)[0].pose, 'B1')
  assert.deepEqual(timeline.at(4.48), [])
})
test('every pose exists in V16, stays inside its clip and respects the morph blend budget', async () => {
  const buf = await readFile('public/Kurisu.glb')
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)))
  const clips = new Map<string, number>()
  for (const clip of gltf.animations)
    clips.set(clip.name, gltf.accessors[clip.samplers[0].input].max[0])
  for (const [key, range] of Object.entries(poses)) assert.ok(range[1] < clips.get(key)!, key)
  for (const mood of moods) {
    const line = {
      ja: 'そうね。行こう。',
      delivery: { mood, shift: { at: '行こう', mood: 'happy' as const } },
      turnAt: 4,
    }
    const plan = choreography(line, [], Array(750).fill(0.9), 0.01, 1, 7.5)
    for (let t = 0; t <= 7.5; t += 0.01) {
      const motions = plan.at(t)
      assert.ok(motions.reduce((sum, m) => sum + m.weight, 0) <= 1.00001)
      for (const motion of motions) {
        const d = clips.get(motion.pose)!
        const sample = clipSeconds(motion, d)
        assert.ok(sample >= 0 && sample <= d)
      }
    }
  }
})
