import * as THREE from 'three'
import { toRaw } from '@vue/reactivity'

export default class Scene {
  // initiates with the canvas element and the renderers the scene
  constructor (canvas, getGameData = () => null) {
    this.canvas = canvas
    this.gameData = getGameData()
    this.raycaster = new THREE.Raycaster()
    this.scale = 9
    this.pointer = { x: -9999, y: -9999 } // set to -9999 to prevent registering pointer before mousemove
    this.subsription = null
    this.routeObject = null
    this.renderedPath = null
    this.renderedPathLength = 0
    this.clock = new THREE.Clock()
    this.setup()
  }

  // setup the scene
  setup () {
    // make things draw
    console.log('draw scene')
    this.createScene()
    this.createCamera()
    this.createAnimationMixer()
    this.updateCamera() // iherits the initial settings from the game data
    this.updateCamera() // iherits the initial settings from the game data
    this.createRenderer()
    this.subscribeToData()
    this.gameLoop()
  }

  subscribeToData () { // this is where I wish I had typescript
    // Subsribe to scene updates
    this.subsription = this.gameData.$onAction(
      ({
        name, // name of the action
        store, // store instance, same as `someStore`
        args, // array of parameters passed to the action
        after, // hook after the action returns or resolves
        onError // hook if the action throws or rejects
      }) => {
        after((result) => {
          switch (name) {
            case 'updateScene':
              this.updateScene(result)
              break
            case 'updateCamera':
              this.updateCamera(result)
              break
            case 'updateRenderer':
              this.updateRenderer(result)
              break
            case 'updatePointer':
              this.updatePointer(result)
              break
            case 'updateHighlight':
              this.updateHighlight(result)
              break
            case 'updateScale':
              this.updateScale(result)
              break
            case 'updateGameData':
              this.updateGameData(result)
              break
            // default:
            //   console.log('no action found')
          }
        })
      }
    )
  }

  renderGameObjects (gameObjects) {
    // render the game objects
    if (!!gameObjects && gameObjects.length > 0) {
      const scene = this.scene
      const sceneObjects = scene.children.filter(child => child.name === 'hex')

      // compile objects to render
      const objectsToRender = []
      for (const gameObject of gameObjects) {
        const mesh = toRaw(gameObject.mesh)
        if (mesh.name === 'hex') {
          objectsToRender.push(mesh)
        }
      }

      // remove obsolete objects from the scene
      for (const sceneObject of sceneObjects) {
        const exists = objectsToRender.find(object => object.uuid === sceneObject.uuid)
        if (!exists) {
          scene.remove(sceneObject)
        } else { // update the object
          objectsToRender.splice(objectsToRender.indexOf(sceneObject), 1)
        }
      }

      // add new objects to the scene
      for (const object of objectsToRender) {
        scene.add(object)
      }
      this.scene = scene
    }
  }

  onPointerMove (event) {
    const rect = this.canvas.getBoundingClientRect()
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
  }

  onPointerClick (event) {
    if (this.gameData.gameState !== 'game') {
      return false
    }

    this.onPointerMove(event)
    this.renderGameObjects(this.gameData.getObjects)
    this.camera.updateMatrixWorld()
    this.scene.updateMatrixWorld(true)
    this.raycaster.setFromCamera(this.pointer, this.camera)

    const hexTiles = this.scene.children.filter(child => child.name === 'hex')
    const intersection = this.raycaster.intersectObjects(hexTiles)[0]
    if (!intersection) {
      return false
    }

    const tile = this.gameData.gameObjects.find(object => toRaw(object.mesh).uuid === intersection.object.uuid)
    return this.gameData.moveTo(tile)
  }

  onWindowResize () {
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.updateCamera()
  }

  update () {
    // console.log('update')
    this.renderGameObjects(this.gameData.getObjects)
    this.renderRoute()
    this.animationMixer.update(this.clock.getDelta())
    // find intersections
    let range = Math.PI * 3.33
    if (this.gameData.gameState === 'game') {
      this.raycaster.setFromCamera(this.pointer, this.camera)

      const hexTiles = this.scene.children.filter(child => child.name === 'hex')
      const intersects = this.gameData.scene.scale < 10 ? this.raycaster.intersectObjects(hexTiles) : []

      if (intersects.length > 0) {
        // console.log(intersects)
        this.gameData.setSelectedObject(intersects[0].object.uuid)
      } else if (this.gameData.selectedObject) {
        this.gameData.setSelectedObject(null)
      }
      range = Math.PI
    }


    /* A hack to make the camera move around the scene. */
    // get mouse position offset from center
    // const x = this.pointer.x <= -9000 ? 1 : this.pointer.x
    // const y = this.pointer.y <= -9000 ? 1 : this.pointer.y

    // const cameraData = this.gameData.scene.camera
    // this.camera.position.copy(cameraData.position)
    // const delta = this.clock.getElapsedTime()
    // this.camera.position.x = cameraData.position.x + Math.cos(delta) * range * x
    // this.camera.position.y = cameraData.position.y + Math.sin(delta) * range * y
    // this.camera.lookAt(cameraData.lookAt)

    // if ((this.lastSelectedObject && this.gameData.selectedObject !== this.lastSelectedObject) || !this.gameData.selectedObject) {
    // // remove highlight
    //   const highlight = this.scene.getObjectByProperty('name', 'highlight')
    //   if (highlight) {
    //     this.scene.remove(highlight)
    //   }
    // }
    // if (this.gameData.selectedObject) {
    //   const selectedObject = this.scene.getObjectByProperty('uuid', this.gameData.selectedObject)
    //   if (selectedObject && selectedObject.uuid !== this.lastSelectedObject) {
    //     const highlight = new THREE.PointsMaterial({
    //     // color: 0xff00ff,
    //       color: 0x000000,
    //       alphaMap: this.highlightSprite,
    //       alphaTest: 0.5,
    //       transparent: true,
    //       // size: 6.66
    //       size: 16
    //     })
    //     // highlight.color.setHSL(1.0, 0.3, 0.7)
    //
    //     const sphere = new THREE.Points(selectedObject.geometry, highlight)
    //     sphere.position.copy(selectedObject.position)
    //     sphere.name = 'highlight'
    //     this.scene.add(sphere)
    //   }
    //   this.lastSelectedObject = this.gameData.selectedObject
    // }
  }

