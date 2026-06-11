<template>
  <div class="record-page">
    <main class="record-shell">
      <header class="record-header">
        <div>
          <div class="eyebrow">录制控制页</div>
          <h1>标签页录制</h1>
        </div>
        <button class="btn ghost" @click="openEditor">打开录制模式页面</button>
      </header>

      <section class="control-panel">
        <div class="status-row">
          <span class="dot" :class="{ active, processing }"></span>
          <span>{{ statusText }}</span>
        </div>

        <div class="actions">
          <button v-if="!active" class="btn primary" :disabled="processing" @click="start">
            开始录制
          </button>
          <button v-else class="btn danger" @click="stop">停止录制</button>
          <button class="btn" :disabled="!url" @click="clearResult">清除结果</button>
        </div>

        <div v-if="error" class="error">{{ error }}</div>

        <div v-if="url" class="result">
          <video :src="url" controls></video>
          <a class="download" :href="url" :download="name">下载 {{ name }}</a>
        </div>
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { useBrowserRecorder } from '../composables/useBrowserRecorder'

const route = useRoute()
const recorder = useBrowserRecorder()
const { active, processing, error, url, name, start, stop, clearResult } = recorder

const projectId = computed(() => String(route.query.projectId ?? ''))
const editorUrl = computed(() => {
  const params = new URLSearchParams()
  if (projectId.value) params.set('projectId', projectId.value)
  const query = params.toString()
  return `${window.location.origin}/editor${query ? `?${query}` : ''}`
})

const statusText = computed(() => {
  if (processing.value) return '正在转码 MP4'
  if (active.value) return '正在录制目标标签页'
  if (url.value) return '录制完成'
  return '等待开始'
})

function openEditor() {
  window.open(editorUrl.value, '_blank', 'noopener')
}

onBeforeUnmount(() => {
  stop()
  clearResult()
})
</script>

<style scoped>
.record-page {
  min-height: 100vh;
  background: #0d1320;
  color: #d9e6f7;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.record-shell { width: min(720px, 100%); display: flex; flex-direction: column; gap: 14px; }
.record-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.eyebrow { font-size: 12px; color: #7d93af; margin-bottom: 4px; }
h1 { margin: 0; font-size: 22px; font-weight: 650; }
.control-panel {
  border: 1px solid #24334a;
  background: #111a2a;
  border-radius: 8px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.status-row { display: flex; align-items: center; gap: 8px; font-size: 14px; color: #aebdd0; }
.dot { width: 9px; height: 9px; border-radius: 50%; background: #607087; }
.dot.active { background: #2ed573; box-shadow: 0 0 12px rgba(46, 213, 115, .8); }
.dot.processing { background: #ffb84d; box-shadow: 0 0 12px rgba(255, 184, 77, .7); }
.actions { display: flex; flex-wrap: wrap; gap: 8px; }
.btn {
  height: 32px;
  border: 1px solid #334865;
  background: #18263a;
  color: #d9e6f7;
  border-radius: 6px;
  padding: 0 14px;
  cursor: pointer;
}
.btn:disabled { opacity: .45; cursor: default; }
.btn.primary { background: #1f66d1; border-color: #2d78ea; }
.btn.danger { background: #7a2b37; border-color: #a33d4d; }
.btn.ghost { background: transparent; }
.error {
  color: #ff8d8d;
  background: rgba(255, 80, 80, .1);
  border: 1px solid rgba(255, 80, 80, .24);
  border-radius: 6px;
  padding: 10px;
  font-size: 13px;
}
.result { display: flex; flex-direction: column; gap: 10px; }
video { width: 100%; max-height: 420px; background: #05080d; border-radius: 6px; }
.download {
  color: #9fc5ff;
  text-decoration: none;
  font-size: 13px;
}
.download:hover { text-decoration: underline; }
</style>
