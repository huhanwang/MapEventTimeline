<template>
  <div class="export-mask" @click.self="!exporting && emit('close')">
    <div class="export-dialog">
      <div class="export-header">
        <span class="export-title">导出视频</span>
        <button class="close-btn" :disabled="exporting" @click="emit('close')">✕</button>
      </div>

      <!-- 配置区 -->
      <template v-if="!exporting && !resultUrl">
        <div class="export-form">
          <label class="field-row">
            <span class="field-label">分辨率</span>
            <select v-model="selectedPreset" class="field-ctrl">
              <option v-for="p in PRESETS" :key="p.label" :value="p">{{ p.label }}</option>
            </select>
          </label>
          <label class="field-row">
            <span class="field-label">帧率</span>
            <select v-model="fps" class="field-ctrl">
              <option :value="15">15 fps</option>
              <option :value="24">24 fps</option>
              <option :value="30">30 fps</option>
            </select>
          </label>
          <label class="field-row">
            <span class="field-label">画质</span>
            <select v-model="qualityKey" class="field-ctrl">
              <option value="draft">草稿 (4 Mbps)</option>
              <option value="normal">标准 (8 Mbps)</option>
              <option value="high">高清 (16 Mbps)</option>
            </select>
          </label>
          <label class="field-row">
            <span class="field-label">开始时间</span>
            <input type="number" v-model.number="startTime" min="0" :max="endTime - 0.1" step="0.1" class="field-ctrl" />
          </label>
          <label class="field-row">
            <span class="field-label">结束时间</span>
            <input type="number" v-model.number="endTime" :min="startTime + 0.1" :max="totalDuration" step="0.1" class="field-ctrl" />
          </label>
          <label class="field-row toggle-row">
            <span class="field-label">预热瓦片</span>
            <div class="toggle-wrap">
              <input type="checkbox" v-model="prewarm" id="prewarm-chk" class="toggle-input" />
              <label for="prewarm-chk" class="toggle-label"></label>
              <span class="toggle-hint">{{ prewarm ? '导出前先跑一遍加载瓦片（推荐）' : '跳过预热，直接导出' }}</span>
            </div>
          </label>
          <div class="field-hint">
            {{ selectedPreset.width }} × {{ selectedPreset.height }} · {{ selectedPreset.ratio }} ·
            {{ frameCount }} 帧 · 约 {{ estFileSizeMb }} MB ·
            <span :class="hasMedia ? 'hint-ok' : 'hint-dim'">{{ hasMedia ? `含 ${screenObjCount} 个媒体叠层` : '无媒体叠层' }}</span>
          </div>
        </div>
        <div v-if="errorMsg" class="export-error">{{ errorMsg }}</div>
        <div class="export-actions">
          <button class="btn" @click="emit('close')">取消</button>
          <button class="btn primary" @click="start">开始导出</button>
        </div>
      </template>

      <!-- 进度区 -->
      <template v-else-if="exporting">
        <div class="progress-area">
          <div class="phase-label">{{ phaseTitle }}</div>
          <div class="progress-label">{{ progressLabel }}</div>
          <div class="progress-bar-track">
            <div class="progress-bar-fill" :style="{ width: overallPct + '%' }"></div>
          </div>
          <div class="progress-pct">{{ overallPct }}%</div>
        </div>
        <div class="export-actions">
          <button class="btn danger" @click="cancel">取消导出</button>
        </div>
      </template>

      <!-- 完成区 -->
      <template v-else-if="resultUrl">
        <div class="done-area">
          <div class="done-icon">✓</div>
          <div class="done-label">导出完成</div>
        </div>
        <div class="export-actions">
          <button class="btn" @click="reset">重新导出</button>
          <a class="btn primary" :href="resultUrl" :download="downloadName">下载 MP4</a>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import type { OutputRatio, SceneObject } from '../types/project'
import type MapArea from './MapArea.vue'
import { runVideoExport, supportsWebCodecs } from '../utils/videoExporter'
import { ScreenCompositor } from '../utils/screenCompositor'
import { fetchAssets } from '../api/assets'

const props = defineProps<{
  totalDuration: number
  mapAreaRef: InstanceType<typeof MapArea> | null
  projectObjects: SceneObject[] | undefined
}>()

const emit = defineEmits<{ close: [] }>()

interface Preset { label: string; width: number; height: number; ratio: OutputRatio }

const PRESETS: Preset[] = [
  { label: '720p 横屏 (1280×720)',   width: 1280, height: 720,  ratio: '16:9' },
  { label: '1080p 横屏 (1920×1080)', width: 1920, height: 1080, ratio: '16:9' },
  { label: '720p 竖屏 (720×1280)',   width: 720,  height: 1280, ratio: '9:16' },
  { label: '1080p 竖屏 (1080×1920)', width: 1080, height: 1920, ratio: '9:16' },
  { label: '正方形 720 (720×720)',    width: 720,  height: 720,  ratio: '1:1'  },
]
const BITRATES: Record<string, number> = {
  draft: 4_000_000, normal: 8_000_000, high: 16_000_000,
}
function prewarmStep(duration: number) {
  return Math.min(2, Math.max(0.5, duration / 60))
}

