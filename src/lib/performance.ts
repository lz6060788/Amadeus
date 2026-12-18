import type { Cue } from './contracts'
import { beatsFor, type Beat, type Direction, type Mood } from './delivery'

// V16 reference poses. Each clip keeps its own brow, gaze, head, hair and arm animation.
// These are seconds on the source clip at the end of the approach and before release.
export const poses = {
  A1: [0.9, 1.92],
  A2: [1.15, 2.21],
  A3: [1.27, 2.18],
  A4: [0.86, 1.8],
  B1: [0.82, 1.78],
  B2: [0.8, 1.8],
  C2: [0.33, 0.99],
  C4: [0.74, 1.58],
  D3: [0.98, 1.88],
  D4: [1.17, 2.25],
  E1: [0.7, 1.5],
  E2: [1.05, 1.97],
  E3: [0.8, 1.6],
  F2: [0.55, 1.37],
} as const
export type Pose = keyof typeof poses
const faces: Record<Mood, Pose> = {
  calm: 'A1',
  explain: 'A2',
  thoughtful: 'A4',
  curious: 'C4',
  warm: 'B1',
  happy: 'B1',
  surprised: 'C2',
  weary: 'D3',
  flustered: 'E1',
  confident: 'E2',
  stern: 'F2',
  skeptical: 'D4',
}

type Gesture = NonNullable<Beat['gesture']>
const bodies: Record<Gesture, Pose | null> = {
  still: null,
  nod: 'A2',
  look_down: 'A4',
  look_away: 'E1',
  tilt: 'C4',
  recoil: 'C2',
  chin_up: 'E3',
  hand_to_chin: 'A3',
  fold_arms: 'D4',
}
export type Motion = { pose: Pose; weight: number; phase: number; blush?: number }
export type PerformanceFrame = { lips: number[]; motions: Motion[]; body: Motion[] }
export type SpeechLine = Direction & { turnAt?: number; turns?: (number | null)[] }
const clamp = (n: number) => Math.min(1, Math.max(0, n))
const ease = (n: number) => {
  const x = clamp(n)
  return x * x * (3 - 2 * x)
}

// Join isolated consonants and ignore sub-30ms clicks. Times use decoded audio seconds.
function speechRuns(rms: number[], period: number, reference: number) {
  const runs: { start: number; end: number }[] = []
  const gate = Math.max(0.002, reference * 0.045)
  let last = -Infinity
  for (let i = 0; i < rms.length; i++) {
    if (rms[i] < gate) continue
    const time = i * period
    if (time - last > 0.105) runs.push({ start: time, end: time + period })
    else runs[runs.length - 1].end = time + period
    last = time
  }
  return runs.filter((r) => r.end - r.start >= 0.03)
}

type Part = Beat & { offset: number; end: number; bodyPose: Pose | null }

function bodyFor(beat: Beat, length: number) {
  let pose = beat.gesture ? bodies[beat.gesture] : faces[beat.mood]
  if (!beat.gesture && beat.mood === 'thoughtful') pose = 'A3'
  // Keep the original hand paths and allow time to reach and release contact.
  if (pose === 'A3' && (length < 3.15 || beat.intensity < 0.28)) return 'A4'
  if (pose === 'D4' && (length < 3.4 || beat.intensity < 0.28)) return 'A1'
  return pose
}

function segments(line: SpeechLine, cues: Cue[], runs: ReturnType<typeof speechRuns>): Part[] {
  const plan = beatsFor(line)
  if (!plan.length || !runs.length) return []
  const start = runs[0].start,
    end = runs[runs.length - 1].end
  const stops = [start]
  for (let i = 1; i < plan.length; i++) {
    const prev = stops.at(-1)!
    const anchor = line.turns?.[i - 1] ?? (i === 1 ? line.turnAt : undefined)
    const offset = plan[i].start
    const estimate = start + ((end - start) * offset) / line.ja.length
    let boundary = estimate
    if (anchor !== undefined && anchor > prev && anchor < end + 0.15) {
      // Tags may obscure a stammer in the transcription. Search only the
      // immediately preceding pause, never a different phrase.
      const punctuation = cues
        .filter((c) => /^[。？！、…!?]$/u.test(c.char) && c.end <= anchor + 0.01)
        .at(-1)
      const left = Math.max(
        prev + 0.12,
        anchor - 0.85,
        punctuation ? punctuation.end - 0.15 : anchor - 0.18,
      )
      const onset = runs.find((r) => r.start >= left && r.start <= anchor + 0.2)
      boundary = onset?.start ?? anchor
    } else {
      const near = runs
        .slice(1)
        .filter(
          (r) =>
            r.start > prev + 0.1 &&
            Math.abs(r.start - estimate) < Math.min(0.75, (end - start) * 0.22),
        )
      boundary =
        near.sort((a, b) => Math.abs(a.start - estimate) - Math.abs(b.start - estimate))[0]
          ?.start ?? estimate
    }
    // Bad / missing alignments cannot reorder the performance.
    const margin = Math.min(0.14, (end - start) / plan.length / 2)
    stops.push(Math.max(prev + margin, Math.min(end - margin * (plan.length - i), boundary)))
  }
  stops.push(end)
  return plan.map((beat, i) => ({
    ...beat,
    offset: beat.start,
    start: stops[i],
    end: stops[i + 1],
    bodyPose: bodyFor(beat, stops[i + 1] - stops[i]),
  }))
}

