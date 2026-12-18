import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { acting } from '../src/lib/acting'

test('A3 rests against the V16 chin throughout the hold without changing the source model', async () => {
  // Test the real skinned surfaces in Node without loading browser textures.
  const bytes = await readFile('public/Kurisu.glb')
  const size = bytes.readUInt32LE(12)
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + size))
  for (const mesh of json.meshes) for (const p of mesh.primitives) delete p.material
  delete json.images
  delete json.materials
  delete json.textures
  bytes.write(JSON.stringify(json).padEnd(size), 20, size)
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  const expression = scene.getObjectByName('Expression') as THREE.Mesh
  const hand = scene.getObjectByName('HandR') as THREE.SkinnedMesh
  const face = scene.getObjectByName('Face') as THREE.SkinnedMesh
  const raw = THREE.AnimationClip.findByName(animations, 'A3')!.tracks.find(
    (t) => t.name === 'ForearmR.quaternion',
  )!
  const original = raw.values.slice()
  const update = acting(new THREE.AnimationMixer(scene), animations, expression)
  const v = new THREE.Vector3()
  function extreme(mesh: THREE.SkinnedMesh, top: boolean) {
    let y = top ? -Infinity : Infinity
    const best = new THREE.Vector3()
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      mesh.localToWorld(mesh.getVertexPosition(i, v))
      if (top ? v.y > y : v.z > 0.066 && v.y < y) {
        y = v.y
        best.copy(v)
      }
    }
    return best
  }
  for (const phase of [1, 1.25, 1.5, 1.75, 2]) {
    for (let i = 0; i < 60; i++) update(1 / 60, [], [{ pose: 'A3', phase, weight: 1 }], [])
    scene.updateMatrixWorld(true)
    hand.skeleton.update()
    face.skeleton.update()
    const tip = extreme(hand, true),
      chin = extreme(face, false)
    assert.ok(tip.distanceTo(chin) < 0.0035, 'knuckle is too far from the chin')
    assert.ok(tip.y <= chin.y + 0.0002, 'knuckle crosses the chin')
  }
  assert.deepEqual(raw.values, original)
})
