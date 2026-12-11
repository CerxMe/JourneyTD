<script setup>
import { ref } from 'vue'
import { useGameDataStore } from '../store/gameData'

const emit = defineEmits(['submitSeed', 'inputFocused', 'inputBlurred'])
const gameData = useGameDataStore()
const seedInput = ref(String(Math.floor(Math.random() * 1000000)))
const inputElement = ref(null)

gameData.setSeed(seedInput.value)

function updateSeed () {
  gameData.setSeed(seedInput.value)
}

function inputFocused () {
  emit('inputFocused')
}

function inputBlurred () {
  emit('inputBlurred')
}

function submitSeed () {
  gameData.setSeed(seedInput.value)
  emit('submitSeed')
}
</script>

<template lang="pug">
aside
  main
    p Random Seed
    input(type="text" v-model="seedInput" @input="updateSeed" @focus="inputFocused" @blur="inputBlurred" @submit="submitSeed" placeholder="Enter a seed value" ref="inputElement" spellcheck="false")
  footer(@click="inputElement.focus()")
    .hash {{ gameData.$state.seedHash }}
    // | Shuffle
</template>

<style lang="stylus" scoped>
@import '../styles/variables.styl'
@import '../styles/utils.styl'
main
  flex()
  flex-direction:row
  transition: all 0.5s ease-in-out
  p
    font-size: .8em
    color color1
    padding .3em
    transition: all 0.5s ease-in-out
  input
    transition: all 0.5s ease-in-out
    flex-grow: 1
    font-size: .8em;
    color color4
    border none
    &::placeholder {
      font-size: .75em;
      color color5
    }
    &:focus
      outline: none
      border 1px solid color3
.entropy
  display flex
  flex-direction row
  justify-content center
  align-items center
  flex-wrap wrap
  //width $entropy-width
  margin-right: 0.5em

//.entropy__bit
//  width: $bit-width
//  height: $bit-width
//  display: inline-block
//  transition: all 0.25s ease

aside
  font-size: 1.5em
  font-weight: bold
  text-align: center
  margin: 0 auto
  padding: 0.3em
  border-radius: 0.3em
  background-color: #fff
  cursor: cursor
  //display flex
  //flex-direction column
  footer
    //display flex
    flex-direction row
    font-size: 0.6em
    font-weight normal
    word-break break-all
    justify-content center
    align-items center
    .hash
      font-weight: lighter
      width 600px
</style>
