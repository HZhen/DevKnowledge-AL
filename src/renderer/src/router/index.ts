import { createRouter, createWebHashHistory } from 'vue-router'
import LibraryHome from '../pages/LibraryHome.vue'
import Settings from '../pages/Settings.vue'
import Documents from '../pages/Documents.vue'
import Reader from '../pages/Reader.vue'
import Tasks from '../pages/Tasks.vue'
import Search from '../pages/Search.vue'
import Trash from '../pages/Trash.vue'
import Chat from '../pages/Chat.vue'

export default createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'library', component: LibraryHome },
    { path: '/trash', name: 'trash', component: Trash },
    { path: '/documents', name: 'documents', component: Documents },
    { path: '/reader/:id', name: 'reader', component: Reader },
    { path: '/search', name: 'search', component: Search },
    { path: '/chat', name: 'chat', component: Chat },
    { path: '/tasks', name: 'tasks', component: Tasks },
    { path: '/settings', name: 'settings', component: Settings }
  ]
})
