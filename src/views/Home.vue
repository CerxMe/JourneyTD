<script setup>
</script>

<template lang="pug">
.gameStartScreen
  header
    .brand
      span.kicker Adventure Game
      h1 Journey TD
    nav
      //  The legacy game is buggy and lags.
      //RouterLink.startGame(to="/game") Start game
      RouterLink.startGame(to="/map") Map Display

      RouterLink.devLink(to="/dev") DEVTEST
</template>
1
<style lang="stylus" scoped>
@import '../styles/variables.styl'

.gameStartScreen
  background #0f0a0a
  position relative
  width 100%
  height 100%
  overflow hidden
  color color3

header
  position absolute
  z-index 2
  top 32px
  left 32px
  right 32px
  display flex
  align-items center
  justify-content space-between
  pointer-events none

.brand
  text-shadow 0 2px 18px rgba(0, 0, 0, .35)

.kicker
  display block
  margin-bottom 4px
  color color2
  font-size 12px
  letter-spacing .18em
  text-transform uppercase

h1
  font-size clamp(32px, 5vw, 64px)
  line-height 1

nav
  display flex
  gap 10px
  pointer-events auto

nav a
  color color3
  text-decoration none

.startGame,
.devLink
  padding 12px 16px
  border 1px solid alpha(color5, .65)
  border-radius 8px
  background alpha(color1, .78)
  backdrop-filter blur(8px)
  font-weight 700

.devLink
  color color2

.startGame:hover,
.devLink:hover
  background color1

.hint
  position absolute
  z-index 2
  right 32px
  bottom 24px
  padding 8px 11px
  border-radius 6px
  background rgba(38, 37, 67, .72)
  color color5
  font-size 12px
  pointer-events none

@media (max-width: 640px)
  header
    top 16px
    left 16px
    right 16px
    align-items flex-start
  nav
    flex-direction column
  .hint
    right 16px
    bottom 16px

</style>
