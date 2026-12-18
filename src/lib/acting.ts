import * as THREE from 'three'
import { shapes } from './lips'
import { clipSeconds, type Pose, type Motion } from './performance'

// V16 A3 leaves the knuckle in front of the chin. These local rotations
// come from a two-link solve at 1.55 s, moving the wrist by (9,7.9,-28.05)
// millimetres while preserving palm orientation. Modify only cloned tracks.
const contactOffsets = new Map([
  ['UpperArmR.quaternion', new THREE.Quaternion(-0.0140079, 0, -0.005674, 0.9998858)],
  ['ForearmR.quaternion', new THREE.Quaternion(-0.096806, 0, 0.0073636, 0.995276)],
  ['PalmR.quaternion', new THREE.Quaternion(0.0694285, -0.0274198, -0.0790333, 0.9940732)],
])
function alignKnuckle(track: THREE.KeyframeTrack) {
  const offset = contactOffsets.get(track.name)
  if (!offset) return track
  const copy = track.clone()
  const q = new THREE.Quaternion(),
    delta = new THREE.Quaternion()
  copy.times.forEach((t, i) => {
    const strength =
      THREE.MathUtils.smoothstep(t, 0.86, 1.27) * (1 - THREE.MathUtils.smoothstep(t, 2.18, 2.56))
    if (strength > 0) {
      delta.identity().slerp(offset, strength)
      q.fromArray(track.values, i * 4)
        .multiply(delta)
        .normalize()
        .toArray(copy.values, i * 4)
    }
  })
  return copy
}

// Share immutable keyframes. Each layer has its own Idle contribution, so
// a change in eyebrow intensity never scales a hand away from the chin.
function layer(mixer: THREE.AnimationMixer, clips: THREE.AnimationClip[], facial: boolean) {
  function split(name: string) {
    const source = THREE.AnimationClip.findByName(clips, name)
    if (!source) throw Error('Missing V16 pose ' + name)
    const tracks = source.tracks.filter(
      (track) => track.name.endsWith('.morphTargetInfluences') === facial,
    )
    if (!tracks.length) throw Error('Incomplete V16 pose ' + name)
    const clip = new THREE.AnimationClip(
      name + (facial ? ':face' : ':body'),
      source.duration,
      name === 'A3' && !facial ? tracks.map(alignKnuckle) : tracks,
    )
    return mixer.clipAction(clip).play()
  }
  const idle = split('Idle')
  const actions = new Map<Pose, THREE.AnimationAction>()
  return (motions: Motion[]) => {
    let total = 0
    for (const action of actions.values()) action.setEffectiveWeight(0)
    for (const motion of motions) {
      const { pose, weight } = motion
      if (weight <= 0) continue
      let action = actions.get(pose)
      if (!action) {
        action = split(pose)
        action.paused = true
        action.setEffectiveWeight(0)
        actions.set(pose, action)
      }
      // Adjacent parts can share a clip. A mixer has only one action per
      // clip, so accumulate their weights and interpolate sample locations.
      const time = clipSeconds(motion, action.getClip().duration)
      const added = action.getEffectiveWeight() + weight
      action.time += ((time - action.time) * weight) / added
      action.setEffectiveWeight(added)
      total += weight
    }
    idle.setEffectiveWeight(Math.max(0, 1 - total))
  }
}

export function acting(
  mixer: THREE.AnimationMixer,
  clips: THREE.AnimationClip[],
  face: THREE.Mesh,
) {
  const dict = face.morphTargetDictionary!
  const weights = face.morphTargetInfluences!
  const visemes = shapes.map((key) => dict[key])
  const expression = layer(mixer, clips, true)
  const gesture = layer(mixer, clips, false)
  const original = weights.slice(),
    smoothed = weights.slice()
  // Never stretch a blink to the duration of a long phrase. Read it at
  // natural speed from the Idle track, independent of the two pose clocks.
  const idle = THREE.AnimationClip.findByName(clips, 'Idle')
  if (!idle) throw Error('Missing Idle')
  const morphs = idle.tracks.find((t) => t.name.endsWith('.morphTargetInfluences'))!
  const blink = new THREE.LinearInterpolant(morphs.times, morphs.values, morphs.getValueSize())
  const mouths = Object.entries(dict).filter(([name]) => name.endsWith('_Mouth'))
  // Interpolate actual bone transforms too: a pause, a seek or an interrupted
  // line can jump to an unrelated sample even on a continuous timeline.
  const bones: {
    node: THREE.Bone
    rawP: THREE.Vector3
    rawQ: THREE.Quaternion
    p: THREE.Vector3
    q: THREE.Quaternion
  }[] = []
  const root = mixer.getRoot()
  if (root instanceof THREE.Object3D)
    root.traverse((node) => {
      if (node instanceof THREE.Bone)
        bones.push({
          node,
          rawP: node.position.clone(),
          rawQ: node.quaternion.clone(),
          p: node.position.clone(),
          q: node.quaternion.clone(),
        })
    })
  return (dt: number, motions: Motion[], body: Motion[], lips: number[] | null) => {
    // Three can skip writing an unchanged track. Restore the unfiltered
    // last result before evaluating so our smoothing never feeds the mixer.
    for (let i = 0; i < weights.length; i++) weights[i] = original[i]
    for (const b of bones) {
      b.node.position.copy(b.rawP)
      b.node.quaternion.copy(b.rawQ)
    }
    expression(motions)
    gesture(body)
    mixer.update(dt)
    for (let i = 0; i < weights.length; i++) original[i] = weights[i]
    const damping = (tau: number) => (dt === 0 ? 1 : 1 - Math.exp(-dt / tau))
    const follow = damping(lips ? 0.079 : 0.15)
    for (const b of bones) {
      b.rawP.copy(b.node.position)
      b.rawQ.copy(b.node.quaternion)
      b.node.position.copy(b.p.lerp(b.rawP, follow))
      b.node.quaternion.copy(b.q.slerp(b.rawQ, follow))
    }
    weights[dict.E1_Blush] = Math.min(
      1,
      motions.reduce((sum, m) => sum + (m.blush ?? 0), 0),
    )
    const faceFollow = damping(lips ? 0.045 : 0.105)
    const cheekFollow = damping(0.17)
    for (let i = 0; i < weights.length; i++) {
      const alpha = i === dict.E1_Blush ? cheekFollow : faceFollow
      smoothed[i] += (weights[i] - smoothed[i]) * alpha
      weights[i] = smoothed[i]
    }
    const closed = (weights[dict.B2_Eyes] ?? 0) + (weights[dict.D3_Eyes] ?? 0)
    weights[dict.Blink] =
      dt === 0
        ? 0
        : blink.evaluate(mixer.time % idle.duration)[dict.Blink] * Math.max(0, 1 - closed)
    // Live mouth shapes use the audio clock directly even during a crossfade.
    const level = lips ? Math.max(...lips) : 0
    for (const [name, index] of mouths) {
      const smile = ['B1_Mouth', 'B2_Mouth', 'E2_Mouth'].includes(name)
      weights[index] *= smile ? 0.78 * (1 - level) : 0
    }
    visemes.forEach((idx, i) => {
      weights[idx] = lips?.[i] ?? 0
    })
  }
}
