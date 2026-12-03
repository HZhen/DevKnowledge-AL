import { createRouter, createWebHashHistory } from 'vue-router'
import LibraryHome from '../pages/LibraryHome.vue'
import Settings from '../pages/Settings.vue'
import Documents from '../pages/Documents.vue'
import Reader from '../pages/Reader.vue'
import Tasks from '../pages/Tasks.vue'
import Search from '../pages/Search.vue'

export default createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'library', component: LibraryHome },
    { path: '/documents', name: 'documents', component: Documents },
    { path: '/reader/:id', name: 'reader', component: Reader },
    { path: '/search', name: 'search', component: Search },
    { path: '/tasks', name: 'tasks', component: Tasks },
    { path: '/settings', name: 'settings', component: Settings }
  ]
})
