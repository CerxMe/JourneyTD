<script setup>
// Vue zajišťuje životní cyklus komponenty a odkaz na canvas.
// Three.js vykresluje 3D hexagonální mapu.
import { ref, onMounted, onUnmounted } from 'vue'
import * as THREE from 'three'
import HexGrid from '../game/objects/hexGrid.js'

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
let selectionOutline
let objectHexes = []

// --- Ovládání kamery ---
const view = { x: 0, z: 0, dist: 46 }   // Aktuální poloha
const target = { x: 0, z: 0, dist: 46 } // Cílová poloha (kamera se k ní plynule posouvá)
let panningPointerId = null
const lastPanPosition = new THREE.Vector3()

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
  camera.position.set(view.x, view.dist, view.z)
  camera.lookAt(view.x, 0, view.z)
  camera.updateMatrixWorld()
}

function setRayFromPointer (event) {
  const rect = canvas.value.getBoundingClientRect()
  const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
  )
  raycaster.setFromCamera(pointer, camera)
}

function pointerToGround (event) {
  setRayFromPointer(event)
  const position = new THREE.Vector3()
  return raycaster.ray.intersectPlane(ground, position) ? position : null
}

function startPan (event) {
  if (event.button !== 2) return

  const position = pointerToGround(event)
  if (!position) return

  event.preventDefault()
  panningPointerId = event.pointerId
  lastPanPosition.copy(position)
  canvas.value.setPointerCapture(event.pointerId)
}

function pan (event) {
  if (event.pointerId !== panningPointerId) return
  if ((event.buttons & 2) === 0) {
    endPan(event)
    return
  }

  const position = pointerToGround(event)
  if (!position) return

  view.x += lastPanPosition.x - position.x
  view.z += lastPanPosition.z - position.z
  applyCamera()
}

function endPan (event) {
  if (event.pointerId !== panningPointerId) return

  const pointerId = panningPointerId
  panningPointerId = null
  if (canvas.value?.hasPointerCapture(pointerId)) {
    canvas.value.releasePointerCapture(pointerId)
  }
}

function selectHex (event) {
  if (event.button !== 0) return

  setRayFromPointer(event)
  const hit = raycaster.intersectObjects([...chunks.values()])[0]
  if (!hit) return

  const matrix = new THREE.Matrix4()
  hit.object.getMatrixAt(hit.instanceId, matrix)
  selectionOutline.position.setFromMatrixPosition(matrix)
  selectionOutline.position.y = 1.4
  selectionOutline.visible = true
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

  applyCamera()
  updateChunks()
  renderer.render(scene, camera)
}

// --- Inicializace komponenty ---
onMounted(() => {
  // Renderer vykresluje scénu do canvasu v šabloně.
  renderer = new THREE.WebGLRenderer({ canvas: canvas.value, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

  scene = new THREE.Scene()
  scene.background = new THREE.Color(0x000000)

  const scale = 10
  const browserWidth = window.innerWidth
  const browserHeight = window.innerHeight
  const aspect = browserWidth / browserHeight
  camera = new THREE.OrthographicCamera(
      -scale * aspect,
      scale * aspect,
      scale,
      -scale,
      1,
      1000
  )

  // Světla: měkké okolní světlo a směrové „slunce“.
  scene.add(new THREE.HemisphereLight('#d8bfd8', '#F15a66', 1.7))
  const sun = new THREE.DirectionalLight('#f7ffae', 2.1)
  sun.position.set(-30, 55, 20)
  scene.add(sun)

  const hexGrid = new HexGrid(new THREE.Vector3(0, 0, 0))
  hexGrid.createMap(1)

  const colors = ['#6d81ff', '#be9bff', '#00bcaa', '#ff5470', '#ffd9ae', '#7fceff', '#9968e2']
  const objectGroup = new THREE.Group()
  objectGroup.rotation.x = -Math.PI / 2
  objectGroup.position.y = 1.00

  hexGrid.populatedHexes.forEach((hex, index) => {
    hex.mesh.geometry.dispose()
    hex.mesh.material.dispose()
    hex.dimensions = { width: 1, height: 0.35 }
    hex.slopeRatio = 1
    hex.setColor(new THREE.Color(colors[index % colors.length]))
    hex.updateHexObject()
    objectGroup.add(hex.mesh)
    objectHexes.push(hex)
  })
  scene.add(objectGroup)

  // Základní tvar hexu. Šest stran znamená válec se šesti segmenty.
  geometry = new THREE.CylinderGeometry(HEX_RADIUS * 0.94, HEX_RADIUS * 0.94, 1, 6)
  geometry.rotateY(Math.PI / 6)
  geometry.translate(0, 0.5, 0)

  material = new THREE.MeshStandardMaterial({ color: '#74569b', flatShading: true })

  const outlinePoints = Array.from({ length: 6 }, (_, index) => {
    const angle = index * Math.PI / 3
    return new THREE.Vector3(Math.cos(angle) * HEX_RADIUS * 0.94, 0, Math.sin(angle) * HEX_RADIUS * 0.94)
  })
  selectionOutline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(outlinePoints),
      new THREE.LineBasicMaterial({ color: '#ffff00' })
  )
  selectionOutline.visible = false
  scene.add(selectionOutline)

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
  canvas.value.addEventListener('pointerdown', startPan)
  canvas.value.addEventListener('pointermove', pan)
  canvas.value.addEventListener('pointerup', endPan)
  canvas.value.addEventListener('pointercancel', endPan)
  canvas.value.addEventListener('lostpointercapture', endPan)
  canvas.value.addEventListener('click', selectHex)
})

// Zabrání otevření menu po kliknutí pravým tlačítkem.
function preventContextMenu (event) {
  event.preventDefault()
}

// --- Úklid při odstranění komponenty ---
// Zastavíme animaci, odpojíme události a uvolníme GPU prostředky.
onUnmounted(() => {
  if (animationFrame) cancelAnimationFrame(animationFrame)
  resizeObserver?.disconnect()

  canvas.value?.removeEventListener('contextmenu', preventContextMenu)
  canvas.value?.removeEventListener('pointerdown', startPan)
  canvas.value?.removeEventListener('pointermove', pan)
  canvas.value?.removeEventListener('pointerup', endPan)
  canvas.value?.removeEventListener('pointercancel', endPan)
  canvas.value?.removeEventListener('lostpointercapture', endPan)
  canvas.value?.removeEventListener('click', selectHex)
  if (panningPointerId !== null) endPan({ pointerId: panningPointerId })

  for (const mesh of chunks.values()) {
    scene.remove(mesh)
    mesh.dispose()
  }

  for (const hex of objectHexes) {
    hex.mesh.geometry.dispose()
    hex.mesh.material.dispose()
  }
  objectHexes = []

  geometry?.dispose()
  material?.dispose()
  selectionOutline?.geometry.dispose()
  selectionOutline?.material.dispose()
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
