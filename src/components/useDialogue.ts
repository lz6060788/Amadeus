import { useCallback, useEffect, useRef, useState } from 'react'
import {
  audioSchema,
  replySchema,
  type Ticket,
  type Pair,
  type Cue,
  type Synthesis,
} from '@/lib/contracts'
import { Playback, type Clip, type Progress } from '@/lib/playback'
import type { SpeechLine } from '@/lib/performance'
import { auditions, example, samples } from '@/lib/samples'

export type Line = Pair &
  SpeechLine & {
    id: string
    label: string
    user?: string
    url?: string
    cues?: Cue[]
    speech?: Ticket | null
  }
type Track = { clip?: Clip; error?: string; synthesis?: Synthesis }
type Job = { kind: 'reply' | 'speech'; id: string }
const opening = (index: number): Line => ({
  ...(samples[index] ?? auditions[index - samples.length]),
  id: 'sample-' + index,
})
const message = (e: unknown) => (e instanceof Error ? e.message : '请稍后重试。')
async function call(
  path: 'reply' | 'speech',
  data: unknown,
  signal: AbortSignal,
): Promise<unknown> {
  let response: Response
  try {
    response = await fetch('/api/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      signal,
    })
  } catch {
    throw new Error('连接失败，请检查服务是否运行。')
  }
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.error || '服务暂时不可用。')
  return payload
}

