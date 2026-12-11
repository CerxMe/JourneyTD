<script setup>
import EntropyGenerator from '../../components/EntropyGenerator.vue'
import { ref, onMounted, onUnmounted } from 'vue'
import { useGameDataStore } from '../../store/gameData'

const gameData = useGameDataStore()
const startButtonHovered = ref(false)

function startGame () {
  gameData.startGame()
}

function onKeyDown (event) {
  if (event.repeat) return
  if (event.ctrlKey || event.altKey || event.metaKey) return
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
  startGame()
}

onMounted(() => window.addEventListener('keydown', onKeyDown))
onUnmounted(() => window.removeEventListener('keydown', onKeyDown))

</script>
<template lang="pug">
//| Start a new game
//EntropyGenerator(@submit-entropy="startGame()")
//// start game button
//button.start-game(
//  @click="startGame()"
//)
//  | Go!
.start-screen(@mouseover="startButtonHovered = true" @mouseleave="startButtonHovered = false")
  // Drawns the welcome promt
  header(@click="startGame")
    button
      | {{ !!startButtonHovered ? 'Click to start the game' : 'Press any key to continue' }}
  // Shows seed selection
  footer
    EntropyGenerator(@submitSeed="startGame" @inputFocused="startButtonHovered = true" @inputBlurred="startButtonHovered = false")
</template>
<style lang="stylus" scoped>
@import '../../styles/variables.styl'
@import '../../styles/utils.styl'
.start-screen

  flex()
  height 100%
  min-width 600px

  header
    flex()
    width 100%
    padding 1em
    border-radius .3em
    background color1
    border solid 1px color5
    transition: all .3s ease-in-out
    button
      background none
      font-size 1.5em

  footer
    width 100%
    opacity: 0.5
    flex()
    &:hover
      opacity: 1
</style>
