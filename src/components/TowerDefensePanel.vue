<script setup>
import { computed } from 'vue'
import { useGameDataStore } from '../store/gameData'

const gameData = useGameDataStore()
const player = computed(() => gameData.player)
const types = computed(() => Object.entries(gameData.towerTypes))
const selectedTile = computed(() => gameData.getSelectedObject)

function placeTower () {
  if (selectedTile.value) gameData.placeTower(selectedTile.value)
}
</script>

<template>
  <aside class="defense-panel" aria-label="Tower defense controls">
    <div class="stats">
      <div><span>Gold</span><strong>{{ player.gold }}</strong></div>
      <div><span>Lives</span><strong>{{ player.lives }}</strong></div>
      <div><span>Wave</span><strong>{{ player.wave }}</strong></div>
      <div><span>Score</span><strong>{{ player.score }}</strong></div>
    </div>
    <div class="section-heading"><span>Build towers</span><small>Pick a tile, then build</small></div>
    <button v-for="([key, tower]) in types" :key="key" class="tower-option" :class="{ active: gameData.selectedTowerType === key }" :disabled="player.gold < tower.cost" @click="gameData.selectTowerType(key)">
      <span class="tower-dot" :style="{ background: tower.color }"></span>
      <span class="tower-copy"><b>{{ tower.name }}</b><small>{{ tower.damage }} dmg · {{ tower.range }} range</small></span>
      <strong>{{ tower.cost }}</strong>
    </button>
    <button class="build-button" :disabled="!selectedTile || !gameData.placeTower || player.gold < gameData.towerTypes[gameData.selectedTowerType].cost" @click="placeTower">Build {{ gameData.towerTypes[gameData.selectedTowerType].name }}</button>
    <button class="wave-button" :disabled="player.waveActive" @click="gameData.startWave">{{ player.waveActive ? 'Wave in progress' : 'Start wave' }}</button>
    <p class="hint">Defend the center tile. Enemies cross the map from left to right.</p>
  </aside>
</template>

<style scoped lang="stylus">
@import '../styles/variables.styl'
.defense-panel
  width 300px
  padding 1.25rem
  margin 1rem
  align-self flex-start
  background alpha(#171326, .9)
  border 1px solid alpha(color5, .25)
  border-radius 18px
  color color5
  box-shadow 0 20px 60px alpha(#000, .3)
.stats
  display grid
  grid-template-columns repeat(4, 1fr)
  gap .5rem
  margin-bottom 1.25rem
.stats div
  padding .5rem .25rem
  text-align center
  background alpha(color1, .35)
  border-radius 10px
.stats span, .stats strong, .tower-copy small, .section-heading small
  display block
.stats span, .tower-copy small, .section-heading small, .hint
  color alpha(color5, .65)
  font-size .68rem
.stats strong
  margin-top .2rem
  color color3
.section-heading
  margin-bottom .65rem
  font-weight 700
.section-heading small
  margin-top .2rem
  font-weight 400
.tower-option
  width 100%
  display flex
  align-items center
  gap .65rem
  padding .7rem
  margin-top .5rem
  border 1px solid transparent
  border-radius 12px
  color color5
  background alpha(color1, .3)
  text-align left
  cursor pointer
.tower-option.active
  border-color color2
  background alpha(color2, .12)
.tower-option:disabled
  opacity .45
  cursor not-allowed
.tower-dot
  width 12px
  height 12px
  border-radius 50%
.tower-copy
  flex 1
.tower-copy b
  font-size .85rem
.tower-option > strong
  color color3
.build-button, .wave-button
  width 100%
  padding .75rem
  margin-top .8rem
  border 0
  border-radius 10px
  font-weight 700
  cursor pointer
.build-button
  color #171326
  background color2
.wave-button
  color #171326
  background color3
.build-button:disabled, .wave-button:disabled
  opacity .45
  cursor not-allowed
.hint
  line-height 1.45
  margin .9rem 0 0
</style>
