<template>
  <div class="home-page">
    <div class="home-container">
      <h1 class="home-title">地图可视化工具</h1>

      <div v-if="!serverOnline" class="server-status">
        服务器未启动，请运行 <code>npm run dev:all</code>
      </div>

      <div v-else class="projects-section">
        <div class="section-header">
          <h2>我的项目</h2>
          <button class="btn-primary" @click="createNewProject">+ 新建项目</button>
        </div>

        <div v-if="loading" class="loading">加载中...</div>

        <div v-else-if="projects.length === 0" class="empty">
          暂无项目，点击"新建项目"开始
        </div>

        <div v-else class="projects-list">
          <div v-for="p in projects" :key="p.id" class="project-item">
            <div class="project-info">
              <div class="project-name">{{ p.name }}</div>
              <div class="project-date">{{ formatDate(p.updatedAt) }}</div>
            </div>
            <div class="project-actions">
              <button @click="openProject(p.id)">编辑</button>
              <button @click="openRecorder(p.id)">录制控制</button>
              <button class="btn-danger" @click="deleteProject(p.id)">删除</button>
            </div>
          </div>
        </div>
      </div>

      <div v-if="error" class="error">{{ error }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'

interface Project { id: string; name: string; createdAt: string; updatedAt: string }

const router = useRouter()
const projects = ref<Project[]>([])
const loading = ref(false)
const error = ref('')
const serverOnline = ref(false)

async function checkServer() {
  try {
    const res = await fetch('/api/projects')
    serverOnline.value = res.ok
    if (res.ok) projects.value = await res.json()
  } catch {
    serverOnline.value = false
  }
}

async function createNewProject() {
  const name = prompt('项目名称')
  if (!name) return
  try {
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    })
    const p = await res.json()
    router.push(`/editor?projectId=${p.id}`)
  } catch {
    error.value = '创建失败'
  }
}

function openProject(id: string) {
  router.push(`/editor?projectId=${id}`)
}

function openRecorder(id: string) {
  router.push(`/record-control?projectId=${id}`)
}

async function deleteProject(id: string) {
  if (!confirm('确认删除？')) return
  await fetch(`/api/projects/${id}`, { method: 'DELETE' })
  projects.value = projects.value.filter(p => p.id !== id)
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

onMounted(checkServer)
</script>

<style scoped>
.home-page { display: flex; justify-content: center; padding: 40px 20px; min-height: 100vh; background: #1a1a1a; color: #e0e0e0; }
.home-container { width: 100%; max-width: 700px; }
.home-title { font-size: 24px; margin-bottom: 32px; color: #fff; }
.server-status { padding: 12px; background: #2a2a2a; border: 1px solid #444; border-radius: 6px; color: #aaa; }
.server-status code { background: #333; padding: 2px 6px; border-radius: 3px; }
.section-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
.section-header h2 { margin: 0; font-size: 16px; color: #ccc; }
.btn-primary { padding: 6px 14px; background: #3a7bd5; color: #fff; border: none; border-radius: 4px; cursor: pointer; }
.btn-primary:hover { background: #4a8be5; }
.loading, .empty { color: #666; padding: 20px 0; }
.projects-list { display: flex; flex-direction: column; gap: 8px; }
.project-item { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; background: #242424; border: 1px solid #333; border-radius: 6px; }
.project-name { font-size: 15px; color: #e0e0e0; }
.project-date { font-size: 12px; color: #666; margin-top: 2px; }
.project-actions { display: flex; gap: 8px; }
.project-actions button { padding: 4px 12px; background: #333; color: #ccc; border: 1px solid #444; border-radius: 4px; cursor: pointer; font-size: 13px; }
.project-actions button:hover { background: #3a3a3a; }
.btn-danger { color: #e06060 !important; }
.error { color: #e06060; margin-top: 12px; }
</style>
