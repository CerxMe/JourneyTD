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
import HexGrid from '../game/objects/hexGrid.js'
import * as THREE from 'three'

const canvas = ref(null)
let scene = null

function resize () {
  scene?.onWindowResize()
}

onMounted(() => {
  // the DOM element will be assigned to the ref after initial render
  scene = new Scene({ canvas: canvas.value })

  // Create a 7-tile hex grid: the center tile plus one complete ring.
  const hexGrid = new HexGrid(new Vector3(0, 0, 0))
  hexGrid.createMap(1)

  const colors = ['#6d81ff', '#be9bff', '#00bcaa', '#ff5470', '#ffd9ae', '#7fceff', '#9968e2']

  hexGrid.populatedHexes.forEach((hex, index) => {
    hex.dimensions = { width: 1, height: 0.35 }
    hex.slopeRatio = index === 0 ? 1 : 0.75
    hex.setColor(new THREE.Color(colors[index % colors.length]))
    hex.updateHexObject()
    scene.scene.add(hex.mesh)
  })

  window.addEventListener('resize', resize)
})

onUnmounted(() => {
  window.removeEventListener('resize', resize)
  scene?.destroy()
  scene = null
})
</script>

<style scoped lang="stylus">
#test-canvas
  display: block
  box-sizing: border-box
  height: 100vh
  width: 100vw
</style>