const selectedPreset = ref<Preset>(PRESETS[0])
const fps            = ref(24)
const qualityKey     = ref('normal')
const startTime      = ref(0)
const endTime        = ref(props.totalDuration)
const prewarm        = ref(true)
const exporting      = ref(false)
const errorMsg       = ref('')
const resultUrl      = ref('')
const downloadName   = ref('export.mp4')

type Phase = 'prewarm' | 'encoding' | 'flushing'
const phase      = ref<Phase>('prewarm')
const phaseFrame = ref(0)
const phaseTotal = ref(1)

// 地图对象 vs 屏幕叠层对象
const mapObjects = computed(() =>
  (props.projectObjects ?? []).filter(o => o.space !== 'screen' && o.space !== 'camera')
)
const screenObjects = computed(() =>
  (props.projectObjects ?? []).filter(o => o.space === 'screen')
)
const screenObjCount = computed(() => screenObjects.value.length)
const hasMedia = computed(() => screenObjCount.value > 0)

const frameCount = computed(() =>
  Math.max(1, Math.ceil((endTime.value - startTime.value) * fps.value))
)
const estFileSizeMb = computed(() => {
  const bits = BITRATES[qualityKey.value] * (endTime.value - startTime.value)
  return (bits / 8 / 1024 / 1024).toFixed(0)
})
const overallPct = computed(() => {
  if (phase.value === 'prewarm') return Math.round((phaseFrame.value / phaseTotal.value) * 30)
  if (phase.value === 'flushing') return 99
  return Math.round(30 + (phaseFrame.value / phaseTotal.value) * 69)
})
const phaseTitle = computed(() => {
  if (phase.value === 'prewarm')  return '阶段 1/2 · 预热瓦片'
  if (phase.value === 'flushing') return '阶段 2/2 · 封装 MP4'
  return '阶段 2/2 · 编码帧'
})
const progressLabel = computed(() => {
  if (phase.value === 'prewarm')  return `预热采样 ${phaseFrame.value} / ${phaseTotal.value}`
  if (phase.value === 'flushing') return '正在封装 MP4，请稍候…'
  return `编码帧 ${phaseFrame.value} / ${phaseTotal.value}`
})

let abortController: AbortController | null = null

async function start() {
  if (!supportsWebCodecs()) {
    errorMsg.value = '浏览器不支持 WebCodecs，请使用 Chrome 94+ 或 Edge 94+'
    return
  }
  const map = props.mapAreaRef
  if (!map) { errorMsg.value = '地图未就绪'; return }

  errorMsg.value = ''
  exporting.value = true
  abortController = new AbortController()
  const sig = abortController.signal
  const { width, height, ratio } = selectedPreset.value
  const duration = endTime.value - startTime.value

  let compositor: ScreenCompositor | null = null

  try {
    // 加载 assets 元数据（用于 compositor 查找 URL）
    const assetList = await fetchAssets()
    const assetMap = Object.fromEntries(assetList.map(a => [a.id, a]))

    // 若有屏幕媒体，建 compositor 并预加载媒体文件
    if (hasMedia.value) {
      compositor = new ScreenCompositor(width, height, screenObjects.value, ratio, assetMap)
      await compositor.preload()
    }

    // MapArea 切入导出模式：屏幕外指定分辨率，rebuildScene 全量对象
    await map.startExportMode(width, height, mapObjects.value, startTime.value)

    // ── 阶段 1：预热瓦片 ─────────────────────────────────────
    if (prewarm.value) {
      const step = prewarmStep(duration)
      const times: number[] = []
      for (let t = startTime.value; t <= endTime.value + 1e-6; t += step) {
        times.push(Math.min(endTime.value, parseFloat(t.toFixed(3))))
      }
      if (!times.includes(startTime.value)) times.unshift(startTime.value)
      if (!times.includes(endTime.value))   times.push(endTime.value)

      phase.value = 'prewarm'
      phaseTotal.value = times.length
      phaseFrame.value = 0

      for (let i = 0; i < times.length; i++) {
        if (sig.aborted) throw new DOMException('Export cancelled', 'AbortError')
        await map.renderFrameAt(times[i])
        phaseFrame.value = i + 1
      }
    }

    // ── 阶段 2：编码 ─────────────────────────────────────────
    phase.value = 'encoding'
    phaseFrame.value = 0
    phaseTotal.value = frameCount.value

    const blob = await runVideoExport(
      { width, height, fps: fps.value, startTime: startTime.value, endTime: endTime.value, bitrate: BITRATES[qualityKey.value] },
      (t) => map.renderFrameAt(t),
      compositor,
      (p) => {
        if (p.phase === 'flushing') { phase.value = 'flushing' }
        else { phase.value = 'encoding'; phaseFrame.value = p.frame; phaseTotal.value = p.total }
      },
      sig,
    )

    const url = URL.createObjectURL(blob)
    const ts = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')
    resultUrl.value = url
    downloadName.value = `export-${ts}.mp4`
  } catch (e: unknown) {
    if (!(e instanceof DOMException && e.name === 'AbortError')) {
      errorMsg.value = e instanceof Error ? e.message : '导出失败'
    }
  } finally {
    map.stopExportMode()
    compositor?.dispose()
    exporting.value = false
  }
}

