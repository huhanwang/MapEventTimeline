import { createApp } from 'vue'
import { createPinia } from 'pinia'
import router from './router'
import './style.css'
import App from './App.vue'
import { destroyAllViewers } from './cesium/globalViewer'

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')

// 在页面卸载时清理所有 Cesium Viewer
window.addEventListener('beforeunload', () => {
  destroyAllViewers()
})
