<template>
  <div class="export-render-page" :style="pageStyle">
    <div v-if="error" class="export-error">{{ error }}</div>
    <template v-else-if="store.project">
      <MapArea
        ref="mapAreaRef"
        class="export-map"
        readonly
        export-mode
        active-tool="select"
        :objects="store.project.objects"
        :current-time="store.currentTime"
        :camera-track="cameraTrack"
        :active-camera="activeCamera"
        :is-playing="false"
        :drive-camera="true"
        :show-all-objects="false"
      />
    </template>
    <div v-else class="export-loading">Loading export renderer...</div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import MapArea from '../components/MapArea.vue'
import type { CameraNode, OutputRatio } from '../types/project'
import { useEditorStore } from '../stores/editor'
import { cameraNodesFromObject, findCameraObject } from '../utils/cameraObject'

declare global {
  interface Window {
    __EXPORT_RENDERER__?: {
      seek: (time: number) => Promise<void>
      renderFrameAt: (time: number) => Promise<unknown>
      startPlayback: (options: { startTime: number; endTime: number; playbackRate: number }) => Promise<void>
      stopPlayback: () => void
      isReady: () => boolean
      getStatus: () => { ready: boolean; time: number; error?: string }
      getDebugStatus?: () => unknown
    }
  }
}

const route = useRoute()
const store = useEditorStore()
const error = ref('')
const mapAreaRef = ref<InstanceType<typeof MapArea> | null>(null)

const ratio = computed<OutputRatio>(() => {
  const raw = String(route.query.ratio ?? '16:9')
  return ['16:9', '9:16', '4:3', '1:1'].includes(raw) ? raw as OutputRatio : '16:9'
})
const width = computed(() => Math.max(1, Number(route.query.width ?? 1920) || 1920))
const height = computed(() => Math.max(1, Number(route.query.height ?? 1080) || 1080))
const pageStyle = computed(() => ({
  width: `${width.value}px`,
  height: `${height.value}px`,
}))
const cameraTrack = computed(() => cameraNodesFromObject(findCameraObject(store.project?.objects ?? [])))
const activeCamera = computed<CameraNode | null>(() => {
  let active: CameraNode | null = null
  for (const cam of cameraTrack.value) {
    if (cam.startTime <= store.currentTime) active = cam
    else break
  }
  return active
})

onMounted(async () => {
  window.__EXPORT_RENDERER__ = {
    seek: async (time: number) => {
      await renderFrameAt(time)
    },
    renderFrameAt,
    startPlayback: async (options) => {
      await waitForMapReady()
      await renderFrameAt(options.startTime)
      store.play({ rate: options.playbackRate, endTime: options.endTime })
      await nextTick()
      await new Promise(resolve => requestAnimationFrame(resolve))
    },
    stopPlayback: store.pause,
    isReady: () => !!store.project && !error.value && isMapReady(),
    getStatus: () => ({ ready: !!store.project && !error.value && isMapReady(), time: store.currentTime, error: error.value || undefined }),
    getDebugStatus: () => ({ ready: !!store.project && !error.value, time: store.currentTime, error: error.value || undefined, playing: store.isPlaying, map: mapAreaRef.value?.getExportDebugStatus?.() }),
  }
  await loadProject()
})

async function renderFrameAt(time: number) {
  const targetTime = Math.max(0, Number(time) || 0)
  await waitForMapReady()
  if (store.isPlaying) store.pause()
  store.seek(targetTime)
  await nextTick()
  await new Promise(resolve => requestAnimationFrame(resolve))
  const timeoutMs = Number(route.query.maxWaitMs ?? 1200) || 1200
  const debugStatus = await mapAreaRef.value?.seekForExport(targetTime, {
    timeoutMs,
    minWaitMs: Math.min(1200, Math.max(120, timeoutMs * 0.2)),
    tileThreshold: 0,
  })
  await nextTick()
  return {
    ready: !!store.project && !error.value && isMapReady(),
    time: store.currentTime,
    targetTime,
    map: debugStatus ?? mapAreaRef.value?.getExportDebugStatus?.(),
  }
}

function isMapReady() {
  return !!mapAreaRef.value?.getExportDebugStatus?.()?.ready
}

async function waitForMapReady(timeoutMs = 30_000) {
  const start = performance.now()
  while (!isMapReady()) {
    if (performance.now() - start > timeoutMs) throw new Error('Map renderer is not ready')
    await new Promise(resolve => setTimeout(resolve, 50))
    await nextTick()
  }
}

async function loadProject() {
  const projectId = String(route.params.projectId || route.query.projectId || '')
  if (!projectId) {
    error.value = 'Missing project id'
    return
  }
  try {
    await store.loadProject(projectId)
    store.seek(Number(route.query.time ?? 0) || 0)
    await nextTick()
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Failed to load project'
  }
}
</script>

<style scoped>
.export-render-page {
  position: relative;
  overflow: hidden;
  background: #030912;
}
.export-map {
  position: absolute;
  inset: 0;
}
.export-loading,
.export-error {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #d7e6ff;
  font: 14px sans-serif;
  background: #030912;
}
.export-error {
  color: #ff8f8f;
}
</style>
