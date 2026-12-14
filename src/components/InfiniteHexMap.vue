<script setup>
// Vue zajišťuje životní cyklus komponenty a odkaz na canvas.
// Three.js vykresluje 3D hexagonální mapu.
import { ref, onMounted, onUnmounted } from 'vue'
import * as THREE from 'three'

const canvas = ref(null)

// --- Rozměry mapy ---
const HEX_RADIUS = 1
const CHUNK_SIZE = 8 // Počet hexů na jednu stranu bloku
const CHUNK_CELLS = CHUNK_SIZE * CHUNK_SIZE
const COL_STEP = HEX_RADIUS * 1.5
const ROW_STEP = HEX_RADIUS * Math.sqrt(3)

// --- Three.js objekty ---
let renderer, scene, camera
let geometry, material, raycaster, ground
let animationFrame, resizeObserver

// --- Ovládání kamery ---
const view = { x: 0, z: 0, dist: 46 }   // Aktuální poloha
const target = { x: 0, z: 0, dist: 46 } // Cílová poloha (kamera se k ní plynule posouvá)
let dragging = false
let lastPointer = { x: 0, y: 0 }

// --- Správa načtených bloků mapy ---
// Map obsahuje již vytvořené bloky; queue čeká na vytvoření dalších.
const chunks = new Map()
const queue = []
const queued = new Set()

function chunkKey (cq, cr) {
  return `${cq}:${cr}`
}

// Převod hexagonálních souřadnic (q, r) na souřadnice ve 3D světě.
function axialToWorld (q, r) {
  return { x: COL_STEP * q, z: ROW_STEP * (r + q / 2) }
}

// Přibližný převod pozice ve světě zpět na hexagonální souřadnice.
function worldToAxial (x, z) {
  const q = x / COL_STEP
  return { q, r: z / ROW_STEP - q / 2 }
}

// Deterministický pseudonáhodný výpočet: stejné souřadnice vždy vrátí stejnou hodnotu.
function hash (x, y) {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}

// Vytvoří plynulejší šum z několika okolních hodnot.
function smoothNoise (q, r) {
  const a = hash(q, r)
  const b = hash(q + 1, r)
  const c = hash(q, r + 1)
  const d = hash(q + 1, r + 1)

  const wx = hash(q * 3, r * 7)
  const wy = hash(q * 5, r * 11)
  const sx = wx * wx * (3 - 2 * wx)
  const sy = wy * wy * (3 - 2 * wy)

  const top = THREE.MathUtils.lerp(a, b, sx)
  const bottom = THREE.MathUtils.lerp(c, d, sx)
  return THREE.MathUtils.lerp(top, bottom, sy)
}

// Vypočítá hranice jednoho bloku, aby šlo poznat, zda je v záběru kamery.
function chunkBounds (cq, cr) {
  const q0 = cq * CHUNK_SIZE
  const r0 = cr * CHUNK_SIZE
  const last = CHUNK_SIZE - 1

  const points = [
    axialToWorld(q0, r0),
    axialToWorld(q0 + last, r0),
    axialToWorld(q0, r0 + last),
    axialToWorld(q0 + last, r0 + last)
  ]

  return {
    minX: Math.min(...points.map(p => p.x)) - HEX_RADIUS,
    maxX: Math.max(...points.map(p => p.x)) + HEX_RADIUS,
    minZ: Math.min(...points.map(p => p.z)) - HEX_RADIUS,
    maxZ: Math.max(...points.map(p => p.z)) + HEX_RADIUS
  }
}

// Vrátí true, když se dva obdélníky překrývají.
function overlaps (a, b) {
  return a.maxX >= b.minX && a.minX <= b.maxX &&
      a.maxZ >= b.minZ && a.minZ <= b.maxZ
}

// Vytvoří celý blok hexů najednou (InstancedMesh šetří výkon).
function createChunk (cq, cr) {
  const mesh = new THREE.InstancedMesh(geometry, material, CHUNK_CELLS)
  mesh.name = 'infinite-hex-chunk'
  mesh.frustumCulled = false

  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const quaternion = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  let index = 0

  for (let dq = 0; dq < CHUNK_SIZE; dq++) {
    for (let dr = 0; dr < CHUNK_SIZE; dr++) {
      const q = cq * CHUNK_SIZE + dq
      const r = cr * CHUNK_SIZE + dr
      const world = axialToWorld(q, r)

      position.set(world.x, 0, world.z)
      scale.set(1, 1, 1)
      matrix.compose(position, quaternion, scale)

      mesh.setMatrixAt(index, matrix)
      mesh.setColorAt(index, new THREE.Color('#7aa98c'))
      index++
    }
  }

  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
  mesh.userData.chunkKey = chunkKey(cq, cr)

  scene.add(mesh)
  chunks.set(mesh.userData.chunkKey, mesh)
}

