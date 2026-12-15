import * as THREE from 'three'

type SceneProps = {
  canvas: HTMLCanvasElement
  getGameData?: () => any
}

export default class Scene {
  canvas: HTMLCanvasElement
  scene!: THREE.Scene
  camera!: THREE.OrthographicCamera
  renderer!: THREE.WebGLRenderer
  animationFrame: number | null = null

  constructor({ canvas }: SceneProps) {
    this.canvas = canvas
    this.setup()
  }

  setup () {
    this.createScene()
    this.createCamera()
    this.createRenderer()
    this.onWindowResize()
    this.gameLoop()
  }

  createScene () {
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x0f0a0a)

    // A small reference grid makes the XY plane and camera orientation visible.
    const grid = new THREE.GridHelper(20, 20, 0x4a4555, 0x25202c)
    grid.rotation.x = Math.PI / 2
    grid.position.z = -0.2
    this.scene.add(grid)

    const light = new THREE.DirectionalLight(0xffffff, 2)
    light.position.set(0, 0, 20)
    this.scene.add(light)
  }

  createRenderer () {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false
    })
    this.renderer.setPixelRatio(window.devicePixelRatio)
  }

  createCamera () {
    const scale = 1
    const aspect = window.innerWidth / window.innerHeight
    this.camera = new THREE.OrthographicCamera(
      -scale * aspect,
      scale * aspect,
      scale,
      -scale,
      0.1,
      1000
    )
    this.camera.position.set(0, 0, 50)
    this.camera.lookAt(0, 0, 0)
    this.camera.updateProjectionMatrix()
  }

  onWindowResize () {
    if (!this.renderer || !this.camera) return

    const scale = 5
    const width = window.innerWidth
    const height = window.innerHeight
    const aspect = width / height

    this.camera.left = -scale * aspect
    this.camera.right = scale * aspect
    this.camera.top = scale
    this.camera.bottom = -scale
    this.camera.updateProjectionMatrix()

    this.renderer.setSize(width, height, false)
  }

  update () {
    this.renderer.render(this.scene, this.camera)
  }

  gameLoop () {
    this.update()
    this.animationFrame = requestAnimationFrame(() => this.gameLoop())
  }

  destroy () {
    if (this.animationFrame !== null) {
      cancelAnimationFrame(this.animationFrame)
      this.animationFrame = null
    }
    this.scene?.clear()
    this.renderer?.dispose()
  }

}