import { useEffect, useRef, useState } from 'react'
import { supportsTags } from '@/lib/delivery'
import type { Status } from '@/lib/contracts'
import { Icon, IconButton } from './Icon'

export function Header({ status }: { status: Status }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [full, setFull] = useState(false)
  const [denied, setDenied] = useState(false)
  useEffect(() => {
    const changed = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      setDenied(true)
    }
  }
  return (
    <header>
      <div className="brand">
        <svg
          className="atom"
          viewBox="0 0 48 48"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.65"
          aria-hidden="true"
        >
          <ellipse cx="24" cy="24" rx="22" ry="8.5" transform="rotate(-32 24 24)" />
          <ellipse cx="24" cy="24" rx="22" ry="8.5" transform="rotate(32 24 24)" />
          <ellipse cx="24" cy="24" rx="8.5" ry="22" />
          <circle cx="24" cy="24" r="2.65" fill="currentColor" />
          <circle cx="39" cy="12" r="2" fill="#ffe5bf" />
        </svg>
        <div>
          Amadeus<small>FUTURE GADGET LAB</small>
        </div>
      </div>
      <div className="tools">
        <button
          id="settings"
          className={status.chat && status.voice ? 'online' : ''}
          title="服务配置"
          aria-label="服务配置"
          onClick={() => dialog.current?.showModal()}
        >
          <i />
          {!status.chat ? '配置对话' : status.voice ? '语音已配置' : '文字对话'}
          <Icon name="settings" />
        </button>
        {!denied && (
          <IconButton
            id="fullscreen"
            name={full ? 'shrink' : 'expand'}
            label={full ? '退出全屏' : '全屏'}
            onClick={fullscreen}
          />
        )}
      </div>
      <dialog ref={dialog} aria-labelledby="services">
        <div className="dialogHead">
          <h2 id="services">服务配置</h2>
          <IconButton name="close" label="关闭" onClick={() => dialog.current?.close()} />
        </div>
        <dl>
          <dt>文字模型</dt>
          <dd>{status.chat ? status.chatModel : '待配置'}</dd>
          <dt>语音合成</dt>
          <dd>{status.voice ? 'ElevenLabs · 已配置' : '待配置'}</dd>
          <dt>音色 ID</dt>
          <dd>{status.voiceId}</dd>
          <dt>语音模型</dt>
          <dd>{status.voiceModel}</dd>
          <dt>情绪表现</dt>
          <dd>
            {supportsTags(status.voiceModel) ? '语气词、情绪标签与动作' : '语气词、语调与动作'}
          </dd>
        </dl>
        {!supportsTags(status.voiceModel) && (
          <p>
            情绪试听使用已生成的 Eleven v3 录音。实时对话沿用当前语音模型。要启用情绪标签，可将{' '}
            <code>ELEVENLABS_MODEL_ID</code> 设为 <code>eleven_v3</code> 并重启服务。
          </p>
        )}
        {!status.chat && (
          <p>
            在项目根目录的 <code>.env.local</code> 设置 <code>LLM_BASE_URL</code>、
            <code>LLM_MODEL</code> 和 <code>LLM_API_KEY</code>，然后重启服务。
          </p>
        )}
        {!status.voice && (
          <p>
            设置 <code>ELEVEN_LABS_TOKEN</code> 即可合成新回复的语音。
          </p>
        )}
        <p>
          实时对话会将当前消息和最近六轮上下文发送给文字模型。只将日语回复发送给
          ElevenLabs。合成会消耗额度，重播和试听使用现有音频。
        </p>
      </dialog>
    </header>
  )
}
