<script setup>
// Vue zajišťuje životní cyklus komponenty a odkaz na canvas.
// Three.js vykresluje 3D hexagonální mapu.
import { ref, computed, reactive, onMounted, onUnmounted } from 'vue'
import * as THREE from 'three'
import HexGrid from '../game/objects/hexGrid.js'

const canvas = ref(null)
const currentTile = ref({ q: 0, r: 0 })
const showRoute = ref(true)
const showRouteArrows = ref(true)
const monsterAwake = ref(false)
const playerHealth = ref(100)
const usedEdges = reactive(new Set())

const DIRECTIONS = [
  [1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]
]

const movementOptions = computed(() => {
  const { q, r } = currentTile.value

  return DIRECTIONS.map(([dq, dr]) => {
    const position = { q: q + dq, r: r + dr }
    return {
      ...position,
      key: positionKey(position),
      available: !usedEdges.has(edgeKey(currentTile.value, position))
    }
  })
})

const isStuck = computed(() => movementOptions.value.every(option => !option.available))

// --- Rozměry mapy ---
const HEX_RADIUS = 1
const CHUNK_SIZE = 8 // Počet hexů na jednu stranu bloku
const CHUNK_CELLS = CHUNK_SIZE * CHUNK_SIZE
const COL_STEP = HEX_RADIUS * 1.5
const ROW_STEP = HEX_RADIUS * Math.sqrt(3)
const ROUTE_STEP_LENGTH = Math.hypot(COL_STEP, ROW_STEP / 2)
const MONSTER_SPEED = 1.6
const MONSTER_CONTACT_RADIUS = 0.42
const PLAYER_DAMAGE = 10

// --- Three.js objekty ---
let renderer, scene, camera
let geometry, material, raycaster, ground
let animationFrame, resizeObserver
let selectionOutline, visitOutlineMaterial, trailMaterial, routeLine, routeArrowMaterial
let monsterGroup, monsterPosition = { x: 0, z: 0 }
let monsterDistance = 0
let monsterAnimationTime = 0
let monsterInContact = false
let objectHexes = []
let hexGrid, objectGroup
let lastFrameTime = null
const visitedOutlines = new Map()
const routeArrows = []
const coloredHexes = new Map()
const route = [{ q: 0, r: 0 }]
const routeDashOffset = { value: 0 }
const TILE_COLORS = ['#6d81ff', '#be9bff', '#00bcaa', '#ff5470', '#ffd9ae', '#7fceff', '#9968e2']

// --- Ovládání kamery ---
const view = { x: 0, z: 0, dist: 46 }   // Aktuální poloha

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

function positionKey ({ q, r }) {
  return `${q},${r}`
}

function edgeKey (from, to) {
  return [positionKey(from), positionKey(to)].sort().join('|')
}

function colorTile (position) {
  const key = positionKey(position)
  if (coloredHexes.has(key)) return

  const hex = hexGrid.addHex(hexGrid.toPosition(position.q, position.r + position.q))
  hex.mesh.geometry.dispose()
  hex.mesh.material.dispose()
  hex.dimensions = { width: 1, height: 0.35 }
  hex.slopeRatio = 1
  hex.setColor(new THREE.Color(TILE_COLORS[objectHexes.length % TILE_COLORS.length]))
  hex.updateHexObject()
  objectGroup.add(hex.mesh)
  objectHexes.push(hex)
  coloredHexes.set(key, hex)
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
  mesh.userData.chunkCoordinates = { cq, cr }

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

function addVisitedOutline (position) {
  const key = positionKey(position)
  if (visitedOutlines.has(key)) return

  const world = axialToWorld(position.q, position.r)
  const outline = new THREE.LineLoop(selectionOutline.geometry, visitOutlineMaterial)
  outline.position.set(world.x, 1.48, world.z)
  outline.renderOrder = 10
  scene.add(outline)
  visitedOutlines.set(key, outline)
}

function updateRouteLine () {
  if (routeLine) {
    scene.remove(routeLine)
    routeLine.geometry.dispose()
    routeLine = null
  }
  if (route.length < 2) return

  const points = route.map(position => {
    const world = axialToWorld(position.q, position.r)
    return new THREE.Vector3(world.x, 1.44, world.z)
  })
  routeLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), trailMaterial)
  routeLine.computeLineDistances()
  routeLine.renderOrder = 9
  routeLine.visible = showRoute.value
  scene.add(routeLine)
}

