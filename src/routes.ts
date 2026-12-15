import Home from './views/Home.vue'

/** @type {import('vue-router').RouterOptions['routes']} */
export const routes = [
  { path: '/', component: Home, meta: { title: 'Home' } },
  {
    path: '/game',
    meta: { title: 'JourneyTD' },
    component: () => import('./views/Game.vue')
  },  {
    path: '/map',
    meta: { title: 'Display Map' },
    component: () => import('./views/MapDisplay.vue')
  },
  {
    path: '/dev',
    meta: { title: 'QKG' },
    component: () => import('./views/DEV-TEST.vue')
  },
  { // 404
    path: '/:path(.*)',
    component: () => import('./views/NotFound.vue')
  }
]