function cancel() { abortController?.abort() }

function reset() {
  if (resultUrl.value) URL.revokeObjectURL(resultUrl.value)
  resultUrl.value = ''
  errorMsg.value = ''
  endTime.value = props.totalDuration
}
</script>

<style scoped>
.export-mask {
  position: fixed; inset: 0; background: rgba(0,0,0,.55);
  display: flex; align-items: center; justify-content: center; z-index: 2000;
}
.export-dialog {
  background: #1a2133; border: 1px solid #2d3f5a; border-radius: 8px;
  width: 400px; padding: 20px; display: flex; flex-direction: column; gap: 16px;
}
.export-header { display: flex; align-items: center; justify-content: space-between; }
.export-title { font-size: 15px; font-weight: 600; color: #d7e6ff; }
.close-btn { background: none; border: none; color: #7a9cc0; cursor: pointer; font-size: 14px; padding: 2px 6px; }
.close-btn:hover { color: #d7e6ff; }
.close-btn:disabled { opacity: .4; cursor: default; }

.export-form { display: flex; flex-direction: column; gap: 10px; }
.field-row { display: flex; align-items: center; gap: 12px; }
.field-label { width: 72px; font-size: 12px; color: #7a9cc0; flex-shrink: 0; }
.field-ctrl {
  flex: 1; background: #0d1625; border: 1px solid #2d3f5a; border-radius: 4px;
  color: #d7e6ff; font-size: 12px; padding: 4px 8px; height: 28px;
}
.field-hint { font-size: 11px; color: #4a6a8a; padding-left: 84px; }
.hint-ok  { color: #4adf8a; }
.hint-dim { color: #4a6a8a; }

.toggle-row { align-items: center; }
.toggle-wrap { display: flex; align-items: center; gap: 8px; flex: 1; }
.toggle-input { display: none; }
.toggle-label {
  width: 32px; height: 18px; background: #2d3f5a; border-radius: 9px;
  cursor: pointer; position: relative; flex-shrink: 0; transition: background .2s;
}
.toggle-label::after {
  content: ''; position: absolute; width: 12px; height: 12px;
  background: #7a9cc0; border-radius: 50%; top: 3px; left: 3px;
  transition: transform .2s, background .2s;
}
.toggle-input:checked + .toggle-label { background: #1a5fd1; }
.toggle-input:checked + .toggle-label::after { transform: translateX(14px); background: #fff; }
.toggle-hint { font-size: 11px; color: #4a6a8a; }

.export-error {
  font-size: 12px; color: #ff8f8f; background: rgba(255,80,80,.1);
  border-radius: 4px; padding: 6px 10px;
}
.export-actions { display: flex; gap: 8px; justify-content: flex-end; }
.btn { padding: 6px 16px; border-radius: 4px; border: 1px solid #2d3f5a; background: #0d1625; color: #d7e6ff; font-size: 12px; cursor: pointer; }
.btn:hover { background: #1a2b45; }
.btn.primary { background: #1a5fd1; border-color: #2270e8; }
.btn.primary:hover { background: #2270e8; }
.btn.danger { border-color: #7a2020; color: #ff8f8f; }
.btn.danger:hover { background: #3a1010; }
a.btn { text-decoration: none; }

.progress-area { display: flex; flex-direction: column; gap: 8px; }
.phase-label { font-size: 13px; font-weight: 600; color: #d7e6ff; }
.progress-label { font-size: 12px; color: #7a9cc0; }
.progress-bar-track { height: 6px; background: #0d1625; border-radius: 3px; overflow: hidden; }
.progress-bar-fill { height: 100%; background: #1a5fd1; border-radius: 3px; transition: width .3s; }
.progress-pct { font-size: 12px; color: #4a9eff; text-align: right; }

.done-area { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 12px 0; }
.done-icon { font-size: 32px; color: #4adf8a; }
.done-label { font-size: 14px; color: #d7e6ff; }
</style>
