import { defineStore } from 'pinia'

export const usePlayerStore = defineStore( 'player', {
  state: () => ({
    currentTile: null,
    ownedTiles: [],
    path: [],
    usedEdges: []
  }),
  actions: {
    startGame (position = { x: 0, y: 0, z: 0 }) {
      this.currentTile = {
        x: position.x,
        y: position.y,
        z: position.z
      }
      this.ownedTiles = []
      this.path = [{ ...this.currentTile }]
      this.usedEdges = []
    },
    moveTo (position, edge, tile) {
      this.currentTile = {
        x: position.x,
        y: position.y,
        z: position.z
      }
      this.path.push({ ...this.currentTile })
      this.usedEdges.push(edge)

      if (!this.ownedTiles.some(owned => owned.mesh?.uuid === tile.mesh?.uuid)) {
        this.ownedTiles.push(tile)
      }
    }
  },
  getters: {
    getCurrentTile () {
      return this.currentTile
    },
    getOwnedTiles () {
      return this.ownedTiles
    }
  }
})
