import { analyze } from './lips'
import type { SpeechLine, PerformanceFrame } from './performance'
import type { Cue } from './contracts'

export type Clip = { buffer: AudioBuffer; profile: ReturnType<typeof analyze> }
type Source = { clip: Clip; start: number; node: AudioBufferSourceNode; id: string }
export type Progress = { id: string; position: number; playing: boolean }

// One clock for Web Audio, the playhead and the six mouth shapes.
export class Playback {
  private context?: AudioContext
  private active?: Source
  private frame = 0
  private lastPaint = 0
  constructor(private paint: (progress: Progress | null) => void) {}

  private get audio() {
    return (this.context ??= new AudioContext())
  }
  unlock() {
    return this.audio.resume()
  }
  async prepare(data: ArrayBuffer, cues: Cue[], line: SpeechLine) {
    const buffer = await this.audio.decodeAudioData(data)
    return { buffer, profile: analyze(buffer.getChannelData(0), buffer.sampleRate, cues, line) }
  }
  private elapsed(source: Source) {
    const time = this.audio.getOutputTimestamp?.().contextTime || this.audio.currentTime
    return Math.max(0, Math.min(time - source.start, source.clip.buffer.duration))
  }
  performance(): PerformanceFrame | null {
    const source = this.active
    if (!source || this.context?.state !== 'running') return null
    const t = this.elapsed(source)
    return {
      lips: source.clip.profile.frame(t),
      motions: source.clip.profile.movement.at(t),
      body: source.clip.profile.movement.bodyAt(t),
    }
  }
  stop(pause = false) {
    const source = this.active
    this.active = undefined
    cancelAnimationFrame(this.frame)
    if (source) {
      source.node.onended = null
      source.node.stop()
      source.node.disconnect()
    }
    this.paint(
      pause && source ? { id: source.id, position: this.elapsed(source), playing: false } : null,
    )
  }
  play(id: string, clip: Clip, position = 0) {
    this.stop()
    const ctx = this.audio
    const node = ctx.createBufferSource()
    node.buffer = clip.buffer
    node.connect(ctx.destination)
    const offset = position >= clip.buffer.duration - 0.005 ? 0 : position
    const now = ctx.currentTime
    const source = { clip, node, id, start: now - offset }
    this.active = source
    node.onended = () => {
      node.disconnect()
      if (this.active !== source) return
      cancelAnimationFrame(this.frame)
      this.active = undefined
      this.paint(null)
    }
    node.start(now, offset)
    this.lastPaint = -Infinity
    const tick = (time: number) => {
      if (this.active !== source) return
      if (time - this.lastPaint >= 50) {
        this.paint({ id, position: this.elapsed(source), playing: true })
        this.lastPaint = time
      }
      this.frame = requestAnimationFrame(tick)
    }
    tick(performance.now())
  }
  dispose() {
    this.stop()
    void this.context?.close()
    this.context = undefined
  }
}
