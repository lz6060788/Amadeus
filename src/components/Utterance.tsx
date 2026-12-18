import { PerformanceDetails } from './PerformanceDetails'
import Image from 'next/image'
import { Icon, IconButton } from './Icon'
import type { Line, Dialogue } from './useDialogue'

export function Utterance({ line, chat }: { line: Line; chat: Dialogue }) {
  const { clip, error, synthesis } = chat.tracks[line.id] ?? {}
  const progress = chat.progress?.id === line.id ? chat.progress : null
  const position = progress?.position ?? 0
  const playing = !!progress?.playing
  const busy = chat.job !== null
  const loading = chat.job?.kind === 'speech' && chat.job.id === line.id
  const canSwap = !line.user && !chat.turns.length && !busy
  return (
    <article>
      <div className="sender">
        <Image alt="" src="/portrait.png" unoptimized width={36} height={36} />
        红莉栖
        <span className="source">{line.label}</span>
        {canSwap && (
          <button className="swap" onClick={chat.swap}>
            <Icon name="swap" />
            换一条
          </button>
        )}
      </div>
      <p lang="ja" className="ja">
        {line.ja}
      </p>
      <p className="zh">{line.zh}</p>
      {error && (
        <p className="lineError" role="alert">
          {error}
        </p>
      )}
      {clip ? (
        <div className="player">
          <IconButton
            name={playing ? 'pause' : 'play'}
            className="play"
            label={playing ? '暂停' : position ? '继续播放' : '播放语音'}
            disabled={busy}
            onClick={() => chat.trigger(line)}
          />
          <div className="track">
            <input
              type="range"
              aria-label="拖动播放进度"
              min={0}
              max={clip.buffer.duration}
              step={0.01}
              disabled={busy}
              value={position}
              onChange={(e) => chat.seek(line.id, e.target.valueAsNumber)}
            />
            {clip.profile.bars.map((h, i, all) => (
              <span
                key={i}
                style={{ height: h + '%' }}
                className={
                  i < Math.round((position / clip.buffer.duration) * all.length) ? 'lit' : ''
                }
              />
            ))}
          </div>
          <span className="clipTime">
            {progress ? position.toFixed(1) + ' / ' : ''}
            {clip.buffer.duration.toFixed(1)} s
          </span>
        </div>
      ) : loading || (!line.user && !error) ? (
        <div className="waiting">{line.url ? '载入语音…' : '正在合成语音…'}</div>
      ) : (
        (line.speech || line.url) && (
          <button className="lineAction" disabled={busy} onClick={() => chat.trigger(line)}>
            <Icon name="sound" />
            {line.url ? '重新加载试听' : error ? '重试语音' : '生成语音'}
          </button>
        )
      )}
      {clip && line.delivery?.beats && (
        <PerformanceDetails ja={line.ja} clip={clip} position={position} synthesis={synthesis} />
      )}
      {canSwap && (
        <div className="auditions" aria-label="情绪试听">
          <span>情绪试听</span>
          {['惊喜', '害羞'].map((title, i) => (
            <button
              key={title}
              type="button"
              aria-pressed={line.url === (i === 0 ? '/emotion/surprise.mp3' : '/emotion/shy.mp3')}
              onClick={() => chat.audition(i)}
            >
              <Icon name="sound" />
              {title}
            </button>
          ))}
        </div>
      )}
    </article>
  )
}