export function useDialogue() {
  const [progress, paint] = useState<Progress | null>(null)
  const [player] = useState(() => new Playback(paint))
  const readFrame = useCallback(() => player.performance(), [player])
  const [sample, setSample] = useState(0)
  const auditionPending = useRef<number | null>(null)
  const [turns, setTurns] = useState<Line[]>([])
  const [input, setInput] = useState('')
  const [notice, warn] = useState('')
  const [job, setJob] = useState<Job | null>(null)
  const [auto, setAuto] = useState(true)
  // A pending reply must respect changes made before synthesis begins.
  const autoEnabled = useRef(true)
  const [tracks, setTracks] = useState<Record<string, Track>>({})
  const inFlight = useRef<AbortController | null>(null)
  const first = opening(sample)
  const save = useCallback(
    (id: string, track: Track) => setTracks((prev) => ({ ...prev, [id]: track })),
    [],
  )
  useEffect(() => {
    const abort = new AbortController()
    const line = opening(sample)
    fetch(line.url!, { signal: abort.signal })
      .then((res) => {
        if (!res.ok) throw new Error()
        return res.arrayBuffer()
      })
      .then((data) => {
        abort.signal.throwIfAborted()
        return player.prepare(data, line.cues ?? [], line)
      })
      .then((clip) => {
        if (abort.signal.aborted) return
        save(line.id, { clip })
        if (auditionPending.current === sample) {
          auditionPending.current = null
          player.play(line.id, clip)
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) save(line.id, { error: '试听加载失败。' })
      })
    return () => abort.abort()
  }, [sample, player, save])
  useEffect(
    () => () => {
      inFlight.current?.abort()
      player.dispose()
    },
    [player],
  )
  function cancel() {
    auditionPending.current = null
    inFlight.current?.abort()
    inFlight.current = null
    player.stop()
    setJob(null)
  }
  function begin() {
    cancel()
    warn('')
    const request = new AbortController()
    inFlight.current = request
    return request.signal
  }
  function finish(signal: AbortSignal) {
    if (inFlight.current?.signal === signal) {
      inFlight.current = null
      setJob(null)
    }
  }
  function unlock() {
    void player.unlock().catch(() => warn('浏览器阻止了播放，请点播放按钮。'))
  }
  async function load(line: Line, signal: AbortSignal, play: boolean) {
    setJob({ kind: 'speech', id: line.id })
    save(line.id, {})
    try {
      let synthesis: Synthesis | undefined
      let bytes: ArrayBuffer,
        cues = line.cues ?? [],
        turnAt = line.turnAt,
        turns = line.turns
      if (line.url) {
        const res = await fetch(line.url, { signal })
        if (!res.ok) throw new Error('没有找到音频文件。')
        bytes = await res.arrayBuffer()
      } else if (line.speech) {
        const result = audioSchema.safeParse(await call('speech', line.speech, signal))
        if (!result.success) throw new Error('音频数据无效。')
        bytes = Uint8Array.from(atob(result.data.audio), (c) => c.charCodeAt(0)).buffer
        cues = result.data.cues
        turnAt = result.data.turnAt
        turns = result.data.turns
        synthesis = result.data.synthesis
      } else return
      signal.throwIfAborted()
      const clip = await player.prepare(bytes, cues, {
        ja: line.ja,
        delivery: line.delivery,
        turnAt,
        turns,
      })
      signal.throwIfAborted()
      save(line.id, { clip, synthesis })
      if (play) player.play(line.id, clip)
    } catch (e) {
      if (!signal.aborted) save(line.id, { error: message(e) })
    }
  }
  async function submit(demo = false) {
    const user = demo ? example.user : input.trim()
    if (!user || inFlight.current) return
    const signal = begin()
    const id = crypto.randomUUID()
    if (auto) unlock()
    setJob({ kind: 'reply', id })
    try {
      let line: Line
      if (demo) line = { ...example.reply, id, user }
      else {
        const history = turns
          .filter((t) => !t.url)
          .slice(-6)
          .map(({ user, ja }) => ({ user, ja }))
        const result = replySchema.safeParse(
          await call('reply', { message: user, history }, signal),
        )
        signal.throwIfAborted()
        if (!result.success) throw new Error('没有收到完整的双语回复。')
        line = {
          ...result.data,
          id,
          user,
          label: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
        }
        setInput('')
      }
      setTurns((prev) => [...prev, line])
      const readAloud = autoEnabled.current
      if (line.url || (readAloud && line.speech)) await load(line, signal, readAloud)
    } catch (e) {
      if (!signal.aborted) warn(message(e))
    } finally {
      finish(signal)
    }
  }
  async function trigger(line: Line) {
    if (inFlight.current) return
    const current = progress?.id === line.id ? progress : null
    if (current?.playing) {
      player.stop(true)
      return
    }
    unlock()
    const clip = tracks[line.id]?.clip
    if (clip) {
      player.play(line.id, clip, current?.position)
      return
    }
    const signal = begin()
    try {
      await load(line, signal, true)
    } finally {
      finish(signal)
    }
  }
  function seek(id: string, position: number) {
    const clip = tracks[id]?.clip
    if (!clip || inFlight.current) return
    if (progress?.id === id && progress.playing) player.play(id, clip, position)
    else {
      player.stop()
      paint({ id, position, playing: false })
    }
  }
  function reset() {
    cancel()
    warn('')
    setInput('')
    setTurns([])
    setTracks((prev): Record<string, Track> =>
      prev['sample-0'] ? { 'sample-0': prev['sample-0'] } : {},
    )
    setSample(0)
  }
  function swap() {
    cancel()
    warn('')
    setSample(sample >= samples.length ? 0 : (sample + 1) % samples.length)
  }
  function audition(index: number) {
    if (inFlight.current) return
    const next = samples.length + index
    if (next === sample) {
      void trigger(first)
      return
    }
    cancel()
    warn('')
    unlock()
    auditionPending.current = next
    setSample(next)
  }
  function toggleAuto() {
    if (auto) {
      player.stop()
      if (job?.kind === 'speech') cancel()
    } else if (job?.kind === 'reply') unlock()
    autoEnabled.current = !auto
    setAuto(!auto)
  }
  return {
    first,
    turns,
    input,
    setInput,
    notice,
    job,
    auto,
    tracks,
    progress,
    submit,
    trigger,
    cancel,
    seek,
    reset,
    swap,
    audition,
    toggleAuto,
    readFrame,
  }
}
export type Dialogue = ReturnType<typeof useDialogue>