  destroy () {
    if (this.animationFrame) { // cancel the animation
      cancelAnimationFrame(this.animationFrame)
    }
    if (this.subsription) { // unsubscribe from the store
      this.subsription()
      this.subsription = null
    }
    if (this.renderer) {
      this.renderer.dispose()
      this.renderer = null
    }
    if (this.routeObject) {
      this.scene.remove(this.routeObject)
      this.routeObject.geometry.dispose()
      this.routeObject.material.dispose()
      this.routeObject = null
    }
  }

  renderRoute () {
    const path = this.gameData.player.path
    if (path === this.renderedPath && path.length === this.renderedPathLength) {
      return
    }

    if (this.routeObject) {
      this.scene.remove(this.routeObject)
      this.routeObject.geometry.dispose()
      this.routeObject.material.dispose()
      this.routeObject = null
    }

    this.renderedPath = path
    this.renderedPathLength = path.length
    if (path.length < 2) {
      return
    }

    const points = []
    for (let index = 1; index < path.length; index++) {
      const previous = path[index - 1]
      const current = path[index]
      points.push(previous.x, previous.y, 1.1, current.x, current.y, 1.1)
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    const material = new THREE.LineBasicMaterial({
      color: 0xffe66d,
      depthTest: false,
      transparent: true,
      opacity: 0.95
    })
    this.routeObject = new THREE.LineSegments(geometry, material)
    this.routeObject.name = 'route'
    this.routeObject.renderOrder = 1000
    this.routeObject.frustumCulled = false
    this.scene.add(this.routeObject)
  }

  gameLoop () {
    // update the game
    this.update()
    // render the scene
    this.renderer.render(this.scene, this.camera)
    // request the next frame
    this.animationFrame = requestAnimationFrame(() => {
      this.gameLoop()
    })
  }

  // limit rendering to visible area
  mapChunks () {
    // get the camera position
    // const cameraPos = this.camera.position.clone()
    // // get the camera direction
    // const cameraDir = this.camera.getWorldDirection()
    // get the camera frustum
    const frustum = new THREE.Frustum()
    frustum.setFromMatrix(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse))
    // get the camera frustum planes
    const frustumPlanes = frustum.planes
    console.log(frustumPlanes)
    // TODO: get the camera frustum points and check if they are intersecting with the hexagon grid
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

  createCamera () {
    // const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 10, 1000)
    // camera.position.set(10, 5, 5)

    const scale = this.scale
    const browserWidth = window.innerWidth
    const browserHeight = window.innerHeight
    const aspect = browserWidth / browserHeight

    const camera = new THREE.OrthographicCamera(
      -scale * aspect,
      scale * aspect,
      scale,
      -scale,
      1,
      1000
    )
    camera.position.set(0, 0, 10)
    camera.lookAt(new THREE.Vector3(0, 0, 0))
    camera.updateProjectionMatrix()
    this.camera = camera
  }

  updateCamera () {
    const scale = this.gameData.scene.scale
    // console.log(this.gameData.scene.camera.position)
    const browserWidth = window.innerWidth
    const browserHeight = window.innerHeight
    const aspect = browserWidth / browserHeight
    this.camera.left = -scale * aspect
    this.camera.right = scale * aspect
    this.camera.top = scale
    this.camera.bottom = -scale

    const cameraData = this.gameData.scene.camera
    this.camera.position.copy(cameraData.position)
    this.camera.lookAt(cameraData.lookAt)

    this.camera.updateProjectionMatrix()
  }

  createRenderer () {
    const renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true
    })
    this.updateRenderer(renderer) // set the size of the renderer
  }

  updateRenderer (renderer) {
    renderer.setPixelRatio(window.devicePixelRatio)
    renderer.setSize(window.innerWidth, window.innerHeight)
    this.renderer = renderer
  }

  // handle animations
  createAnimationMixer () {
    this.animationMixer = new THREE.AnimationMixer(this.scene)
    this.animationMixer.addEventListener('loop', (e) => {
      // console.log(e)
    })
  }
}
