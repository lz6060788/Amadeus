// One envelope sample per 10 ms. The relative noise gate works for both quiet
// original clips and normalized MP3. All lookup coordinates use audio seconds.
import type { Cue } from './contracts'
import { choreography, type SpeechLine } from './performance'
const vowels = {
  AA: 'あぁかがさざただなはばぱまゃやらわゎアァカガサザタダナハバパマャヤラワヮ',
  Ih: 'いぃきぎしじちぢにひびぴみりイィキギシジチヂニヒビピミリ',
  Ou: 'うぅくぐすずつづぬふぶぷむゅゆるゔウゥクグスズツヅヌフブプムュユルヴ',
  Ee: 'えぇけげせぜてでねへべぺめれエェケゲセゼテデネヘベペメレ',
  Oh: 'おぉこごそぞとどのほぼぽもょよろをオォコゴソゾトドノホボポモョヨロヲ',
}
export const shapes = [...Object.keys(vowels), 'MBP']
const mapping = new Map(
  Object.entries(vowels).flatMap(([key, v]) => [...v].map((c) => [c, key] as const)),
)
export function analyze(
  samples: Float32Array,
  rate: number,
  cues: Cue[] = [],
  line: SpeechLine = { ja: '' },
) {
  const step = Math.max(1, Math.round(rate * 0.01)),
    n = Math.ceil(samples.length / step)
  const rms: number[] = [],
    high: number[] = [],
    peaks: number[] = []
  for (let i = 0; i < n; i++) {
    const start = Math.max(0, i * step - step),
      end = Math.min(samples.length, i * step + 2 * step)
    let energy = 0,
      diff = 0,
      max = 0
    for (let j = start; j < end; j++) {
      const a = samples[j]
      energy += a * a
      diff += (a - (samples[j - 1] || 0)) ** 2
      max = Math.max(max, Math.abs(a))
    }
    rms.push(Math.sqrt(energy / (end - start)))
    high.push((Math.sqrt(diff / (energy + 1e-12)) * rate) / 44100)
    peaks.push(max)
  }
  const reference = Math.max(0.0001, [...rms].sort((a, b) => a - b)[Math.floor(n * 0.94)] || 0)
  const level = rms.map((v) => Math.min(1, Math.max(0, (v / reference - 0.049) * 1.25) ** 0.68))
  const bars = Array.from({ length: 64 }, (_, i) => {
    const max = Math.max(0, ...peaks.slice(Math.floor((i * n) / 64), Math.ceil(((i + 1) * n) / 64)))
    return Math.round(9 + 89 * Math.min(1, (max / (reference * 3)) ** 0.6))
  })
  const track = shapes.map(() => new Float32Array(n))
  let cursor = 0,
    lastVowel: string | undefined
  for (let i = 0; i < n; i++) {
    const t = (i * step) / rate
    while (cursor < cues.length && t >= cues[cursor].end) cursor++
    const cue = cues[cursor],
      ch = cue && t >= cue.start ? cue.char : ''
    if (!level[i]) continue
    let vowel: string | undefined =
      mapping.get(ch) ||
      ({ a: 'AA', i: 'Ih', u: 'Ou', e: 'Ee', o: 'Oh' } as Record<string, string>)[ch.toLowerCase()]
    if (ch === 'ー') vowel = lastVowel
    if (vowel) lastVowel = vowel
    if (
      /[んンっッmbp]/.test(ch) ||
      (/[まみむめもマミムメモばびぶべぼぱぴぷぺぽバビブベボパピプペポ]/.test(ch) &&
        t - cue.start < 0.026)
    ) {
      track[5][i] = 0.64
      continue
    }
    // Kanji, plain WAV and missing alignments use the actual signal.
    if (vowel) track[shapes.indexOf(vowel)][i] = level[i] * 0.92
    else {
      const airy = Math.min(1, Math.max(0, (high[i] - 0.092) * 5))
      track[0][i] = level[i] * (0.72 - 0.49 * airy)
      track[1][i] = level[i] * airy * 0.58
      track[4][i] = level[i] * (1 - airy) * 0.22
    }
  }
  function frame(t: number) {
    const center = Math.round((t * rate) / step)
    if (t < 0 || center >= n || !level[center]) return [0, 0, 0, 0, 0, 0]
    return track.map((row) => {
      let v = 0
      for (let d = -4; d <= 4; d++) v += (row[center + d] || 0) * (5 - Math.abs(d))
      return v / 25
    })
  }
  const movement = choreography(line, cues, rms, step / rate, reference, samples.length / rate)
  return { frame, bars, movement }
}
