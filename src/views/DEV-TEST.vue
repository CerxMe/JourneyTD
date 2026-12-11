<script setup>
import { useCounterStore  } from '../store/DEV-TEST.ts'
import Game from './Game.vue'
import GameCanvas from '../components/GameCanvas.vue'
const counter = useCounterStore()
</script>

<template lang="pug">
.gameContainer
  .foreground
    | {{ counter.count }}
    button(@click="counter.increment") Increment
</template>

<style lang="stylus" scoped>
@import '../styles/utils.styl'
@import '../styles/variables.styl'
.gameContainer
  width: 100%
  height: 100%
  display: flex
  justify-content: center
  align-items: center

  .background
    position: absolute
    bottom: 0
    right: 0
    width: 100%
    height: 100%
    display: flex
    justify-content: center
    align-items: center
    z-index: 5

  .foreground,  .game
    width 100%
    height 100%
    z-index 10
    flex()
  .game
    flex-direction row
    justify-content start
  .menu
    min-height 100vh
    background alpha(color1, 0.5)
    width 300px
    flex()
    flex-direction column
    justify-content end
    .body
      width 100%
      flex()
      flex-grow 1
      justify-content start
    .seed
      color color5
      flex()
      font-size .6em
      padding .5em
      word-break break-all
</style>
