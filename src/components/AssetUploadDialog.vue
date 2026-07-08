<template>
  <div v-if="visible" class="aud-backdrop" @click.self="$emit('close')">
    <div class="aud-modal">
      <div class="aud-header">
        <span>上传{{ typeLabel }}</span>
        <button class="aud-close" @click="$emit('close')">×</button>
      </div>

      <div class="aud-body">
        <!-- 左：预览区 -->
        <div class="aud-preview">
          <input ref="fileInput" type="file" :accept="acceptTypes" style="display:none" @change="onFileSelect" />

          <template v-if="!file">
            <div class="aud-placeholder">{{ typeIcon }}</div>
            <button class="aud-btn-primary" @click="fileInput!.click()">选择文件</button>
            <div class="aud-hint">{{ acceptHint }}</div>
          </template>

          <template v-else-if="type === 'model'">
            <div ref="canvasWrap" class="aud-canvas-wrap">
              <div v-if="modelLoading" class="aud-loading">加载模型中…</div>
            </div>
            <button class="aud-btn-gray" @click="fileInput!.click()">重新选择</button>
          </template>

          <template v-else-if="type === 'video'">
            <video class="aud-img-preview" :src="imgUrl" controls muted />
            <button class="aud-btn-gray" @click="fileInput!.click()">重新选择</button>
          </template>

          <template v-else-if="type === 'audio'">
            <div class="aud-placeholder">♪</div>
            <audio :src="imgUrl" controls />
            <button class="aud-btn-gray" @click="fileInput!.click()">重新选择</button>
          </template>

          <template v-else>
            <img class="aud-img-preview" :src="imgUrl" />
            <button class="aud-btn-gray" @click="fileInput!.click()">重新选择</button>
          </template>
        </div>

        <!-- 右：表单 -->
        <div class="aud-form">
          <div class="aud-field">
            <label>名称</label>
            <input class="aud-input" v-model="name" placeholder="资产名称" />
          </div>

          <div class="aud-field">
            <label>分组（可选）</label>
            <div class="aud-group-row">
              <select class="aud-select" v-model="group">
                <option value="">不分组</option>
                <option v-for="g in groups" :key="g" :value="g">{{ g }}</option>
                <option value="__new__">+ 新建分组…</option>
              </select>
            </div>
            <input v-if="group === '__new__'" class="aud-input" v-model="newGroup"
              placeholder="输入新分组名称" style="margin-top:6px" />
          </div>

          <template v-if="type === 'model'">
            <div class="aud-calibration-actions">
              <button class="aud-btn-mini" @click="resetCalibration">重置校准</button>
              <button class="aud-btn-mini" @click="resetView">重置视角</button>
            </div>
            <div class="aud-field">
              <label>缩放 <span>{{ scale < 0.01 ? scale.toFixed(4) : scale < 1 ? scale.toFixed(3) : scale.toFixed(2) }}x</span></label>
              <div class="aud-scale-wrap">
                <input type="range" class="aud-slider" v-model.number="scaleLog"
                  min="-3" max="2" step="0.01" @input="onScaleLogInput" />
                <div class="aud-scale-center-mark" title="1x（原始大小）"></div>
              </div>
              <input type="number" class="aud-num" v-model.number="scale"
                min="0.001" step="0.001" @change="onScaleNumInput" />
            </div>
            <div class="aud-field">
              <label>旋转 X {{ rotationX }}°</label>
              <input type="range" class="aud-slider" v-model.number="rotationX"
                min="-180" max="180" step="1" @input="applyTransform" />
            </div>
            <div class="aud-field">
              <label>旋转 Y {{ rotationY }}°</label>
              <input type="range" class="aud-slider" v-model.number="rotationY"
                min="-180" max="180" step="1" @input="applyTransform" />
            </div>
            <div class="aud-field">
              <label>旋转 Z {{ rotationZ }}°</label>
              <input type="range" class="aud-slider" v-model.number="rotationZ"
                min="-180" max="180" step="1" @input="applyTransform" />
            </div>
            <div class="aud-field">
              <label>平移 X</label>
              <input type="range" class="aud-slider" v-model.number="offsetX"
                min="-10" max="10" step="0.1" @input="applyTransform" />
            </div>
            <div class="aud-field">
              <label>平移 Y</label>
              <input type="range" class="aud-slider" v-model.number="offsetY"
                min="-10" max="10" step="0.1" @input="applyTransform" />
            </div>
            <div class="aud-field">
              <label>平移 Z</label>
              <input type="range" class="aud-slider" v-model.number="offsetZ"
                min="-10" max="10" step="0.1" @input="applyTransform" />
            </div>
          </template>

          <div class="aud-actions">
            <button class="aud-btn-gray" @click="$emit('close')">取消</button>
            <button class="aud-btn-primary" :disabled="!file || uploading" @click="doUpload">
              {{ uploading ? '上传中…' : '上传' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onUnmounted } from 'vue'
import { ThreePreview } from '../lib/three/ThreePreview'
import { uploadAsset, fetchGroups, type Asset, type AssetType } from '../api/assets'

const props = defineProps<{ visible: boolean; type: AssetType }>()
const emit = defineEmits<{ close: []; uploaded: [asset: Asset] }>()

const acceptTypes = computed(() => {
  if (props.type === 'model') return '.glb,.gltf'
  if (props.type === 'audio') return '.mp3,.wav,.ogg'
  if (props.type === 'video') return '.mp4,.webm,.mov'
  return '.png,.jpg,.jpeg,.webp,.svg'
})

const acceptHint = computed(() => {
  if (props.type === 'model') return '.glb / .gltf'
  if (props.type === 'audio') return '.mp3 / .wav / .ogg'
  if (props.type === 'video') return '.mp4 / .webm / .mov'
  return '.png / .jpg / .webp / .svg'
})

const typeLabel = computed(() => {
  const map: Record<AssetType, string> = {
    model: '3D 模型',
    icon: '图标',
    image: '图片',
    audio: '音频',
    video: '视频',
  }
  return map[props.type]
})

const typeIcon = computed(() => {
  const map: Record<AssetType, string> = {
    model: '📦',
    icon: '🖼',
    image: '🖼',
    audio: '♪',
    video: '▶',
  }
  return map[props.type]
})

// ── 文件 / 预览 ───────────────────────────────────────────
const fileInput   = ref<HTMLInputElement>()
const canvasWrap  = ref<HTMLDivElement>()
const file        = ref<File | null>(null)
const imgUrl      = ref('')
const modelLoading = ref(false)
let preview: ThreePreview | null = null
let modelObjectUrl: string | null = null

// ── 表单 ──────────────────────────────────────────────────
const name     = ref('')
const group    = ref('')
const newGroup = ref('')
const groups   = ref<string[]>([])
const scale    = ref(1.0)
const scaleLog = ref(0)    // log10(scale)

function onScaleLogInput() {
  scale.value = parseFloat(Math.pow(10, scaleLog.value).toFixed(4))
  applyTransform()
}
function onScaleNumInput() {
  if (scale.value <= 0) scale.value = 0.001
  scaleLog.value = Math.log10(scale.value)
  applyTransform()
}

const rotationX = ref(0)
const rotationY = ref(0)
const rotationZ = ref(0)
const offsetX = ref(0)
const offsetY = ref(0)
const offsetZ = ref(0)
const uploading = ref(false)

// 打开时加载分组列表
watch(() => props.visible, async (v) => {
  if (v) {
    groups.value = await fetchGroups(props.type).catch(() => [])
  } else {
    reset()
  }
})

async function onFileSelect(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (!f) return
  file.value = f
  name.value = f.name.replace(/\.[^.]+$/, '')

  if (props.type === 'model') {
    await nextTick()
    await initPreview()
  } else {
    if (imgUrl.value) URL.revokeObjectURL(imgUrl.value)
    imgUrl.value = URL.createObjectURL(f)
  }
}

async function initPreview() {
  if (!canvasWrap.value || !file.value) return
  disposePreview()
  modelLoading.value = true
  try {
    preview = new ThreePreview(canvasWrap.value)
    if (modelObjectUrl) URL.revokeObjectURL(modelObjectUrl)
    modelObjectUrl = URL.createObjectURL(file.value)
    await preview.loadModel(modelObjectUrl)
    applyTransform()
  } catch (err) {
    console.error('[AssetUploadDialog] 模型加载失败', err)
  } finally {
    modelLoading.value = false
  }
}

function applyTransform() {
  preview?.setTransform({
    scale: scale.value,
    rotationX: rotationX.value,
    rotationY: rotationY.value,
    rotationZ: rotationZ.value,
    offsetX: offsetX.value,
    offsetY: offsetY.value,
    offsetZ: offsetZ.value,
  })
}

function disposePreview() {
  preview?.dispose()
  preview = null
  if (modelObjectUrl) { URL.revokeObjectURL(modelObjectUrl); modelObjectUrl = null }
}

function resetCalibration() {
  scale.value    = 1
  scaleLog.value = 0
  rotationX.value = 0
  rotationY.value = 0
  rotationZ.value = 0
  offsetX.value = 0
  offsetY.value = 0
  offsetZ.value = 0
  applyTransform()
}

function resetView() {
  preview?.resetView()
}

// ── 上传 ──────────────────────────────────────────────────
async function doUpload() {
  if (!file.value) return
  uploading.value = true
  try {
    const finalGroup = group.value === '__new__' ? newGroup.value.trim() : group.value

    let thumbnail: Blob | undefined
    if (props.type === 'model' && preview) {
      const dataUrl = preview.getSnapshot()
      const res = await fetch(dataUrl)
      thumbnail = await res.blob()
    } else if (props.type === 'icon') {
      thumbnail = file.value
    }

    const asset = await uploadAsset(file.value, props.type, {
      name: name.value.trim() || file.value.name,
      group: finalGroup || undefined,
      thumbnail,
      scale: scale.value,
      rotationX: rotationX.value,
      rotationY: rotationY.value,
      rotationZ: rotationZ.value,
      offsetX: offsetX.value,
      offsetY: offsetY.value,
      offsetZ: offsetZ.value,
    })
    emit('uploaded', asset)
    emit('close')
  } catch (err) {
    alert('上传失败：' + (err as Error).message)
  } finally {
    uploading.value = false
  }
}

function reset() {
  disposePreview()
  file.value = null
  name.value = ''
  group.value = ''
  newGroup.value = ''
  scale.value    = 1.0
  scaleLog.value = 0
  rotationX.value = 0
  rotationY.value = 0
  rotationZ.value = 0
  offsetX.value = 0
  offsetY.value = 0
  offsetZ.value = 0
  if (imgUrl.value) { URL.revokeObjectURL(imgUrl.value); imgUrl.value = '' }
  if (fileInput.value) fileInput.value.value = ''
}

onUnmounted(() => {
  disposePreview()
  if (imgUrl.value) URL.revokeObjectURL(imgUrl.value)
})
</script>

<style scoped>
.aud-backdrop {
  position: fixed; inset: 0;
  background: rgba(0,0,0,0.75);
  z-index: 9000;
  display: flex; align-items: center; justify-content: center;
}
.aud-modal {
  width: 720px; max-width: 92vw; height: 480px;
  background: #1a2235; border-radius: 8px;
  box-shadow: 0 12px 40px rgba(0,0,0,0.6);
  display: flex; flex-direction: column; overflow: hidden;
}
.aud-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 18px;
  border-bottom: 1px solid rgba(255,255,255,0.08);
  font-size: 14px; font-weight: 600; color: #e0e0e0; flex-shrink: 0;
}
.aud-close {
  background: none; border: none; color: #888;
  font-size: 20px; cursor: pointer; line-height: 1; padding: 0 4px;
}
.aud-close:hover { color: #fff; }
.aud-body { display: flex; flex: 1; overflow: hidden; }

.aud-preview {
  flex: 1; background: #0d1525;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 12px; padding: 16px; overflow: hidden; position: relative;
}
.aud-placeholder { font-size: 56px; opacity: 0.15; }
.aud-hint { font-size: 11px; color: #555; }
.aud-canvas-wrap {
  width: 100%; height: calc(100% - 40px);
  position: relative;
}
.aud-canvas-wrap :deep(canvas) { width: 100% !important; height: 100% !important; }
.aud-loading {
  position: absolute; inset: 0;
  display: flex; align-items: center; justify-content: center;
  color: #666; font-size: 13px;
}
.aud-img-preview {
  max-width: 100%; max-height: calc(100% - 40px);
  object-fit: contain; border-radius: 4px;
}

.aud-form {
  width: 240px; flex-shrink: 0;
  padding: 14px 16px;
  display: flex; flex-direction: column; gap: 10px;
  border-left: 1px solid rgba(255,255,255,0.07);
  overflow-y: auto;
}
.aud-field { display: flex; flex-direction: column; gap: 4px; }
.aud-field label { font-size: 11px; color: #777; }
.aud-input, .aud-select {
  padding: 6px 9px;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 4px; color: #ddd; font-size: 12px; outline: none;
}
.aud-input:focus, .aud-select:focus { border-color: rgba(74,158,255,0.5); }
.aud-select option { background: #1a2235; }
.aud-group-row { display: flex; gap: 6px; }
.aud-group-row .aud-select { flex: 1; }
.aud-slider { width: 100%; accent-color: #4a9eff; }

.aud-scale-wrap {
  position: relative; display: flex; align-items: center;
}
.aud-scale-wrap .aud-slider { flex: 1; }
.aud-scale-center-mark {
  position: absolute;
  left: calc(60% - 1px);
  top: 50%; transform: translateY(-50%);
  width: 2px; height: 10px;
  background: rgba(74,158,255,0.6);
  border-radius: 1px; pointer-events: none;
}
.aud-scale-center-mark::after {
  content: '1x';
  position: absolute;
  top: 12px; left: 50%; transform: translateX(-50%);
  font-size: 9px; color: rgba(74,158,255,0.7); white-space: nowrap;
}
.aud-num {
  width: 100%; margin-top: 4px; padding: 4px 6px;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 4px; color: #ddd; font-size: 12px; outline: none;
  box-sizing: border-box;
}
.aud-num:focus { border-color: rgba(74,158,255,0.5); }
.aud-calibration-actions { display: flex; gap: 6px; }
.aud-btn-mini {
  flex: 1; padding: 5px 6px;
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 4px;
  background: rgba(255,255,255,0.06);
  color: #bbb;
  font-size: 11px;
  cursor: pointer;
}
.aud-btn-mini:hover { border-color: rgba(74,158,255,0.45); color: #fff; }
.aud-actions { display: flex; gap: 8px; margin-top: auto; padding-top: 4px; }
.aud-btn-primary, .aud-btn-gray {
  flex: 1; padding: 8px; border: none;
  border-radius: 5px; font-size: 12px; cursor: pointer;
}
.aud-btn-primary { background: #4a9eff; color: #fff; }
.aud-btn-primary:hover:not(:disabled) { background: #3a8eef; }
.aud-btn-primary:disabled { opacity: 0.4; cursor: not-allowed; }
.aud-btn-gray { background: rgba(255,255,255,0.08); color: #bbb; }
.aud-btn-gray:hover { background: rgba(255,255,255,0.13); color: #fff; }
</style>
