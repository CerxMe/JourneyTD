<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import * as THREE from 'three'

const canvas = ref(null)

const HEX_RADIUS = 1
const CHUNK_SIZE = 8
const CHUNK_CELLS = CHUNK_SIZE * CHUNK_SIZE
const COL_STEP = HEX_RADIUS * 1.5
const ROW_STEP = HEX_RADIUS * Math.sqrt(3)

let renderer
let scene
let camera
let animationFrame
let resizeObserver
let geometry
let material
let raycaster
let ground
let dragging = false
let lastPointer = { x: 0, y: 0 }

const view = { x: 0, z: 0, dist: 46 }
const target = { x: 0, z: 0, dist: 46 }
const chunks = new Map()
const queue = []
const queued = new Set()

function chunkKey (cq, cr) {
  return `${cq}:${cr}`
}

function axialToWorld (q, r) {
  return { x: COL_STEP * q, z: ROW_STEP * (r + q / 2) }
}

function worldToAxial (x, z) {
  const q = x / COL_STEP
  return { q, r: z / ROW_STEP - q / 2 }
}

function hash (x, y) {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}

function smoothNoise (q, r) {
  const a = hash(q, r)
  const b = hash(q + 1, r)
  const c = hash(q, r + 1)
  const d = hash(q + 1, r + 1)
  const wx = hash(q * 3, r * 7)
  const wy = hash(q * 5, r * 11)
  const sx = wx * wx * (3 - 2 * wx)
  const sy = wy * wy * (3 - 2 * wy)
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(a, b, sx),
    THREE.MathUtils.lerp(c, d, sx),
    sy
  )
}

function sampleHex (q, r) {
  const n = smoothNoise(Math.floor(q / 5), Math.floor(r / 5)) * 0.58
    + smoothNoise(Math.floor(q / 12), Math.floor(r / 12)) * 0.28
    + smoothNoise(q, r) * 0.14
  const height = 0.22 + n * 2.25
  const color = new THREE.Color()
  if (n < 0.28) color.set('#315a66')
  else if (n < 0.42) color.set('#7aa98c')
  else if (n < 0.68) color.set('#96c5a0')
  else if (n < 0.82) color.set('#c1bd83')
  else color.set('#d8d0a1')
  return { q, r, height, color }
}

function chunkBounds (cq, cr) {
  const q0 = cq * CHUNK_SIZE
  const r0 = cr * CHUNK_SIZE
  const points = [
    axialToWorld(q0, r0),
    axialToWorld(q0 + CHUNK_SIZE - 1, r0),
    axialToWorld(q0, r0 + CHUNK_SIZE - 1),
    axialToWorld(q0 + CHUNK_SIZE - 1, r0 + CHUNK_SIZE - 1)
  ]
  return {
    minX: Math.min(...points.map(p => p.x)) - HEX_RADIUS,
    maxX: Math.max(...points.map(p => p.x)) + HEX_RADIUS,
    minZ: Math.min(...points.map(p => p.z)) - HEX_RADIUS,
    maxZ: Math.max(...points.map(p => p.z)) + HEX_RADIUS
  }
}

function overlaps (a, b) {
  return a.maxX >= b.minX && a.minX <= b.maxX && a.maxZ >= b.minZ && a.minZ <= b.maxZ
}

function createChunk (cq, cr) {
  const mesh = new THREE.InstancedMesh(geometry, material, CHUNK_CELLS)
  mesh.name = 'infinite-hex-chunk'
  mesh.frustumCulled = false

  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const quaternion = new THREE.Quaternion()
  const scale = new THREE.Vector3()

  let i = 0
  for (let dq = 0; dq < CHUNK_SIZE; dq++) {
    for (let dr = 0; dr < CHUNK_SIZE; dr++) {
      const q = cq * CHUNK_SIZE + dq
      const r = cr * CHUNK_SIZE + dr
      const cell = sampleHex(q, r)
      const world = axialToWorld(q, r)
      position.set(world.x, 0, world.z)
      scale.set(1, cell.height, 1)
      matrix.compose(position, quaternion, scale)
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, cell.color)
      i++
    }
  }

  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
  mesh.userData.chunkKey = chunkKey(cq, cr)
  scene.add(mesh)
  chunks.set(mesh.userData.chunkKey, mesh)
}