// Difference of two smooth step functions forms a partition of unity, even
// when a short interjection lies inside two overlapping transitions. The eyes
// anticipate a change, then the head follows. Neither layer resets between beats.
function mix(part: Part, i: number, count: number, t: number, body: boolean) {
  const width = body ? 0.76 : 0.5
  const lead = body ? 0.02 : 0.115
  const gate = (time: number) => ease((t - time + lead) / width + 0.5)
  const entry = i === 0 ? 1 : gate(part.start)
  const exit = i === count - 1 ? 0 : gate(part.end)
  return entry - exit
}

export function choreography(
  line: SpeechLine,
  cues: Cue[],
  rms: number[],
  period: number,
  reference: number,
  duration: number,
) {
  const parts = segments(line, cues, speechRuns(rms, period, reference))
  const holds = parts.map((part, i) => {
    let from = i,
      to = i
    while (from > 0 && parts[from - 1].bodyPose === part.bodyPose) from--
    while (to < parts.length - 1 && parts[to + 1].bodyPose === part.bodyPose) to++
    return { start: parts[from].start, end: parts[to].end }
  })
  const first = parts[0],
    last = parts.at(-1)
  function sample(t: number, body: boolean): Motion[] {
    if (!first || !last || t < 0 || t >= duration) return []
    const active: Motion[] = []
    const attack = body ? 0.43 : first.mood === 'surprised' ? 0.21 : 0.32
    const onset = Math.max(0, first.start - 0.14)
    const fade = body ? 0.61 : 0.48
    const release = Math.min(duration, last.end + fade)
    const envelope =
      ease((t - onset) / attack) *
      ease((release - t) / Math.min(fade, Math.max(0.15, release - onset) * 0.48))
    if (envelope <= 0) return []
    for (const [i, part] of parts.entries()) {
      const { mood, intensity, offset } = part
      const { start, end } = body ? holds[i] : part
      const pose = body ? part.bodyPose : faces[mood]
      if (!pose) continue
      const base = mix(part, i, parts.length, t, body) * envelope
      if (base <= 0) continue
      const length = end - start
      let phase = 1 + ease((t - start) / length)
      let weight = base * Math.sqrt(intensity)
      if (mood === 'warm' && !body) weight *= 0.85
      if (body && (pose === 'A3' || pose === 'D4')) {
        // Contact poses must complete their authored approach and release.
        // Start/end in the rest pose before blending into another arm path.
        const rise = 1.08,
          fall = 1.03
        phase =
          t < start + rise
            ? clamp((t - start) / rise)
            : t > end - fall
              ? 3 - clamp((end - t) / fall)
              : 1 + (t - start - rise) / (length - rise - fall)
        weight = base
      } else if ((body && pose === 'C2') || (!body && (mood === 'surprised' || mood === 'weary'))) {
        weight *= 1 - 0.8 * ease((t - start - 1.2) / 1.35)
      }
      if (
        !body &&
        mood === 'happy' &&
        length > 0.86 &&
        /^(ふふ|あは|えへ)/u.test(line.ja.slice(offset))
      ) {
        const smile = ease((t - start + 0.14) / 0.24) * ease((start + 0.82 - t) / 0.36)
        if (smile > 0) active.push({ pose: 'B2', phase, weight: weight * smile })
        weight *= 1 - smile
      }
      const blush = body ? 0 : base * (part.blush ?? (mood === 'flustered' ? intensity : 0))
      if (weight > 0 || blush > 0) active.push({ pose, weight, phase, blush })
    }
    return active
  }
  return { parts, at: (t: number) => sample(t, false), bodyAt: (t: number) => sample(t, true) }
}

// Retiming only stretches the middle of the reference pose. A long line never
// loops a reaction or repeatedly lifts the same hand.
export function clipSeconds({ pose, phase }: Motion, duration: number) {
  const [inPose, outPose] = poses[pose]
  if (phase < 1) return phase * inPose
  if (phase < 2) return inPose + (phase - 1) * (outPose - inPose)
  return outPose + (phase - 2) * (duration - outPose)
}
