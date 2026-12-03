import { createRouter, createWebHashHistory } from 'vue-router'
import LibraryHome from '../pages/LibraryHome.vue'
import Settings from '../pages/Settings.vue'

export default createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'library', component: LibraryHome },
    { path: '/settings', name: 'settings', component: Settings }
  ]
})
