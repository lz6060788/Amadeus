import { beatsFor, supportsTags, type Direction, type Mood } from '@/lib/delivery'
import type { Cue } from '@/lib/contracts'

const voices: Record<Mood, { tag: string; speed: number }> = {
  calm: { tag: 'calmly', speed: 1 },
  explain: { tag: 'confidently', speed: 1 },
  thoughtful: { tag: 'thoughtfully', speed: 0.94 },
  curious: { tag: 'curious', speed: 1.02 },
  warm: { tag: 'warmly', speed: 0.96 },
  happy: { tag: 'happy', speed: 1.04 },
  surprised: { tag: 'surprised', speed: 1.05 },
  weary: { tag: 'weary', speed: 0.93 },
  flustered: { tag: 'flustered', speed: 1.06 },
  confident: { tag: 'mischievously', speed: 1.01 },
  stern: { tag: 'serious', speed: 0.98 },
  skeptical: { tag: 'skeptical', speed: 0.96 },
}

// A single request preserves phrasing, including the pause at the turn.
export function direction(line: Direction, model: string) {
  const { ja, delivery } = line
  if (!delivery) return { text: ja }
  const beats = beatsFor(line)
  if (!supportsTags(model)) {
    // Flash uses one speed for the full utterance. Weight by the spoken text
    // length so a short interjection doesn't set the pace for the entire line.
    let rate = 1
    if (!delivery.shift) {
      for (const [i, b] of beats.entries()) {
        const length = (beats[i + 1]?.start ?? ja.length) - b.start
        rate += ((voices[b.mood].speed - 1) * b.intensity * length) / ja.length
      }
    }
    const speed = Math.round(rate * 100) / 100
    if (speed !== 1 && model === 'eleven_flash_v2_5') return { text: ja, voice_settings: { speed } }
    return { text: ja }
  }
  let text = ''
  let previous: Mood | undefined
  const tags: (string | null)[] = []
  for (const [i, b] of beats.entries()) {
    const next = b.intensity < 0.18 ? 'calm' : b.mood
    const tag = next !== previous ? '[' + voices[next].tag + ']' : null
    tags.push(tag)
    if (tag) text += (text ? ' ' : '') + tag + ' '
    text += ja.slice(b.start, beats[i + 1]?.start)
    previous = next
  }
  return { text, tags }
}

// ElevenLabs may return a tag as one entry or one character per entry.
// Keep the original absolute timestamps, including non-verbal pauses.
export function cleanCues(cues: Cue[]) {
  let inside = false
  const result: Cue[] = []
  for (const cue of cues) {
    let char = ''
    for (const c of cue.char) {
      if (c === '[') inside = true
      if (!inside && !/\s/u.test(c)) char += c
      if (c === ']') inside = false
    }
    if (char) result.push({ ...cue, char })
  }
  return result
}

// Offsets refer to the clean original string, not kana, tokens or predicted
// seconds. In an alternate transcription only trust an unambiguous anchor.
function timeAt(line: Direction, offset: number, cues: Cue[]) {
  const text = cues.map((c) => c.char).join('')
  const compact = line.ja.replace(/\s/gu, '')
  let index = line.ja.slice(0, offset).replace(/\s/gu, '').length
  if (text !== compact) {
    const prefix = compact.slice(index, index + 8)
    const match = text.indexOf(prefix)
    if (match <= 0 || text.lastIndexOf(prefix) !== match) return
    index = match
  }
  for (const cue of cues) {
    if (index < cue.char.length)
      return cue.start + ((cue.end - cue.start) * index) / cue.char.length
    index -= cue.char.length
  }
}

export function anchorTimes(line: Direction, original: Cue[], normalized: Cue[] = []) {
  return beatsFor(line)
    .slice(1)
    .map(({ start }) => timeAt(line, start, original) ?? timeAt(line, start, normalized) ?? null)
}

export function anchorTime(line: Direction, cues: Cue[]) {
  return anchorTimes(line, cues)[0] ?? undefined
}