function unloadChunk (key) {
  const mesh = chunks.get(key)
  if (!mesh) return
  scene.remove(mesh)
  mesh.dispose()
  chunks.delete(key)
}

function visibleRect () {
  const rect = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
  const hit = new THREE.Vector3()

  raycaster.setFromCamera(new THREE.Vector2(-1, -1), camera)
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    raycaster.setFromCamera(new THREE.Vector2(x, y), camera)
    if (!raycaster.ray.intersectPlane(ground, hit)) continue
    rect.minX = Math.min(rect.minX, hit.x)
    rect.maxX = Math.max(rect.maxX, hit.x)
    rect.minZ = Math.min(rect.minZ, hit.z)
    rect.maxZ = Math.max(rect.maxZ, hit.z)
  }

  const width = rect.maxX - rect.minX
  const depth = rect.maxZ - rect.minZ
  const padX = width * 0.15
  const padZ = depth * 0.15
  return {
    minX: rect.minX - padX,
    maxX: rect.maxX + padX,
    minZ: rect.minZ - padZ,
    maxZ: rect.maxZ + padZ
  }
}

function updateChunks () {
  const rect = visibleRect()
  const corners = [
    worldToAxial(rect.minX, rect.minZ),
    worldToAxial(rect.maxX, rect.minZ),
    worldToAxial(rect.maxX, rect.maxZ),
    worldToAxial(rect.minX, rect.maxZ)
  ]
  const qValues = corners.map(point => point.q)
  const rValues = corners.map(point => point.r)
  const qMin = Math.floor((Math.min(...qValues) - 1) / CHUNK_SIZE)
  const qMax = Math.floor((Math.max(...qValues) + 1) / CHUNK_SIZE)
  const rMin = Math.floor((Math.min(...rValues) - 1) / CHUNK_SIZE)
  const rMax = Math.floor((Math.max(...rValues) + 1) / CHUNK_SIZE)
  const desired = new Set()

  for (let cq = qMin; cq <= qMax; cq++) {
    for (let cr = rMin; cr <= rMax; cr++) {
      if (!overlaps(chunkBounds(cq, cr), rect)) continue
      const key = chunkKey(cq, cr)
      desired.add(key)
      if (!chunks.has(key) && !queued.has(key)) {
        queue.push({ cq, cr, key })
        queued.add(key)
      }
    }
  }

  for (const key of [...chunks.keys()]) {
    if (!desired.has(key)) unloadChunk(key)
  }

  queue.sort((a, b) => {
    const wa = axialToWorld(a.cq * CHUNK_SIZE, a.cr * CHUNK_SIZE)
    const wb = axialToWorld(b.cq * CHUNK_SIZE, b.cr * CHUNK_SIZE)
    return (wa.x - view.x) ** 2 + (wa.z - view.z) ** 2
      - ((wb.x - view.x) ** 2 + (wb.z - view.z) ** 2)
  })

  let built = 0
  while (queue.length && built < 6) {
    const next = queue.shift()
    queued.delete(next.key)
    if (!desired.has(next.key) || chunks.has(next.key)) continue
    createChunk(next.cq, next.cr)
    built++
  }
}

function applyCamera () {
  const pitch = 0.98
  const height = view.dist * Math.sin(pitch)
  const back = view.dist * Math.cos(pitch)
  camera.position.set(view.x, height, view.z + back)
  camera.lookAt(view.x, 0, view.z)
  camera.updateMatrixWorld()
}

function resize () {
  if (!renderer || !canvas.value) return
  const width = canvas.value.clientWidth
  const height = canvas.value.clientHeight
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(width, height, false)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
}

function tick () {
  animationFrame = requestAnimationFrame(tick)
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const ease = reducedMotion ? 1 : 0.12
  view.x += (target.x - view.x) * ease
  view.z += (target.z - view.z) * ease
  view.dist += (target.dist - view.dist) * ease
  applyCamera()
  updateChunks()
  renderer.render(scene, camera)
}

