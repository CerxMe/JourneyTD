import * as THREE from 'three'

type SceneProps = {
  canvas: HTMLCanvasElement
  getGameData: () => any
}

export default class Scene {
  canvas: HTMLCanvasElement
  scene!: THREE.Scene
  camera!: THREE.PerspectiveCamera
  renderer!: THREE.WebGLRenderer

  constructor({ canvas, getGameData }: SceneProps) {
    this.canvas = canvas
    this.setup()
  }

  setup () {
    // make things draw
    console.log('draw scene')
    this.createScene()
    this.createCamera()
    this.createRenderer()

  }

  createScene () {
    const scene = new THREE.Scene()

    scene.background = new THREE.Color(0x000000)

    // const grid = new THREE.GridHelper(2048, 1024)
    // grid.rotation.x = Math.PI / 2
    // scene.add(grid)

    const light = new THREE.DirectionalLight(0xffffff)
    light.position.set(0, 0, 10)
    scene.add(light)

    this.scene = scene
  }

  createRenderer () {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true
    })
    this.update()
  }

  createCamera () {
    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000)
    camera.position.z = 5
    this.camera = camera

  }

  // update the scene
  update () {
    // console.log('update')
    this.renderer.render(this.scene, this.camera)
  }

  onWindowResize () {
    this.renderer.setSize(window.innerWidth, window.innerHeight)
  }

  destroy () {
    this.renderer.dispose()
  }

}