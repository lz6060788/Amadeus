import greeting from './greeting.json'
import type { Cue, Pair } from './contracts'
import { deliverySchema } from './delivery'
import type { SpeechLine } from './performance'
import surprise from './surprise.json'
import shy from './shy.json'

export type Sample = Pair & SpeechLine & { url: string; cues?: Cue[]; label: string }
export const samples: Sample[] = [
  { ...greeting, delivery: { mood: 'warm' }, url: '/greeting.mp3', label: '开场问候' },
  {
    url: '/memory.wav',
    delivery: { mood: 'thoughtful', shift: { at: '人の感情', mood: 'explain' } },
    label: '本地试听',
    ja: '恋愛となると厄介よ。アレには方程式が存在しない。人の感情は計算できない。あまりに未知数だわ。',
    zh: '说到恋爱就麻烦了。它没有方程式，人的感情也没法计算。未知数实在太多了。',
  },
  {
    url: '/research.wav',
    delivery: { mood: 'explain', shift: { at: '完成させたら', mood: 'confident' } },
    label: '本地试听',
    ja: 'でもリアリティはあるわね。実際、私はこうしてタイムマシンを作ってるんだし、完成させたらタイムマシンの母と呼ばれる資格はある。',
    zh: '不过这倒挺真实的。毕竟我现在就在造时间机器，等完成了，我也有资格被称作时间机器之母了。',
  },
  {
    url: '/sample.wav',
    delivery: { mood: 'stern' },
    label: '本地试听',
    ja: '宇宙の法則が、乱れるのよ。',
    zh: '宇宙的法则会被打乱的。',
  },
]

export const auditions: Sample[] = [surprise, shy].map((s) => ({
  ...s,
  delivery: deliverySchema.parse(s.delivery),
}))

// From the previously recorded session. Never substitute this for a live model response.
export const example = {
  user: '红莉栖，如果能给昨天的我发一条短信，你会写什么？',
  reply: {
    delivery: deliverySchema.parse({ mood: 'warm', shift: { at: 'べ、別に', mood: 'flustered' } }),
    url: '/yesterday.mp3',
    label: '录制示例',
    ja: '「明日のあなたは、ちゃんと頑張ってる。だから今日は、少しくらい早く寝なさい」……べ、別に心配してるわけじゃないけど。',
    zh: '“明天的你有在好好努力。所以今天就稍微早点睡吧。”……我、我才不是在担心你呢。',
  },
}
