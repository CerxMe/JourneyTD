<template lang="pug">
  canvas(
    id="thaboard"
    ref="thaboard"
  )
</template>

<script setup>
// Renders the game canvas.
import { ref, onMounted, onUnmounted } from 'vue'
import Scene from '../game/continuous_backdropiler.js'
import { useGameDataStore } from '../store/gameData.js'
import {Vector3} from 'three'
const thaboard = ref(null)
let scene = null
const gameData = useGameDataStore()
const getGameData = () => gameData
gameData.generateTiles(1)

function resize (e) {
  scene.onWindowResize(e)
}

onMounted(() => {
  // the DOM element will be assigned to the ref after initial render
  scene = new Scene(thaboard.value, getGameData)
  scene.camera.position.copy(new Vector3(0, 0, 40))
  gameData.scene.camera.position = new Vector3(0, 0, 40)
  window.addEventListener('resize', resize)
})

onUnmounted(() => {
  console.log('deactivated')
  scene.destroy()
  window.removeEventListener('resize', resize)
})
</script>

<style scoped lang="stylus">
#thaboard
  box-sizing: border-box
  height 100vh
  width 100vw
</style>