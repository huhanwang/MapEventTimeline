import { createRouter, createWebHistory } from 'vue-router'
import HomePage from '../pages/HomePage.vue'
import EditorPage from '../pages/EditorPage.vue'
import ExportRenderPage from '../pages/ExportRenderPage.vue'
import RecordControlPage from '../pages/RecordControlPage.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'home', component: HomePage },
    { path: '/editor', name: 'editor', component: EditorPage },
    { path: '/record-control', name: 'record-control', component: RecordControlPage },
    { path: '/export/:projectId', name: 'export-render', component: ExportRenderPage }
  ]
})

export default router
