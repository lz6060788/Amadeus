import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { shapes } from './lips'
import { acting } from './acting'
import type { PerformanceFrame } from './performance'

export async function mountStage(
  canvas: HTMLCanvasElement,
  readFrame: () => PerformanceFrame | null,
  signal: AbortSignal,
) {
  const response = await fetch('/Kurisu.glb', { signal })
  if (!response.ok) throw new Error('GLB unavailable')
  const data = await response.arrayBuffer()
  signal.throwIfAborted()
  const gltf = await new GLTFLoader().parseAsync(data, '/')
  const model = gltf.scene
  const mixer = new THREE.AnimationMixer(model)
  let renderer: THREE.WebGLRenderer | undefined,
    observer: ResizeObserver | undefined,
    frame = 0
  const dispose = () => {
    cancelAnimationFrame(frame)
    observer?.disconnect()
    mixer.stopAllAction()
    mixer.uncacheRoot(model)
    model.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      node.geometry.dispose()
      if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose()
      for (const material of [node.material].flat()) {
        for (const field of Object.values(material)) {
          if (field instanceof THREE.Texture) {
            field.dispose()
            field.source.data?.close?.()
          }
        }
        material.dispose()
      }
    })
    renderer?.dispose()
  }
  if (signal.aborted) {
    dispose()
    signal.throwIfAborted()
  }
  try {
    const view = (renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    }))
    view.setPixelRatio(Math.min(2, window.devicePixelRatio))
    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.8, 3.2)
    scene.add(model)
    const meshes: THREE.Mesh[] = []
    model.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.frustumCulled = false
        meshes.push(node)
      }
    })
    const face = meshes.find(
      (m) =>
        m.morphTargetDictionary?.Blink !== undefined &&
        shapes.every((k) => m.morphTargetDictionary?.[k] !== undefined),
    )
    if (!face?.morphTargetInfluences) throw new Error('Missing facial rig')
    const pose = acting(mixer, gltf.animations, face)
    let close = false,
      yaw = -5,
      pitch = 1,
      drag: number[] | null = null
    const size = () => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      if (!w || !h) return
      view.setSize(w, h, false)
      const height = Math.max(close ? 0.325 : 0.477, ((close ? 0.225 : 0.313) * h) / w)
      camera.top = height / 2
      camera.bottom = -camera.top
      camera.right = (camera.top * w) / h
      camera.left = -camera.right
      const target = new THREE.Vector3(0.008, 1.035 - height * 0.5, 0.054)
      camera.position
        .setFromSphericalCoords(2, ((90 - pitch) * Math.PI) / 180, (yaw * Math.PI) / 180)
        .add(target)
      camera.lookAt(target)
      camera.updateProjectionMatrix()
    }
    observer = new ResizeObserver(size)
    observer.observe(canvas)
    size()
    const reset = () => {
      yaw = -5
      pitch = 1
      size()
    }
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        canvas.setPointerCapture(e.pointerId)
        drag = [e.clientX, e.clientY, yaw, pitch]
      },
      { signal },
    )
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (!drag) return
        yaw = THREE.MathUtils.clamp(drag[2] - (e.clientX - drag[0]) * 0.32, -55, 55)
        pitch = THREE.MathUtils.clamp(drag[3] + (e.clientY - drag[1]) * 0.17, -12, 20)
        size()
      },
      { signal },
    )
    canvas.addEventListener(
      'lostpointercapture',
      () => {
        drag = null
      },
      { signal },
    )
    canvas.addEventListener('dblclick', reset, { signal })
    let last = 0
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    function tick(now: number) {
      frame = requestAnimationFrame(tick)
      if (now - last < 15) return
      const sample = readFrame()
      if (!sample && now - last < 32) return
      const motions = reduced.matches ? [] : (sample?.motions ?? [])
      const body = reduced.matches ? [] : (sample?.body ?? [])
      const lips = sample?.lips ?? null
      pose(reduced.matches ? 0 : Math.min((now - last) / 1000, 0.08), motions, body, lips)
      last = now
      const current = motions.reduce((max, item) => (item.weight > max.weight ? item : max), {
        weight: 0.05,
        pose: 'Idle',
      } as { weight: number; pose: string })
      if (canvas.dataset.pose !== current.pose) canvas.dataset.pose = current.pose
      const mouth = lips?.some((x) => x > 0.015) ? 'open' : 'rest'
      if (canvas.dataset.mouth !== mouth) canvas.dataset.mouth = mouth
      view.render(scene, camera)
    }
    tick(performance.now())
    signal.addEventListener('abort', dispose, { once: true })
    return {
      zoom() {
        close = !close
        size()
        return close
      },
      reset,
    }
  } catch (e) {
    dispose()
    throw e
  }
}