function pan (dx, dy) {
  const worldPerPixel = (
    2 * view.dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  ) / canvas.value.clientHeight
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
  right.y = 0
  right.normalize()
  const forward = new THREE.Vector3()
  camera.getWorldDirection(forward)
  forward.y = 0
  forward.normalize()
  target.x += (-right.x * dx - forward.x * dy) * worldPerPixel
  target.z += (-right.z * dx - forward.z * dy) * worldPerPixel
}

onMounted(() => {
  renderer = new THREE.WebGLRenderer({ canvas: canvas.value, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  scene = new THREE.Scene()
  scene.background = new THREE.Color('#74569b')
  scene.fog = new THREE.Fog('#74569b', 55, 150)

  const width = canvas.value.clientWidth
  const height = canvas.value.clientHeight
  camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1200)

  const hemisphere = new THREE.HemisphereLight('#d8bfd8', '#315a66', 1.7)
  scene.add(hemisphere)
  const sun = new THREE.DirectionalLight('#f7ffae', 2.1)
  sun.position.set(-30, 55, 20)
  scene.add(sun)

  geometry = new THREE.CylinderGeometry(HEX_RADIUS * 0.94, HEX_RADIUS * 0.94, 1, 6)
  geometry.rotateY(Math.PI / 6)
  geometry.translate(0, 0.5, 0)
  material = new THREE.MeshStandardMaterial({
    roughness: 0.82,
    metalness: 0.04,
    flatShading: true,
    vertexColors: true
  })

  raycaster = new THREE.Raycaster()
  ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

  resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas.value)
  resize()
  applyCamera()
  updateChunks()
  tick()

  canvas.value.addEventListener('contextmenu', preventContextMenu)
  canvas.value.addEventListener('pointerdown', pointerDown)
  canvas.value.addEventListener('pointermove', pointerMove)
  canvas.value.addEventListener('pointerup', pointerUp)
  canvas.value.addEventListener('pointercancel', pointerUp)
  canvas.value.addEventListener('wheel', wheel, { passive: false })
})

function preventContextMenu (event) {
  event.preventDefault()
}

function pointerDown (event) {
  if (event.button !== 2) return
  dragging = true
  lastPointer = { x: event.clientX, y: event.clientY }
  canvas.value.setPointerCapture(event.pointerId)
  event.preventDefault()
}

function pointerMove (event) {
  if (!dragging) return
  pan(event.clientX - lastPointer.x, event.clientY - lastPointer.y)
  lastPointer = { x: event.clientX, y: event.clientY }
}

function pointerUp (event) {
  dragging = false
  if (event.pointerId !== undefined && canvas.value.hasPointerCapture(event.pointerId)) {
    canvas.value.releasePointerCapture(event.pointerId)
  }
}

function wheel (event) {
  event.preventDefault()
  target.dist = THREE.MathUtils.clamp(target.dist * (event.deltaY > 0 ? 1.12 : 1 / 1.12), 16, 120)
}

onUnmounted(() => {
  if (animationFrame) cancelAnimationFrame(animationFrame)
  if (resizeObserver) resizeObserver.disconnect()
  canvas.value?.removeEventListener('contextmenu', preventContextMenu)
  canvas.value?.removeEventListener('pointerdown', pointerDown)
  canvas.value?.removeEventListener('pointermove', pointerMove)
  canvas.value?.removeEventListener('pointerup', pointerUp)
  canvas.value?.removeEventListener('pointercancel', pointerUp)
  canvas.value?.removeEventListener('wheel', wheel)
  for (const mesh of chunks.values()) {
    scene.remove(mesh)
    mesh.dispose()
  }
  geometry?.dispose()
  material?.dispose()
  renderer?.dispose()
})
</script>

<template lang="pug">
canvas.infiniteHexMap(ref="canvas")
</template>

<style scoped lang="stylus">
.infiniteHexMap
  position absolute
  inset 0
  width 100%
  height 100%
  display block
  cursor grab
  touch-action none
  &:active
    cursor grabbing
</style>
