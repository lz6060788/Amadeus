'use client'

import { Fragment, useEffect, useRef, useState } from 'react'
import type { Status } from '@/lib/contracts'
import { Scene } from './Scene'
import { Header } from './Header'
import { Icon, IconButton } from './Icon'
import { Utterance } from './Utterance'
import { useDialogue } from './useDialogue'

export function Conversation({ status }: { status: Status }) {
  const chat = useDialogue()
  const [translate, setTranslate] = useState(true)
  const clear = useRef<HTMLDialogElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const { turns, job, input, auto, progress, tracks } = chat
  const writing = job?.kind === 'reply'
  const state = writing
    ? '正在思考'
    : job
      ? '正在准备语音'
      : progress?.playing
        ? '正在说话'
        : progress
          ? '已暂停'
          : status.chat
            ? '等待输入'
            : '本地试听'
  useEffect(() => {
    const el = scroll.current
    if (el && (turns.length || writing)) el.scrollTop = el.scrollHeight
  }, [turns, writing, tracks, translate])
  function submit() {
    if (job) chat.cancel()
    else if (status.chat) void chat.submit()
    else document.getElementById('settings')?.click()
  }
  return (
    <>
      <div aria-hidden="true" className="room" />
      <Header status={status} />
      <main>
        <Scene readFrame={chat.readFrame} />
        <section className="panel" aria-label="双语对话">
          <div className="panelHead">
            <h2>
              <Icon name="chat" />
              对话
            </h2>
            <div className="headActions">
              <button
                id="translate"
                title="显示中文翻译"
                aria-pressed={translate}
                onClick={() => setTranslate(!translate)}
              >
                <Icon name="translation" />
                中文翻译
              </button>
              <IconButton
                id="auto"
                aria-pressed={auto}
                label={auto ? '关闭自动朗读' : '开启自动朗读'}
                name={auto ? 'sound' : 'muted'}
                onClick={chat.toggleAuto}
              />
              <IconButton name="new" label="新对话" onClick={() => clear.current?.showModal()} />
            </div>
          </div>
          <div className="scroll" ref={scroll}>
            <div id="messages" className={translate ? '' : 'nozh'} role="log" aria-live="polite">
              <Utterance line={chat.first} chat={chat} />
              {turns.map((t) => (
                <Fragment key={t.id}>
                  <p className="user">{t.user}</p>
                  <Utterance line={t} chat={chat} />
                </Fragment>
              ))}
              {writing && (
                <>
                  <p className="user">{input.trim()}</p>
                  <div className="waiting">红莉栖正在思考…</div>
                </>
              )}
            </div>
          </div>
          <div className="compose">
            {!turns.length && !job && (
              <div id="suggestions">
                {status.chat ? (
                  ['今天的实验怎么样？', '时间旅行真的可行吗？'].map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        chat.setInput(s)
                        textarea.current?.focus()
                      }}
                    >
                      {s}
                    </button>
                  ))
                ) : (
                  <button onClick={() => chat.submit(true)}>
                    <Icon name="play" />
                    体验录制示例
                  </button>
                )}
              </div>
            )}
            {chat.notice && (
              <div id="notice" role="alert">
                {chat.notice}
              </div>
            )}
            <form
              id="composer"
              onSubmit={(e) => {
                e.preventDefault()
                submit()
              }}
            >
              <textarea
                ref={textarea}
                id="message"
                aria-label="输入对话"
                maxLength={500}
                rows={2}
                value={writing ? '' : input}
                readOnly={writing}
                placeholder={status.chat ? '想对红莉栖说些什么？' : '配置文字模型后即可自由对话'}
                onChange={(e) => chat.setInput(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== 229
                  ) {
                    e.preventDefault()
                    if (!job && input.trim()) submit()
                  }
                }}
              />
              <div className="inputbar">
                <span id="hint">
                  {job
                    ? '可停止本次生成'
                    : status.chat
                      ? 'Enter 发送 · Shift + Enter 换行'
                      : '点击右上角查看配置方法'}
                </span>
                <IconButton
                  id="send"
                  type="submit"
                  className=""
                  label={job ? '停止生成' : status.chat ? '发送' : '查看服务配置'}
                  name={job ? 'stop' : status.chat ? 'send' : 'settings'}
                  disabled={!job && status.chat && !input.trim()}
                />
              </div>
            </form>
            <div className="foot">
              <span id="connection" className={status.chat ? 'online' : ''}>
                <i />
                {status.chat ? status.chatModel : '文字模型待配置'}
              </span>
              <span id="state">{state}</span>
            </div>
          </div>
        </section>
      </main>
      <dialog ref={clear} aria-labelledby="reset-title">
        <h2 id="reset-title">开始新对话？</h2>
        <p>清空当前页面里的对话和已生成的语音。服务配置会保留。</p>
        <div className="buttons">
          <button onClick={() => clear.current?.close()}>取消</button>
          <button
            className="primary"
            onClick={() => {
              chat.reset()
              clear.current?.close()
            }}
          >
            新对话
          </button>
        </div>
      </dialog>
    </>
  )
}
