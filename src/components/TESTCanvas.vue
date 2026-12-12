<template lang="pug">
  canvas(
    id="test-canvas"
    ref="canvas"
  )
</template>

<script setup>
// Renders the game canvas.
import { ref, onMounted, onUnmounted } from 'vue'
import {Vector3} from 'three'
import Scene from '../game/TESTScene.ts'
const canvas = ref(null)
let scene = null

function resize (e) {
  scene.onWindowResize(e)
}

onMounted(() => {
  // the DOM element will be assigned to the ref after initial render
  scene = new Scene({ canvas: canvas.value, getGameData: () => {} })
  scene.camera.position.copy(new Vector3(0, 0, 40))
  window.addEventListener('resize', resize)
})

onUnmounted(() => {
  console.log('deactivated')
  scene.destroy()
  window.removeEventListener('resize', resize)
})

</script>

<style scoped lang="stylus">
#test-canvas
  box-sizing: border-box
  height 100vh
  width 100vw
</style>
