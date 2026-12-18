import { memo, useEffect, useRef, useState } from 'react'
import type { PerformanceFrame } from '@/lib/performance'
import type { mountStage } from '@/lib/stage'
import { IconButton } from './Icon'

export const Scene = memo(function Scene({
  readFrame,
}: {
  readFrame: () => PerformanceFrame | null
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<Awaited<ReturnType<typeof mountStage>> | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [close, setClose] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const node = canvas.current!
    import('@/lib/stage')
      .then(({ mountStage }) => mountStage(node, readFrame, controller.signal))
      .then((api) => {
        if (!controller.signal.aborted) {
          scene.current = api
          setState('ready')
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setState('error')
      })
    return () => {
      controller.abort()
      scene.current = null
    }
  }, [readFrame])
  return (
    <section className="scene" aria-label="牧濑红莉栖 3D 模型">
      <canvas id="model" ref={canvas} title="拖动旋转，双击复位" />
      {state !== 'ready' && (
        <div id="loading" role="status">
          {state === 'error' ? (
            '模型载入失败，请检查 WebGL 2 或模型文件'
          ) : (
            <>
              <span />
              正在载入模型
            </>
          )}
        </div>
      )}
      <div className="character">
        <div className="number">
          <span />
          LAB MEM. 004
        </div>
        <h1>牧濑红莉栖</h1>
        <div className="roman">MAKISE KURISU</div>
      </div>
      {state === 'ready' && (
        <div className="camera">
          <IconButton
            id="zoom"
            name={close ? 'out' : 'zoom'}
            label={close ? '拉远镜头' : '拉近镜头'}
            onClick={() => setClose(scene.current?.zoom() ?? false)}
          />
          <IconButton name="focus" label="复位镜头" onClick={() => scene.current?.reset()} />
        </div>
      )}
    </section>
  )
})