function setRouteVisibility () {
  if (routeLine) routeLine.visible = showRoute.value
}

function addRouteArrow (from, to) {
  const source = axialToWorld(from.q, from.r)
  const destination = axialToWorld(to.q, to.r)
  const direction = new THREE.Vector2(destination.x - source.x, destination.z - source.z).normalize()
  const perpendicular = new THREE.Vector2(-direction.y, direction.x)
  const midpoint = new THREE.Vector2((source.x + destination.x) / 2, (source.z + destination.z) / 2)
  const tip = midpoint.clone().addScaledVector(direction, 0.22)
  const shaftStart = midpoint.clone().addScaledVector(direction, -0.18)
  const headBase = tip.clone().addScaledVector(direction, -0.12)
  const headOffset = perpendicular.multiplyScalar(0.1)
  const points = [
    new THREE.Vector3(shaftStart.x, 1.52, shaftStart.y),
    new THREE.Vector3(tip.x, 1.52, tip.y),
    new THREE.Vector3(tip.x, 1.52, tip.y),
    new THREE.Vector3(headBase.x + headOffset.x, 1.52, headBase.y + headOffset.y),
    new THREE.Vector3(tip.x, 1.52, tip.y),
    new THREE.Vector3(headBase.x - headOffset.x, 1.52, headBase.y - headOffset.y)
  ]
  const arrow = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), routeArrowMaterial)
  arrow.renderOrder = 10.5
  arrow.visible = showRouteArrows.value
  scene.add(arrow)
  routeArrows.push(arrow)
}

function setRouteArrowVisibility () {
  for (const arrow of routeArrows) arrow.visible = showRouteArrows.value
}

function createMonster () {
  if (monsterGroup) return

  monsterGroup = new THREE.Group()
  const bodyGeometry = new THREE.SphereGeometry(0.36, 12, 8)
  const headGeometry = new THREE.SphereGeometry(0.22, 12, 8)
  const eyeGeometry = new THREE.SphereGeometry(0.055, 8, 6)
  const hornGeometry = new THREE.ConeGeometry(0.09, 0.2, 6)
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: '#762e9b', roughness: 0.65 })
  const headMaterial = new THREE.MeshStandardMaterial({ color: '#ad45a6', roughness: 0.55 })
  const eyeMaterial = new THREE.MeshStandardMaterial({ color: '#ff3c55', emissive: '#a90022', emissiveIntensity: 1.5 })

  const body = new THREE.Mesh(bodyGeometry, bodyMaterial)
  body.position.y = 0.36
  body.scale.set(1, 0.9, 0.9)
  monsterGroup.add(body)

  const head = new THREE.Mesh(headGeometry, headMaterial)
  head.position.set(0, 0.62, 0.12)
  monsterGroup.add(head)

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeometry, eyeMaterial)
    eye.position.set(side * 0.09, 0.66, 0.3)
    monsterGroup.add(eye)

    const horn = new THREE.Mesh(hornGeometry, headMaterial)
    horn.position.set(side * 0.14, 0.86, 0.08)
    horn.rotation.z = side * -0.3
    monsterGroup.add(horn)
  }

  monsterGroup.traverse(object => {
    if (object.isMesh) object.renderOrder = 12
  })
  const start = axialToWorld(route[0].q, route[0].r)
  monsterPosition = { x: start.x, z: start.z }
  monsterGroup.position.set(start.x, 1.44, start.z)
  monsterGroup.visible = true
  scene.add(monsterGroup)
  monsterAwake.value = true
}

