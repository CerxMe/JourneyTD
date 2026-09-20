import { defineStore } from 'pinia'

export const usePlayerStore = defineStore({
  id: 'player',
  state: () => ({
    currentTile: null,
    ownedTiles: [],
    gold: 250,
    lives: 20,
    score: 0,
    wave: 0,
    waveActive: false,
    towers: []
  }),
  actions: {
    startGame () {
      this.currentTile = { x: 0, y: 0 }
      this.gold = 250
      this.lives = 20
      this.score = 0
      this.wave = 0
      this.waveActive = false
      this.towers = []
      this.ownedTiles = []
    },
    addGold (amount) {
      this.gold += amount
    },
    spendGold (amount) {
      if (this.gold < amount) return false
      this.gold -= amount
      return true
    },
    loseLife () {
      this.lives = Math.max(0, this.lives - 1)
    },
    addScore (amount) {
      this.score += amount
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
