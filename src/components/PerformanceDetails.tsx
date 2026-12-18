import type { Synthesis } from '@/lib/contracts'
import type { Mood } from '@/lib/delivery'
import type { Clip } from '@/lib/playback'
import type { Pose } from '@/lib/performance'

const moodNames: Record<Mood, string> = {
  calm: '平静',
  explain: '讲解',
  thoughtful: '思索',
  curious: '好奇',
  warm: '温柔',
  happy: '开心',
  surprised: '惊讶',
  weary: '无奈',
  flustered: '慌张',
  confident: '自信',
  stern: '严肃',
  skeptical: '质疑',
}
const poseNames: Partial<Record<Pose, string>> = {
  A1: '微偏头',
  A2: '点头',
  A3: '托腮',
  A4: '低头',
  C2: '后仰',
  C4: '侧倾',
  D4: '抱臂',
  E1: '侧过头',
  E3: '抬颏',
}

export function PerformanceDetails({
  ja,
  clip,
  position,
  synthesis,
}: {
  synthesis?: Synthesis
  ja: string
  clip: Clip
  position: number
}) {
  const parts = clip.profile.movement.parts
  if (!parts.length) return null
  return (
    <details
      className="performance"
      onToggle={(e) => {
        if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: 'nearest' })
      }}
    >
      <summary>
        表演分段 · {parts.length}
        {synthesis?.model === 'eleven_v3' ? ' · Eleven v3' : ''}
      </summary>
      <ol>
        {parts.map((part, i) => (
          <li
            key={part.offset}
            aria-current={position >= part.start && position < part.end ? 'time' : undefined}
          >
            <span>{part.start.toFixed(2)} s</span>
            <div>
              {moodNames[part.mood]} {Math.round(part.intensity * 100)}% ·{' '}
              {part.bodyPose ? (poseNames[part.bodyPose] ?? '自然姿态') : '自然站立'}
              {(part.blush ?? (part.mood === 'flustered' ? part.intensity : 0)) > 0
                ? ' · 脸红'
                : ''}
              {synthesis?.tags?.[i] && (
                <span title="提交给语音模型的标签">
                  {' '}
                  · <bdi lang="en">{synthesis.tags[i]}</bdi>
                </span>
              )}
              <div lang="ja">{ja.slice(part.offset, parts[i + 1]?.offset)}</div>
            </div>
          </li>
        ))}
      </ol>
    </details>
  )
}