function distanceToSegment (point, start, end) {
  const dx = end.x - start.x
  const dz = end.z - start.z
  const lengthSquared = dx * dx + dz * dz
  const projection = lengthSquared === 0
    ? 0
    : THREE.MathUtils.clamp(((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared, 0, 1)
  return Math.hypot(point.x - start.x - dx * projection, point.z - start.z - dz * projection)
}

function updateMonsterContact (from, to, playerPosition) {
  if (!monsterGroup) return

  const playerWorld = axialToWorld(playerPosition.q, playerPosition.r)
  const distance = distanceToSegment(playerWorld, from, to)
  const isTouching = distance <= MONSTER_CONTACT_RADIUS
  if (isTouching && !monsterInContact) {
    playerHealth.value = Math.max(0, playerHealth.value - PLAYER_DAMAGE)
  }

  const endDistance = Math.hypot(playerWorld.x - to.x, playerWorld.z - to.z)
  monsterInContact = endDistance <= MONSTER_CONTACT_RADIUS
}

function monsterPositionAt (distance) {
  const segment = Math.min(Math.floor(distance / ROUTE_STEP_LENGTH), route.length - 2)
  const progress = THREE.MathUtils.clamp((distance - segment * ROUTE_STEP_LENGTH) / ROUTE_STEP_LENGTH, 0, 1)
  const from = axialToWorld(route[segment].q, route[segment].r)
  const to = axialToWorld(route[segment + 1].q, route[segment + 1].r)
  return {
    x: THREE.MathUtils.lerp(from.x, to.x, progress),
    z: THREE.MathUtils.lerp(from.z, to.z, progress),
    direction: Math.atan2(to.x - from.x, to.z - from.z)
  }
}

function updateMonster (deltaTime) {
  if (!monsterGroup) return

  const previous = monsterPosition
  const maxDistance = (route.length - 1) * ROUTE_STEP_LENGTH
  const nextDistance = Math.min(monsterDistance + MONSTER_SPEED * deltaTime, maxDistance)
  const next = monsterPositionAt(nextDistance)
  monsterDistance = nextDistance
  monsterPosition = { x: next.x, z: next.z }
  monsterAnimationTime += deltaTime
  const moving = nextDistance > 0 && nextDistance < maxDistance

  monsterGroup.position.set(next.x, 1.44 + (moving ? Math.sin(monsterAnimationTime * 9) * 0.025 : 0), next.z)
  const turn = Math.atan2(
      Math.sin(next.direction - monsterGroup.rotation.y),
      Math.cos(next.direction - monsterGroup.rotation.y)
  )
  monsterGroup.rotation.y += turn * (1 - Math.exp(-8 * deltaTime))
  updateMonsterContact(previous, monsterPosition, currentTile.value)
}

function moveToPosition (position) {
  const from = currentTile.value
  const isNeighbor = DIRECTIONS.some(([dq, dr]) => from.q + dq === position.q && from.r + dr === position.r)
  if (!isNeighbor) return false

  const edge = edgeKey(from, position)
  if (usedEdges.has(edge)) return false

  if (monsterGroup) updateMonsterContact(monsterPosition, monsterPosition, from)
  usedEdges.add(edge)
  currentTile.value = { q: position.q, r: position.r }
  route.push(currentTile.value)
  if (route.length - 1 >= 2) createMonster()
  addRouteArrow(from, currentTile.value)
  colorTile(currentTile.value)
  addVisitedOutline(currentTile.value)
  updateRouteLine()

  const world = axialToWorld(position.q, position.r)
  view.x = world.x
  view.z = world.z
  selectionOutline.position.set(world.x, 1.54, world.z)
  selectionOutline.visible = true
  if (monsterGroup) updateMonsterContact(monsterPosition, monsterPosition, currentTile.value)
  applyCamera()
  return true
}

function selectHex (event) {
  if (event.button !== 0) return

  setRayFromPointer(event)
  scene.updateMatrixWorld(true)
  const selectableObjects = [...chunks.values(), ...objectHexes.map(hex => hex.mesh)]
  const hit = raycaster.intersectObjects(selectableObjects)[0]
  if (!hit) return

  let position
  if (hit.object.userData.chunkCoordinates) {
    const { cq, cr } = hit.object.userData.chunkCoordinates
    const dq = Math.floor(hit.instanceId / CHUNK_SIZE)
    const dr = hit.instanceId % CHUNK_SIZE
    position = { q: cq * CHUNK_SIZE + dq, r: cr * CHUNK_SIZE + dr }
  } else {
    const world = hit.object.getWorldPosition(new THREE.Vector3())
    const axial = worldToAxial(world.x, world.z)
    position = { q: Math.round(axial.q), r: Math.round(axial.r) }
  }

  moveToPosition(position)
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
function tick (time = performance.now()) {
  animationFrame = requestAnimationFrame(tick)

  const deltaTime = lastFrameTime === null ? 0 : Math.min((time - lastFrameTime) / 1000, 0.1)
  lastFrameTime = time
  if (routeLine) {
    const dashPeriod = trailMaterial.dashSize + trailMaterial.gapSize
    routeDashOffset.value = (routeDashOffset.value + deltaTime * 0.5) % dashPeriod
  }
  updateMonster(deltaTime)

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
  scene.background = new THREE.Color(0x0f0a0a)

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

  hexGrid = new HexGrid(new THREE.Vector3(0, 0, 0))
  hexGrid.createMap(1)

  objectGroup = new THREE.Group()
  objectGroup.rotation.x = -Math.PI / 2
  objectGroup.position.y = 1.00

  hexGrid.populatedHexes.forEach((hex, index) => {
    hex.mesh.geometry.dispose()
    hex.mesh.material.dispose()
    hex.dimensions = { width: 1, height: 0.35 }
    hex.slopeRatio = 0.97
    hex.setColor(new THREE.Color(TILE_COLORS[index % TILE_COLORS.length]))
    hex.updateHexObject()
    objectGroup.add(hex.mesh)
    objectHexes.push(hex)
    const axial = hexGrid.toAxial(hex.position)
    coloredHexes.set(positionKey({ q: axial.q, r: axial.r - axial.q }), hex)
  })
  scene.add(objectGroup)

  // Základní tvar hexu. Šest stran znamená válec se šesti segmenty.
  geometry = new THREE.CylinderGeometry(HEX_RADIUS * 0.97, HEX_RADIUS, 1, 6)
  geometry.rotateY(Math.PI / 6)
  geometry.translate(0, 0.5, 0)

  material = new THREE.MeshStandardMaterial({ color: '#0f0c0f', flatShading: true })

  const outlinePoints = Array.from({ length: 6 }, (_, index) => {
    const angle = index * Math.PI / 3
    return new THREE.Vector3(Math.cos(angle) * HEX_RADIUS * 0.97, 0, Math.sin(angle) * HEX_RADIUS * 0.94)
  })
  visitOutlineMaterial = new THREE.LineBasicMaterial({ color: '#43f5d0', depthTest: false })
  routeArrowMaterial = new THREE.LineBasicMaterial({ color: '#fff29a', depthTest: false })
  trailMaterial = new THREE.LineDashedMaterial({
    color: '#fff29a',
    depthTest: false,
    dashSize: 0.12,
    gapSize: 0.16
  })
  trailMaterial.onBeforeCompile = shader => {
    shader.uniforms.routeDashOffset = routeDashOffset
    shader.fragmentShader = shader.fragmentShader
        .replace('uniform float totalSize;', 'uniform float totalSize;\nuniform float routeDashOffset;')
        .replace('mod( vLineDistance, totalSize )', 'mod( vLineDistance - routeDashOffset, totalSize )')
  }
  trailMaterial.customProgramCacheKey = () => 'animated-route-dashes'
  selectionOutline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(outlinePoints),
      new THREE.LineBasicMaterial({ color: '#ffff00', depthTest: false })
  )
  selectionOutline.position.y = 1.54
  selectionOutline.renderOrder = 11
  selectionOutline.visible = true
  scene.add(selectionOutline)
  addVisitedOutline(currentTile.value)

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

  // Připojíme výběr polí kliknutím.
  canvas.value.addEventListener('click', selectHex)
})

// --- Úklid při odstranění komponenty ---
// Zastavíme animaci, odpojíme události a uvolníme GPU prostředky.
onUnmounted(() => {
  if (animationFrame) cancelAnimationFrame(animationFrame)
  resizeObserver?.disconnect()

  canvas.value?.removeEventListener('click', selectHex)

  for (const mesh of chunks.values()) {
    scene.remove(mesh)
    mesh.dispose()
  }

  for (const hex of objectHexes) {
    hex.mesh.geometry.dispose()
    hex.mesh.material.dispose()
  }
  objectHexes = []
  coloredHexes.clear()
  hexGrid = null
  objectGroup = null

  geometry?.dispose()
  material?.dispose()
  selectionOutline?.geometry.dispose()
  selectionOutline?.material.dispose()
  visitOutlineMaterial?.dispose()
  trailMaterial?.dispose()
  for (const arrow of routeArrows) {
    scene.remove(arrow)
    arrow.geometry.dispose()
  }
  routeArrows.length = 0
  routeArrowMaterial?.dispose()
  routeLine?.geometry.dispose()
  if (monsterGroup) {
    const geometries = new Set()
    const materials = new Set()
    monsterGroup.traverse(object => {
      if (!object.isMesh) return
      geometries.add(object.geometry)
      for (const monsterMaterial of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(monsterMaterial)
      }
    })
    scene.remove(monsterGroup)
    for (const monsterGeometry of geometries) monsterGeometry.dispose()
    for (const monsterMaterial of materials) monsterMaterial.dispose()
  }
  visitedOutlines.clear()
  renderer?.dispose()
})
</script>

<template lang="pug">
.mapView
  canvas.infiniteHexMap(ref="canvas")
  .movementPanel
    .currentTile
      | Stojíš na: q {{ currentTile.q }}, r {{ currentTile.r }}
    .monsterStatus
      .playerHealth Zdraví hráče: {{ playerHealth }}
      .monsterMessage
        span(v-if="monsterAwake") Příšera je na cestě.
        span(v-else) Příšera se probudí po dvou krocích.
    .movementOptions
      button.neighbor(
        v-for="option of movementOptions"
        :key="option.key"
        :disabled="!option.available"
        @click.stop="moveToPosition(option)"
      )
        span q {{ option.q }}, r {{ option.r }}
        small(v-if="!option.available") použito
    .displayOptions(@click.stop)
      label.displayToggle
        input(type="checkbox" v-model="showRoute" @change="setRouteVisibility")
        | Trasa
      label.displayToggle
        input(type="checkbox" v-model="showRouteArrows" @change="setRouteArrowVisibility")
        | Směrové šipky
    p(v-if="isStuck")
      | Všechny strany z tohoto pole už byly použity. Nelze pokračovat.
</template>

<style scoped lang="stylus">
.mapView
  position relative
  width 100%
  height 100vh
  overflow hidden
  background #000

// Canvas vyplní celý rodičovský element.
.infiniteHexMap
  position absolute
  inset 0
  width 100%
  height 100%
  display block
  cursor pointer
  touch-action none

.movementPanel
  position absolute
  top 16px
  left 16px
  z-index 1
  width 220px
  padding 12px
  color #fff
  background rgba(23, 18, 35, .9)
  border 1px solid rgba(255, 255, 255, .2)
  border-radius 8px
  font-family sans-serif
  font-size 13px

.currentTile
  margin-bottom 10px
  font-weight bold

.monsterStatus
  display grid
  gap 4px
  margin-bottom 10px

.playerHealth
  font-weight bold

.movementOptions
  display grid
  grid-template-columns repeat(2, 1fr)
  gap 6px

.displayOptions
  display grid
  gap 6px
  margin-top 10px

.displayToggle
  display flex
  align-items center
  gap 6px
  cursor pointer

  input
    margin 0

.neighbor
  display flex
  align-items center
  justify-content space-between
  min-height 34px
  padding 5px 8px
  color #fff
  background #594374
  border 0
  border-radius 4px
  cursor pointer

  &:disabled
    color rgba(255, 255, 255, .6)
    background #38313f
    cursor not-allowed

  small
    font-size 10px

.movementPanel p
  margin 10px 0 0
  color #ffd9ae
</style>