// Odstraní blok, který už není vidět.
function unloadChunk (key) {
  const mesh = chunks.get(key)
  if (!mesh) return

  scene.remove(mesh)
  mesh.dispose()
  chunks.delete(key)
}

// Zjistí obdélník země, který kamera právě vidí.
function visibleRect () {
  const rect = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
  const hit = new THREE.Vector3()

  // Každý roh obrazovky promítneme na rovinu země.
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    raycaster.setFromCamera(new THREE.Vector2(x, y), camera)
    if (!raycaster.ray.intersectPlane(ground, hit)) continue

    rect.minX = Math.min(rect.minX, hit.x)
    rect.maxX = Math.max(rect.maxX, hit.x)
    rect.minZ = Math.min(rect.minZ, hit.z)
    rect.maxZ = Math.max(rect.maxZ, hit.z)
  }

  // Přidáme okraj, aby se mapa při pohybu kamery hned neodkrývala.
  const padX = (rect.maxX - rect.minX) * 0.15
  const padZ = (rect.maxZ - rect.minZ) * 0.15

  return {
    minX: rect.minX - padX,
    maxX: rect.maxX + padX,
    minZ: rect.minZ - padZ,
    maxZ: rect.maxZ + padZ
  }
}

// Načte viditelné bloky a odstraní ty, které vyšly mimo obraz.
function updateChunks () {
  const rect = visibleRect()
  const corners = [
    worldToAxial(rect.minX, rect.minZ),
    worldToAxial(rect.maxX, rect.minZ),
    worldToAxial(rect.maxX, rect.maxZ),
    worldToAxial(rect.minX, rect.maxZ)
  ]

  const qValues = corners.map(p => p.q)
  const rValues = corners.map(p => p.r)
  const qMin = Math.floor((Math.min(...qValues) - 1) / CHUNK_SIZE)
  const qMax = Math.floor((Math.max(...qValues) + 1) / CHUNK_SIZE)
  const rMin = Math.floor((Math.min(...rValues) - 1) / CHUNK_SIZE)
  const rMax = Math.floor((Math.max(...rValues) + 1) / CHUNK_SIZE)
  const desired = new Set()

  // Najdeme bloky, které by měly být právě načtené.
  for (let cq = qMin; cq <= qMax; cq++) {
    for (let cr = rMin; cr <= rMax; cr++) {
      if (!overlaps(chunkBounds(cq, cr), rect)) continue

      const key = chunkKey(cq, cr)
      desired.add(key)

      // Blok nezařadíme do fronty dvakrát.
      if (!chunks.has(key) && !queued.has(key)) {
        queue.push({ cq, cr, key })
        queued.add(key)
      }
    }
  }

  // Uvolníme bloky mimo aktuální záběr.
  for (const key of chunks.keys()) {
    if (!desired.has(key)) unloadChunk(key)
  }

  // Bloky blíž ke kameře se vytvoří jako první.
  queue.sort((a, b) => {
    const wa = axialToWorld(a.cq * CHUNK_SIZE, a.cr * CHUNK_SIZE)
    const wb = axialToWorld(b.cq * CHUNK_SIZE, b.cr * CHUNK_SIZE)
    const distanceA = (wa.x - view.x) ** 2 + (wa.z - view.z) ** 2
    const distanceB = (wb.x - view.x) ** 2 + (wb.z - view.z) ** 2
    return distanceA - distanceB
  })

  // V jednom snímku vytvoříme nejvýše 6 bloků, aby se obraz nezasekl.
  let built = 0
  while (queue.length && built < 6) {
    const next = queue.shift()
    queued.delete(next.key)

    if (!desired.has(next.key) || chunks.has(next.key)) continue
    createChunk(next.cq, next.cr)
    built++
  }
}

