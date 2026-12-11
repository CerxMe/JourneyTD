// stores/counter.js
import { defineStore } from 'pinia'
import { useLocalStorage } from '@vueuse/core'

export const useCounterStore = defineStore('counter', {
  state: () => ({
    count: useLocalStorage('pinia/counter', 0),
  }),
  actions: {
    increment() {
      this.count++
    },
  },
})