import { defineStore } from 'pinia'
import HexGrid from '../game/objects/hexGrid'
import { ref } from 'vue'
import { SHA3 } from 'sha3'
import { Chacha20 } from 'ts-chacha20'
import * as THREE from 'three'
import * as buffer from 'buffer'
import Selection from '../game/objects/selection'
import { Vector3 } from 'three'
import { usePlayerStore } from './player'
import Hex from '../game/objects/hex'
const hash = new SHA3(512)

export const useGameDataStore = defineStore({
  id: 'gameData',
  state: () => ({
    scene: {
      camera: {
        position: new THREE.Vector3(0, 0, 16),
        lookAt: new THREE.Vector3(0, 0, 0)
      },
      scale: 1.5
    },
    seed: null,
    seedHash: null,
    rng: null,
    tiles: null,
    gameState: 'startScreen',
    gameObjects: null, // THREE.Object3D array of all objects in the scene
    player: usePlayerStore(),
    selectedObject: null, // Hex object of the selected object
    neighbors: null,
    hexGrid: null, // HexGrid object
    enemies: [],
    towerTypes: {
      archer: { name: 'Archer', cost: 80, range: 2.8, damage: 8, fireRate: 850, color: '#96fbc7' },
      cannon: { name: 'Cannon', cost: 140, range: 2.2, damage: 24, fireRate: 1500, color: '#ffb3cb' },
      frost: { name: 'Frost', cost: 110, range: 2.5, damage: 4, fireRate: 1100, slow: 0.55, color: '#7fceff' }
    },
    selectedTowerType: 'archer',
    waveTimer: null,
    enemyId: 0,
    lastTick: 0
  }),
  actions: {
    startGame () {
      // Unlocks user input
      this.gameState = 'game'
      this.player.startGame()
      console.log('game started with seed:', this.seedHash)
    },

    // Prepares starting tiles
    generateTiles () {
      const initialViewDistance = 1 // initial view distance
      const gridCenter = new THREE.Vector3(0, 0, 0)
      this.hexGrid = new HexGrid(gridCenter)
      this.hexGrid.createMap(initialViewDistance)
      const grid = this.hexGrid.populatedHexes
      const objects = []
      for (const hex of grid) {
        this.generateHex(hex)
        objects.push(hex)
      }
      this.gameObjects = objects
    },

    // Generates a hex tile from rng
    generateHex (hex) {
      hex.dimensions = { width: 1, height: 0.35 }
      hex.slopeRatio = 0.75

      // TODO: support multiple random properties from seed
      const colors = [
        '#53437f',
        '#a89fcc',
        '#ffd9e8',
        '#ff9bb6',
        '#9968e2',
        '#be9bff',
        '#7fceff',
        '#6d81ff',
        '#2c6f99',
        '#00bcaa',
        '#c48f9e',
        '#8e586f',
        '#ff5470',
        '#ff9b71',
        '#ffd9ae'
      ]
      const rng = this.getRng()
      // console.log(rng)
      const color = colors[Math.floor(rng * colors.length)]
      // console.log('color', color)
      if (color) {
        hex.color = color
      }

      // sets the hex with updated values
      hex.updateHexObject()
      return hex
    },

    // The entropy is a string of random parameters generated from user's inputs
    setEntropy (entropy) {
      // should be somewhat cryptographically secure PRNG, but I did not bother to verify this implementation

      // hashes the input with SHA3
      hash.update(entropy.toString() || '')
      this.seedHash = hash.digest('hex')

      // seeds the rng with the hash
      this.seed = hash.digest() // gets the hash as binary
      const key = this.seed.slice(0, 32)
      const nonce = this.seed.slice(0, 12)

      // a counter-based PRNG works by hashing the same message and incrementing a counter
      this.rng = new Chacha20(key, nonce) // should handle the incrementing by itself

      hash.reset() // reset the block cypher

      // regenerate initial view area
      this.generateTiles()
    },

    getRng () {
      if (this.rng && this.seed) {
        const random = this.rng.encrypt(this.seed)
        const number = buffer.Buffer.from(random).readUInt32LE(0)
        // convert the number to a float between 0 and 1
        // note: 4294967295 is the max value of a 32-bit unsigned integer
        return number / 4294967295
      }
    },

    setSelectedObject (object) {
      if (this.selectedObject !== object) {
        this.modifyObject(this.selectedObject, false)
        if (object) {
          this.selectedObject = object
          this.modifyObject(object, true)
        } else {
          this.selectedObject = null
        }
      }
    },

    /* Modifying the object. */
    modifyObject (objectId, state) {
      const object = this.gameObjects.find(object => object.mesh.uuid === objectId)
      if (object) {
        object.toggleHover(state) // apply hover state
        // get the object's grid position
        const gridPosition = object.position

        // // sort the objects by distance from the selected object
        // const objectsByDistance = this.gameObjects.sort((a, b) => {
        //   const aDistance = Math.abs(a.position.x - gridPosition.x) + Math.abs(a.position.y - gridPosition.y)
        //   const bDistance = Math.abs(b.position.x - gridPosition.x) + Math.abs(b.position.y - gridPosition.y)
        //   return aDistance - bDistance
        // })
        // // get the 6 closest objects - ignore the selected object
        // const closestObjects = objectsByDistance.slice(1, 7)

        // limit selection to the ring of neighbors
        const range = this.hexGrid.ring({ x: gridPosition.x, y: gridPosition.y, z: gridPosition.z }, 1)
        // get the objects in range
        this.neighbors = this.gameObjects.filter(neighbor => {
          const pos = neighbor.position
          return !!range.some(hex => {
            return hex.x === pos.x && hex.y === pos.y // && hex.z === pos.z
          })
        })
        //
        // for (const neighbor of this.neighbors) {
        //   // find neighbor in the game objects
        //   if (neighbor.mesh) {
        //     const neighborObject = this.gameObjects.find(object => object.mesh.uuid === neighbor.mesh.uuid)
        //     if (neighborObject) {
        //       neighborObject.toggleHover(state)
        //     }
        //   }
        // }
      }
    },

    claimTile (tile) {
      // check if the player can claim the tile
      // player may only claim tiles surrounding their position

      if (!tile?.position) { return }

      // get the selection around the player
      const range = this.hexGrid.ring(this.player.currentTile, 1)
      const neighbors = this.gameObjects.filter(neighbor => {
        const pos = neighbor.position
        return !!range.some(hex => {
          return hex.x === pos.x && hex.y === pos.y // && hex.z === pos.z
        })
      }).filter(neighbor => neighbor.mesh)

      // check if the tile is in the selection
      const selectable = neighbors.find(neighbor => neighbor.position.x === tile.position.x && neighbor.position.y === tile.position.y)
      if (selectable) { // claim
        // move camera to the tile
        console.log(`Claiming tile ${tile.position.x}, ${tile.position.y}`)
        this.scene.camera.position = new THREE.Vector3(tile.position.x, tile.position.y, 16)
        this.scene.camera.lookAt = new THREE.Vector3(tile.position.x, tile.position.y, 0)
        this.updateCamera(this.scene)

        // update the player
        this.player.currentTile = tile.position
        this.player.ownedTiles.push(tile)

        // update the tile
        tile.dimensions.height = 1
        tile.color = '#ff0000'
        tile.updateHexObject()

        // if the tile has less than 6 neighbors, generate more

        const newrange = this.hexGrid.ring(tile.position, 1)

        // find game objects in range
        const newneighbors = this.gameObjects.filter(neighbor => {
          const pos = neighbor.position
          return !!newrange.some(hex => {
            return hex.x === pos.x && hex.y === pos.y // && hex.z === pos.z
          })
        }).filter(neighbor => neighbor.mesh)

        console.log(tile.position, newneighbors.length)
        if (newneighbors.length < newrange.length) {
          console.log(`generating ${newrange.length - newneighbors.length} new tiles`)
          // get the positions for the new tiles
          // by checking the neighbors of the current tile for missing tiles
          const missingTiles = newrange.filter(r => {
            return !newneighbors.some(n => n.position.x === r.x && n.position.y === r.y)
          })
          for (const point of missingTiles) {
            console.log('generating tile at', point)
            this.gameObjects.push(this.generateHex(new Hex(point)))
          }
        }
      }
    },

    selectTowerType (type) {
      if (this.towerTypes[type]) this.selectedTowerType = type
    },

    placeTower (tile) {
      if (!tile?.position || tile.position.x === 0 && tile.position.y === 0) return false
      if (this.player.towers.some(tower => tower.x === tile.position.x && tower.y === tile.position.y)) return false
      const type = this.towerTypes[this.selectedTowerType]
      if (!this.player.spendGold(type.cost)) return false
      this.player.towers.push({ id: Date.now(), type: this.selectedTowerType, x: tile.position.x, y: tile.position.y, level: 1, cooldown: 0, kills: 0 })
      return true
    },

    startWave () {
      if (this.player.waveActive) return
      this.player.wave += 1
      this.player.waveActive = true
      const count = 5 + this.player.wave * 2
      for (let index = 0; index < count; index++) {
        this.enemies.push({ id: ++this.enemyId, hp: 35 + this.player.wave * 12, maxHp: 35 + this.player.wave * 12, x: -4 - index * 0.7, y: 0, progress: index * 0.7, speed: 0.35 + this.player.wave * 0.015, slow: 1 })
      }
    },

    tickCombat (delta = 100) {
      if (!this.player.waveActive) return
      for (const enemy of this.enemies) {
        enemy.slow = Math.min(1, enemy.slow + delta / 1800)
        enemy.progress += enemy.speed * enemy.slow * delta / 1000
        enemy.x = -4 + enemy.progress
        if (enemy.progress > 9) { enemy.hp = 0; this.player.loseLife() }
      }
      for (const tower of this.player.towers) {
        tower.cooldown = Math.max(0, tower.cooldown - delta)
        if (tower.cooldown > 0) continue
        const type = this.towerTypes[tower.type]
        const target = this.enemies.find(enemy => enemy.hp > 0 && Math.hypot(enemy.x - tower.x, enemy.y - tower.y) <= type.range)
        if (target) { target.hp -= type.damage; if (type.slow) target.slow = type.slow; tower.cooldown = type.fireRate }
      }
      const defeated = this.enemies.filter(enemy => enemy.hp <= 0 && enemy.progress <= 9)
      if (defeated.length) { this.player.addGold(defeated.length * 12); this.player.addScore(defeated.length * 10); this.player.towers.forEach(tower => { if (this.enemies.some(enemy => enemy.id === tower.targetId)) tower.kills++ }) }
      this.enemies = this.enemies.filter(enemy => enemy.hp > 0 && enemy.progress <= 9)
      if (!this.enemies.length) this.player.waveActive = false
      if (this.player.lives <= 0) this.gameState = 'endScreen'
    },

    updateCamera (scene) {
      this.scene = scene
    }
  },
  getters: {
    getHash () {
      console.log(this.seed)
      return this.seedHash
    },
    getObjects () {
      return this.gameObjects
    },
    getSelectedObject () {
      const object = this.gameObjects.find(object => object.mesh.uuid === this.selectedObject)
      if (object) {
        return object
      }
    },
    getMovementOptions () {
    // find the object's coordinates
      if (this.selectedObject) {
        const object = this.gameObjects.find(object => object.mesh.uuid === this.selectedObject)
        const objectCoordinates = object.position
        const movementOptions = []
        const grid = new HexGrid(new THREE.Vector3(0, 0, 0))
        const hexMap = grid.populatedHexes
        for (const hex of hexMap) {
          if (hex.coordinates.distanceTo(objectCoordinates) <= 1) {
            movementOptions.push(hex)
          }
        }
        return movementOptions
      }
    }
  }
})