// Nastaví polohu kamery podle aktuálního pohledu.
function applyCamera () {
  const pitch = 0.98
  const height = view.dist * Math.sin(pitch)
  const back = view.dist * Math.cos(pitch)

  camera.position.set(view.x, height, view.z + back)
  camera.lookAt(view.x, 0, view.z)
  camera.updateMatrixWorld()
}

// Přizpůsobí vykreslování velikosti canvasu.
function resize () {
  if (!renderer || !canvas.value) return

  const width = canvas.value.clientWidth
  const height = canvas.value.clientHeight
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(width, height, false)

  camera.aspect = width / height
  camera.updateProjectionMatrix()
}

// Hlavní animační smyčka: pohyb kamery, načítání bloků a vykreslení.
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

// Posune mapu podle pohybu myši.
function pan (dx, dy) {
  const worldPerPixel =
      (2 * view.dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) /
      canvas.value.clientHeight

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

// --- Inicializace komponenty ---
onMounted(() => {
  // Renderer vykresluje scénu do canvasu v šabloně.
  renderer = new THREE.WebGLRenderer({ canvas: canvas.value, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

  scene = new THREE.Scene()
  scene.background = new THREE.Color('#74569b')
  scene.fog = new THREE.Fog('#74569b', 55, 150)

  const width = canvas.value.clientWidth
  const height = canvas.value.clientHeight
  camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1200)

  // Světla: měkké okolní světlo a směrové „slunce“.
  scene.add(new THREE.HemisphereLight('#d8bfd8', '#F15a66', 1.7))
  const sun = new THREE.DirectionalLight('#f7ffae', 2.1)
  sun.position.set(-30, 55, 20)
  scene.add(sun)

  // Základní tvar hexu. Šest stran znamená válec se šesti segmenty.
  geometry = new THREE.CylinderGeometry(HEX_RADIUS * 0.94, HEX_RADIUS * 0.94, 1, 6)
  geometry.rotateY(Math.PI / 6)
  geometry.translate(0, 0.5, 0)

  material = new THREE.MeshStandardMaterial({ color: '#7aa98c', flatShading: true })

  // Raycaster pomáhá promítnout rohy obrazovky na rovinu země.
  raycaster = new THREE.Raycaster()
  ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

  // Při změně velikosti prvku znovu nastavíme renderer a kameru.
  resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas.value)

  resize()
  applyCamera()
  updateChunks()
  tick()

  // Připojíme ovládací události.
  canvas.value.addEventListener('contextmenu', preventContextMenu)
  canvas.value.addEventListener('pointerdown', pointerDown)
  canvas.value.addEventListener('pointermove', pointerMove)
  canvas.value.addEventListener('pointerup', pointerUp)
  canvas.value.addEventListener('pointercancel', pointerUp)
  canvas.value.addEventListener('wheel', wheel, { passive: false })
})

// Zabrání otevření menu po kliknutí pravým tlačítkem.
function preventContextMenu (event) {
  event.preventDefault()
}

// Pravé tlačítko myši zahájí posouvání mapy.
function pointerDown (event) {
  if (event.button !== 2) return

  dragging = true
  lastPointer = { x: event.clientX, y: event.clientY }
  canvas.value.setPointerCapture(event.pointerId)
  event.preventDefault()
}

// Během tažení mapu posouváme o rozdíl pozice myši.
function pointerMove (event) {
  if (!dragging) return

  pan(event.clientX - lastPointer.x, event.clientY - lastPointer.y)
  lastPointer = { x: event.clientX, y: event.clientY }
}

// Ukončí tažení (např. po uvolnění tlačítka myši).
function pointerUp (event) {
  dragging = false

  if (event.pointerId !== undefined && canvas.value.hasPointerCapture(event.pointerId)) {
    canvas.value.releasePointerCapture(event.pointerId)
  }
}

// Kolečko myši přibližuje a oddaluje mapu.
function wheel (event) {
  event.preventDefault()
  const zoomFactor = event.deltaY > 0 ? 1.12 : 1 / 1.12
  target.dist = THREE.MathUtils.clamp(target.dist * zoomFactor, 16, 120)
}

// --- Úklid při odstranění komponenty ---
// Zastavíme animaci, odpojíme události a uvolníme GPU prostředky.
onUnmounted(() => {
  if (animationFrame) cancelAnimationFrame(animationFrame)
  resizeObserver?.disconnect()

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
// Canvas vyplní celý rodičovský element.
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
