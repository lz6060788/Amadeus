import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { reply, verify } from '../src/server/conversation'
import { direction, anchorTimes } from '../src/server/direction'
import { speech } from '../src/server/speech'
import { ticket } from '../src/lib/contracts'
import { type Beat, script } from '../src/lib/delivery'
import { choreography } from '../src/lib/performance'
import { acting } from '../src/lib/acting'
import { shapes } from '../src/lib/lips'

const config = {
  base: 'https://llm.invalid',
  model: 'test',
  format: 'json_object',
  key: 'llm',
  voiceId: 'testVoice',
  voiceKey: 'voice',
  voiceModel: 'eleven_flash_v2_5',
}
const signal = new AbortController().signal
const beats: Beat[] = [
  { start: 0, mood: 'thoughtful', intensity: 1, gesture: 'hand_to_chin' },
  { start: 3, mood: 'confident', intensity: 1, gesture: 'chin_up' },
  { start: 6, mood: 'happy', intensity: 1, gesture: 'nod', blush: 0.5 },
  { start: 9, mood: 'curious', intensity: 1, gesture: 'tilt' },
]
const ja = 'はい。'.repeat(4)
const line = { ja, delivery: { mood: beats[0].mood, beats } }
test('offsets preserve repeated clauses, including after tag removal; all controls are signed', async () => {
  const segments = beats.map((b) => ({
    ja: '[test] はい。',
    zh: '是。',
    emotion: b.mood,
    intensity: b.intensity,
    gesture: b.gesture,
    blush: b.blush,
  }))
  const res = await reply({ message: 'a', history: [] }, config, signal, async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify({ segments }) } }] }),
  )
  assert.equal(res.ja, ja)
  assert.deepEqual(
    res.delivery?.beats?.map((b) => b.start),
    [0, 3, 6, 9],
  )
  const signed = ticket.parse(JSON.parse(JSON.stringify(res.speech)))
  verify(signed, 'voice')
  for (const mutation of [
    { start: 4 },
    { intensity: 0.42 },
    { gesture: 'still' as const },
    { blush: 0.19 },
    { mood: 'calm' as const },
  ]) {
    const copy = structuredClone(signed)
    Object.assign(copy.delivery!.beats![1], mutation)
    assert.throws(() => verify(copy, 'voice'), { status: 403 })
  }
  let calls = 0
  const result = await speech(signed, config, signal, async (_, init) => {
    calls++
    assert.equal(JSON.parse(String(init?.body)).text, ja)
    return Response.json({
      audio_base64: 'A'.repeat(64),
      alignment: {
        characters: [...ja],
        character_start_times_seconds: [...ja].map((_, i) => i),
        character_end_times_seconds: [...ja].map((_, i) => i + 1),
      },
    })
  })
  assert.equal(calls, 1)
  assert.deepEqual(result.turns, [3, 6, 9])
  assert.equal(direction(line, 'eleven_v3').text.match(/\[/g)?.length, 4)
  assert.deepEqual(anchorTimes(line, []), [null, null, null])
  assert.equal(script.safeParse({ segments: [...segments, segments[0]] }).success, false)
  const fallback = script.parse({
    segments: [{ ja, zh: '是。', gesture: 'bad', emotion: '[tag]', intensity: 12, blush: -1 }],
  }).segments[0]
  assert.deepEqual(
    [fallback.emotion, fallback.intensity, fallback.gesture, fallback.blush],
    ['calm', 0.5, 'still', undefined],
  )
})
function plan(turns: (number | null)[], data = beats) {
  return choreography(
    { ja, delivery: { mood: data[0].mood, beats: data }, turns },
    [],
    Array(1200).fill(0.7),
    0.01,
    1,
    12,
  )
}
test('close boundaries never reset to idle or blow the pose budget; eyes lead the body', () => {
  const timeline = plan([4, 4.19, 8])
  for (const at of [timeline.at, timeline.bodyAt]) {
    let previous = at(3)
    for (let i = 301; i <= 900; i++) {
      const now = at(i / 100)
      const sum = now.reduce((s, m) => s + m.weight, 0)
      assert.ok(Math.abs(sum - 1) < 1e-6)
      for (const m of now) {
        const prior = previous.find((x) => x.pose === m.pose)?.weight ?? 0
        assert.ok(Math.abs(m.weight - prior) < 0.032)
      }
      previous = now
    }
  }
  assert.ok(timeline.at(4)[0].weight < timeline.bodyAt(4)[0].weight)
  assert.equal(timeline.at(6)[0].blush, 0.5)
  assert.equal(timeline.bodyAt(2)[0].pose, 'A3')
  assert.equal(timeline.at(2)[0].pose, 'A4')
  assert.deepEqual(timeline.at(7.9), timeline.at(7.9))
})
test('bad anchors, short hand poses, same-pose holds and intensity respect physical constraints', () => {
  const bad = plan([1, null, 0.5])
  assert.equal(bad.parts[0].bodyPose, 'A4')
  assert.ok(bad.parts.every((p) => p.end > p.start))
  const long = plan(
    [4, 8, 9],
    beats.map((b, i) => (i < 2 ? { ...b, gesture: 'fold_arms' } : b)),
  )
  assert.ok(long.bodyAt(4).every((m) => m.phase >= 1 && m.phase <= 2))
  const soft = plan([], [{ ...beats[0], intensity: 0.25, gesture: 'still' }])
  assert.equal(soft.at(2)[0].weight, 0.5)
  assert.deepEqual(soft.bodyAt(2), [])
})
test('mixer holds repeated targets and eases an interruption while the mouth stops immediately', () => {
  const root = new THREE.Group(),
    bone = new THREE.Bone(),
    face = new THREE.Mesh()
  bone.name = 'Head'
  face.name = 'Face'
  root.add(face, bone)
  const names = [...shapes, 'Blink', 'E1_Blush', 'A1_Brow']
  const n = names.length
  face.morphTargetDictionary = Object.fromEntries(names.map((name, i) => [name, i]))
  const w = (face.morphTargetInfluences = Array(n).fill(0))
  function clip(name: string, amount: number) {
    const keys = Array(2 * n).fill(0)
    keys[n - 1] = keys[2 * n - 1] = amount
    return new THREE.AnimationClip(name, 3, [
      new THREE.VectorKeyframeTrack('Head.position', [0, 3], [amount, 0, 0, amount, 0, 0]),
      new THREE.NumberKeyframeTrack('Face.morphTargetInfluences', [0, 3], keys),
    ])
  }
  const frame = acting(
    new THREE.AnimationMixer(root),
    [clip('Idle', 0), clip('A1', 1), clip('C4', 0.5)],
    face,
  )
  for (let i = 0; i < 90; i++)
    frame(
      1 / 60,
      [
        { pose: 'A1', phase: 1, weight: 0.3 },
        { pose: 'A1', phase: 2, weight: 0.7 },
      ],
      [{ pose: 'C4', phase: 1.2, weight: 1 }],
      [0.75],
    )
  assert.ok(Math.abs(w[n - 1] - 1) < 0.001)
  assert.ok(Math.abs(bone.position.x - 0.5) < 0.001)
  assert.equal(w[0], 0.75)
  frame(1 / 60, [], [], null)
  assert.equal(w[0], 0)
  assert.ok(w[n - 1] > 0.8 && w[n - 1] < 1)
  assert.ok(bone.position.x > 0.4 && bone.position.x < 0.5)
  for (let i = 0; i < 90; i++) frame(1 / 60, [], [], null)
  assert.ok(w[n - 1] < 0.001 && bone.position.x < 0.001)
})
