import { ref, computed, onUnmounted, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { useEditorStore } from '../stores/editor'
import type MapArea from '../components/MapArea.vue'
import type { OutputRatio } from '../types/project'

type Tool = 'select' | 'circle' | 'polygon' | 'rings' | 'line' | 'railway' | 'blockade' | 'label' | 'icon' | 'model' | 'image' | 'video' | 'tactical-trend' | 'trapezoid' | 'triangle' | 'rectangle'

export function useRecordingMode(
  mapAreaRef: Ref<InstanceType<typeof MapArea> | null>,
  selectedOutputRatio: Ref<OutputRatio | null>,
  activeTool: Ref<Tool>,
) {
  const store = useEditorStore()
  const route = useRoute()

  const recordingMode        = ref(false)
  const recordingUiHidden    = ref(false)
  const recordingPreparing   = ref(false)
  const recordingCountdown   = ref(0)
  const recordingDelaySeconds = ref(3)
  let   recordingTimer: number | null = null

  const recordingStatusText = computed(() => {
    if (recordingPreparing.value) return `正在预加载瓦片，${recordingCountdown.value} 秒后隐藏界面并播放。`
    if (recordingUiHidden.value)  return '界面已隐藏，按 Esc 恢复控制条。'
    return '请在录制控制页开始录制，当前页只负责播放和隐藏界面。'
  })

  function enterRecordingMode() {
    if (!selectedOutputRatio.value) selectedOutputRatio.value = '16:9'
    activeTool.value = 'select'
    recordingMode.value = true
    recordingUiHidden.value = false
  }

  function openRecordControl() {
    const query = route.query.projectId ? `?projectId=${encodeURIComponent(String(route.query.projectId))}` : ''
    window.open(`/record-control${query}`, '_blank', 'noopener')
  }

  function exitRecordingMode() {
    clearRecordingTimer()
    recordingPreparing.value = false
    recordingUiHidden.value  = false
    recordingMode.value      = false
    store.pause()
  }

  async function startRecordingPlayback() {
    if (!recordingMode.value || recordingPreparing.value) return
    clearRecordingTimer()
    store.pause()
    recordingPreparing.value = true
    recordingCountdown.value = Math.max(0, Math.min(30, Math.round(Number(recordingDelaySeconds.value) || 0)))
    void mapAreaRef.value?.warmupPlayback?.(store.currentTime, store.totalDuration, recordingCountdown.value * 1000)
    if (recordingCountdown.value > 0) {
      await new Promise<void>((resolve) => {
        recordingTimer = window.setInterval(() => {
          recordingCountdown.value -= 1
          if (recordingCountdown.value <= 0) { clearRecordingTimer(); resolve() }
        }, 1000)
      })
    }
    if (!recordingMode.value) return
    recordingPreparing.value = false
    recordingUiHidden.value  = true
    store.play({ endTime: store.totalDuration })
  }

  function clearRecordingTimer() {
    if (recordingTimer !== null) { window.clearInterval(recordingTimer); recordingTimer = null }
  }

  onUnmounted(clearRecordingTimer)

  return {
    recordingMode, recordingUiHidden, recordingPreparing, recordingCountdown, recordingDelaySeconds,
    recordingStatusText,
    enterRecordingMode, exitRecordingMode, startRecordingPlayback, openRecordControl, clearRecordingTimer,
  }
}
