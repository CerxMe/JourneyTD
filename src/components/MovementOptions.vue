// displays the movement options for the current player
<template lang="pug">
.options
  header.currentTile
    .hex(:style="{'background-color': '#ff0000'}")
    span.hexCoords
      | Stojíš na: q {{ coordinates(gameData.player.currentTile).q }}, r {{ coordinates(gameData.player.currentTile).r }}
  main
    button.option(
      v-for="option of gameData.getMovementOptions"
      :key="option.tile.mesh.uuid"
      :disabled="!option.available"
      @click.stop="gameData.moveTo(option.tile)"
    )
      .hex(:style="{'background-color': option.tile.color}")
      span.hexCoords
        | q: {{ coordinates(option.tile.position).q }}
        | r: {{ coordinates(option.tile.position).r }}
      span.edgeState(v-if="!option.available")
        | použito
  p(v-if="!gameData.getMovementOptions.some(option => option.available)")
    | Všechny strany z tohoto pole už byly použity.
</template>

<script setup>
import { useGameDataStore } from '../store/gameData'

const gameData = useGameDataStore()
const coordinates = position => position ? gameData.hexGrid.toAxial(position) : { q: 0, r: 0 }
</script>

<style lang="stylus" scoped>
@import '../styles/variables.styl'
@import '../styles/utils.styl'
.options
  flex()
  flex-direction column
  color color1
  .currentTile
    flex()
    width 266px
    background color3
    border-radius: 5px
    padding: 5px
    font-size .7em
    margin: 5px
    color: color1
  main
    flex()
    flex-direction column
    max-height 50vh
    overflow-y auto
  .option
    flex()
    justify-content start
    width 266px
    background color3
    border-radius: 5px
    padding: 5px
    font-size .7em
    margin: 5px
    cursor: pointer
    color: color1
    &:disabled
      cursor not-allowed
      opacity .55
  p
    margin 5px
    font-size .7em
  .edgeState
    margin-left auto
    font-size .8em

.hex
  display inline-flex
  width 10px
  height 10px
  margin auto 10px
</style>
