import { defineStore } from 'pinia'
import HexGrid from '../game/objects/hexGrid'
import { SHA3 } from 'sha3'
import { Chacha20 } from 'ts-chacha20'
import * as THREE from 'three'
import { usePlayerStore } from './player'
import Hex from '../game/objects/hex'
const hash = new SHA3(512)

export const useGameDataStore = defineStore('gameData',
  {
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
    gameObjects: [], // THREE.Object3D array of all objects in the scene
    player: usePlayerStore(),
    selectedObject: null, // Hex object of the selected object
    neighbors: null,
    hexGrid: null // HexGrid object
  }),
  actions: {
    startGame () {
      if (!this.seedHash) {
        this.setEntropy('journey-' + Date.now())
      }
      if (!this.gameObjects.length) {
        this.generateTiles(6)
      }

      this.setSelectedObject(null)
      this.neighbors = null
      for (const tile of this.gameObjects) {
        tile.claimed = false
        tile.dimensions.height = 0.35
        tile.color = tile.baseColor ?? tile.color
        tile.updateHexObject()
      }

      const startTile = this.getTileAtPosition(this.hexGrid.center)
      this.player.startGame(startTile.position)
      this.ensureNeighborTiles(startTile.position)
      this.markTileOccupied(startTile)
      this.centerCameraOn(startTile.position)
      this.gameState = 'game'
      console.log('game started with seed:', this.seedHash)
    },

    setSeed (seed) {
      this.setEntropy(seed)
    },

    // Prepares starting tiles
    generateTiles (num=1) {
      const initialViewDistance = num // initial view distance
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
        hex.baseColor = color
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
      const entropyValue = typeof entropy === 'string'
        ? entropy
        : Array.from(entropy instanceof Uint8Array ? entropy : new Uint8Array(entropy)).join(',')
      hash.update(entropyValue || '')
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
        const number = new DataView(Uint8Array.from(random).buffer).getUint32(0, true)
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
        const range = this.hexGrid.ring(gridPosition, 1)
        // get the objects in range
        this.neighbors = this.gameObjects.filter(neighbor => {
          return range.some(position => this.positionKey(position) === this.positionKey(neighbor.position))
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

    positionKey (position) {
      const { q, r } = this.hexGrid.toAxial(position)
      return `${q},${r}`
    },

    getTileAtPosition (position) {
      const key = this.positionKey(position)
      return this.gameObjects.find(tile => this.positionKey(tile.position) === key)
    },

    ensureNeighborTiles (position) {
      for (const neighborPosition of this.hexGrid.ring(position, 1)) {
        if (!this.getTileAtPosition(neighborPosition)) {
          this.gameObjects.push(this.generateHex(new Hex(neighborPosition)))
        }
      }
    },

    markTileOccupied (tile) {
      tile.claimed = true
      tile.dimensions.height = 1
      tile.updateHexObject()

      if (!this.player.ownedTiles.some(owned => owned.mesh?.uuid === tile.mesh?.uuid)) {
        this.player.ownedTiles.push(tile)
      }
    },

    edgeKey (from, to) {
      return [this.positionKey(from), this.positionKey(to)].sort().join('|')
    },

    centerCameraOn (position) {
      this.scene.camera.position = new THREE.Vector3(position.x, position.y, 16)
      this.scene.camera.lookAt = new THREE.Vector3(position.x, position.y, 0)
      this.updateCamera()
    },

    moveTo (tile) {
      if (this.gameState !== 'game' || !this.player.currentTile || !tile?.position) {
        return false
      }

      const currentTile = this.getTileAtPosition(this.player.currentTile)
      const destination = this.getTileAtPosition(tile.position)
      if (!currentTile || !destination) {
        return false
      }

      const neighbors = this.hexGrid.ring(currentTile.position, 1)
      if (!neighbors.some(position => this.positionKey(position) === this.positionKey(destination.position))) {
        return false
      }

      const edge = this.edgeKey(currentTile.position, destination.position)
      if (this.player.usedEdges.includes(edge)) {
        return false
      }

      this.player.moveTo(destination.position, edge, destination)
      this.markTileOccupied(destination)
      this.ensureNeighborTiles(destination.position)
      this.setSelectedObject(null)
      this.centerCameraOn(destination.position)
      return true
    },

    // @scene THREE.Scene
    updateCamera (scene) {
      if (scene?.camera) {
        this.scene = scene
      }
      return this.scene
    }
  },
  getters: {
    getHash () {
      console.log(this.seed)
      return this.seedHash
    },
    getObjects () {
      return Array.isArray(this.gameObjects) ? this.gameObjects : []
    },
    getSelectedObject () {
      if (!this.selectedObject) return null
      const object = this.gameObjects.find(object => object.mesh?.uuid === this.selectedObject)
      if (object) {
        return object
      }
    },
    getMovementOptions () {
      if (!this.player.currentTile || this.gameState !== 'game') {
        return []
      }

      return this.hexGrid.ring(this.player.currentTile, 1)
        .map(position => this.getTileAtPosition(position))
        .filter(Boolean)
        .map(tile => ({
          tile,
          available: !this.player.usedEdges.includes(this.edgeKey(this.player.currentTile, tile.position))
        }))
    }
  }
})
