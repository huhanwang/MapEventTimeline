<template>
  <div v-if="visible && asset" class="aed-backdrop" @click.self="$emit('close')">
    <div class="aed-modal">
      <div class="aed-header">
        <span>编辑资产</span>
        <button class="aed-close" @click="$emit('close')">×</button>
      </div>

      <div class="aed-body">
        <!-- 左：预览 -->
        <div class="aed-preview">
          <template v-if="asset.type === 'model'">
            <div ref="canvasWrap" class="aed-canvas-wrap">
              <div v-if="modelLoading" class="aed-loading">加载模型中…</div>
            </div>
            <div class="aed-preview-actions">
              <button class="aed-btn-mini" @click="resetView">重置视角</button>
              <button class="aed-btn-mini" @click="resetCalibration">重置校准</button>
            </div>
          </template>
          <template v-else-if="asset.type === 'video'">
            <video class="aed-media-preview" :src="asset.url" controls muted />
          </template>
          <template v-else-if="asset.type === 'audio'">
            <div class="aed-audio-icon">♪</div>
            <audio :src="asset.url" controls />
          </template>
          <template v-else>
            <img class="aed-media-preview" :src="asset.url" />
          </template>
        </div>

        <!-- 右：表单 -->
        <div class="aed-form">
          <div class="aed-field">
            <label>名称</label>
            <input class="aed-input" v-model="name" />
          </div>

          <div class="aed-field">
            <label>分组</label>
            <select class="aed-select" v-model="group">
              <option value="">不分组</option>
              <option v-for="g in groups" :key="g" :value="g">{{ g }}</option>
              <option value="__new__">+ 新建分组…</option>
            </select>
            <input v-if="group === '__new__'" class="aed-input" v-model="newGroup"
              placeholder="输入新分组名称" style="margin-top:5px" />
          </div>

          <div class="aed-field">
            <label>备注</label>
            <textarea class="aed-textarea" v-model="description" rows="2" placeholder="可选描述…" />
          </div>

          <!-- 模型校准 -->
          <template v-if="asset.type === 'model'">
            <div class="aed-section-title">模型校准</div>

            <div class="aed-field">
              <label>
                缩放
                <span class="aed-val">{{ scaleDisplay }}</span>
              </label>
              <div class="aed-scale-wrap">
                <input type="range" class="aed-slider" v-model.number="scaleLog"
                  min="-3" max="2" step="0.01" @input="onScaleLogInput" />
                <div class="aed-scale-center-mark" title="1x（原始大小）"></div>
              </div>
              <input type="number" class="aed-num" v-model.number="scale"
                min="0.001" step="0.001" @change="onScaleNumInput" style="margin-top:4px;width:100%;" />
            </div>

            <div class="aed-field">
              <label>旋转 X&nbsp;<span class="aed-val">{{ rotationX }}°</span></label>
              <input type="range" class="aed-slider" v-model.number="rotationX"
                min="-180" max="180" step="1" @input="applyTransform" />
            </div>
            <div class="aed-field">
              <label>旋转 Y&nbsp;<span class="aed-val">{{ rotationY }}°</span></label>
              <input type="range" class="aed-slider" v-model.number="rotationY"
                min="-180" max="180" step="1" @input="applyTransform" />
            </div>
            <div class="aed-field">
              <label>旋转 Z&nbsp;<span class="aed-val">{{ rotationZ }}°</span></label>
              <input type="range" class="aed-slider" v-model.number="rotationZ"
                min="-180" max="180" step="1" @input="applyTransform" />
            </div>
            <div class="aed-field">
              <label>平移 X&nbsp;<span class="aed-val">{{ offsetX.toFixed(2) }}</span></label>
              <input type="range" class="aed-slider" v-model.number="offsetX"
                min="-20" max="20" step="0.01" @input="applyTransform" />
            </div>
            <div class="aed-field">
              <label>平移 Y&nbsp;<span class="aed-val">{{ offsetY.toFixed(2) }}</span></label>
              <input type="range" class="aed-slider" v-model.number="offsetY"
                min="-20" max="20" step="0.01" @input="applyTransform" />
            </div>
            <div class="aed-field">
              <label>平移 Z&nbsp;<span class="aed-val">{{ offsetZ.toFixed(2) }}</span></label>
              <input type="range" class="aed-slider" v-model.number="offsetZ"
                min="-20" max="20" step="0.01" @input="applyTransform" />
            </div>
          </template>

          <div class="aed-actions">
            <button class="aed-btn-gray" @click="$emit('close')">取消</button>
            <button class="aed-btn-primary" :disabled="saving" @click="save">
              {{ saving ? '保存中…' : '保存' }}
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
import { updateAsset, fetchGroups, type Asset } from '../api/assets'

const props = defineProps<{ visible: boolean; asset: Asset | null }>()
const emit  = defineEmits<{ close: []; updated: [asset: Asset] }>()

const canvasWrap   = ref<HTMLDivElement>()
const modelLoading = ref(false)
const capturing    = ref(false)
const saving       = ref(false)

const name        = ref('')
const group       = ref('')
const newGroup    = ref('')
const description = ref('')
const groups      = ref<string[]>([])

const scale     = ref(1)
const scaleLog  = ref(0)   // log10(scale)，slider 绑定此值，范围 -3~2

const scaleDisplay = computed(() => {
  const s = scale.value
  return s < 0.01 ? s.toFixed(4) + 'x' : s < 1 ? s.toFixed(3) + 'x' : s.toFixed(2) + 'x'
})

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
const offsetX   = ref(0)
const offsetY   = ref(0)
const offsetZ   = ref(0)

let preview: ThreePreview | null = null
// 每个 assetId 保存上次离开时的相机状态
const cameraStates = new Map<string, { pos: [number,number,number]; target: [number,number,number] }>()

watch(() => props.visible, async (v) => {
  if (v && props.asset) {
    await open()
  } else {
    saveAndDispose()
  }
})

async function open() {
  const a = props.asset!
  name.value        = a.name
  description.value = (a as any).description ?? ''
  scale.value       = a.scale     ?? 1
  scaleLog.value    = Math.log10(Math.max(scale.value, 0.0001))
  rotationX.value   = a.rotationX ?? 0
  rotationY.value   = a.rotationY ?? 0
  rotationZ.value   = a.rotationZ ?? 0
  offsetX.value     = a.offsetX   ?? 0
  offsetY.value     = a.offsetY   ?? 0
  offsetZ.value     = a.offsetZ   ?? 0
  newGroup.value    = ''

  // 先加载分组列表，再设 group.value，避免 <select> 找不到匹配项回退到空值
  groups.value = await fetchGroups(a.type).catch(() => [])
  group.value  = a.group ?? ''

  if (a.type === 'model') {
    await nextTick()
    await initPreview(a.url, a.id)
  }
}

async function initPreview(url: string, assetId: string) {
  saveAndDispose()
  if (!canvasWrap.value) return
  modelLoading.value = true
  try {
    preview = new ThreePreview(canvasWrap.value)
    await preview.loadModel(url)
    applyTransform()
    // 恢复上次离开时的相机视角（同一资产）
    const saved = cameraStates.get(assetId)
    if (saved) preview.setCameraState(saved)
  } catch (e) {
    console.error('[AssetEditDialog] 模型加载失败', e)
  } finally {
    modelLoading.value = false
  }
}

function saveAndDispose() {
  if (preview && props.asset) {
    cameraStates.set(props.asset.id, preview.getCameraState())
  }
  preview?.dispose()
  preview = null
}

function applyTransform() {
  preview?.setTransform({
    scale:     scale.value,
    rotationX: rotationX.value,
    rotationY: rotationY.value,
    rotationZ: rotationZ.value,
    offsetX:   offsetX.value,
    offsetY:   offsetY.value,
    offsetZ:   offsetZ.value,
  })
}

function resetCalibration() {
  scale.value     = 1
  scaleLog.value  = 0
  rotationX.value = 0
  rotationY.value = 0
  rotationZ.value = 0
  offsetX.value   = 0
  offsetY.value   = 0
  offsetZ.value   = 0
  applyTransform()
}

function resetView() { preview?.resetView() }


async function save() {
  if (!props.asset) return
  saving.value = true
  try {
    const finalGroup = group.value === '__new__' ? newGroup.value.trim() : group.value

    const patch: Parameters<typeof updateAsset>[1] = {
      name:        name.value.trim() || props.asset.name,
      group:       finalGroup,
      description: description.value,
    }

    if (props.asset.type === 'model') {
      patch.scale     = scale.value
      patch.rotationX = rotationX.value
      patch.rotationY = rotationY.value
      patch.rotationZ = rotationZ.value
      patch.offsetX   = offsetX.value
      patch.offsetY   = offsetY.value
      patch.offsetZ   = offsetZ.value
    }

    const updated = await updateAsset(props.asset.id, patch)

    // 模型保存时自动截图更新缩略图
    if (props.asset.type === 'model' && preview) {
      try {
        const dataUrl = preview.getSnapshot()
        const blob    = await fetch(dataUrl).then(r => r.blob())
        const form    = new FormData()
        form.append('thumbnail', blob, 'thumb.png')
        const res = await fetch(`/api/assets/${props.asset.id}/thumbnail`, { method: 'PUT', body: form })
        if (res.ok) {
          const refreshed = await res.json()
          emit('updated', refreshed)
        } else {
          emit('updated', updated)
        }
      } catch {
        emit('updated', updated)
      }
    } else {
      emit('updated', updated)
    }

    emit('close')
  } catch {
    alert('保存失败')
  } finally {
    saving.value = false
  }
}

onUnmounted(saveAndDispose)
</script>

<style scoped>
.aed-backdrop {
  position: fixed; inset: 0;
  background: rgba(0,0,0,0.75);
  z-index: 9200;
  display: flex; align-items: center; justify-content: center;
}
.aed-modal {
  width: min(94vw, 820px); height: min(88vh, 560px);
  background: #1a2235; border-radius: 8px;
  box-shadow: 0 12px 40px rgba(0,0,0,0.6);
  display: flex; flex-direction: column; overflow: hidden;
}
.aed-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 11px 16px;
  border-bottom: 1px solid rgba(255,255,255,0.08);
  font-size: 14px; font-weight: 600; color: #e0e0e0; flex-shrink: 0;
}
.aed-close {
  background: none; border: none; color: #888;
  font-size: 20px; cursor: pointer; line-height: 1; padding: 0 4px;
}
.aed-close:hover { color: #fff; }

.aed-body { display: flex; flex: 1; overflow: hidden; }

/* 左：预览区 */
.aed-preview {
  flex: 1; background: #0d1525;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; padding: 12px; overflow: hidden;
}
.aed-canvas-wrap {
  flex: 1; width: 100%; position: relative;
}
.aed-canvas-wrap :deep(canvas) { width: 100% !important; height: 100% !important; }
.aed-loading {
  position: absolute; inset: 0;
  display: flex; align-items: center; justify-content: center;
  color: #666; font-size: 13px;
}
.aed-preview-actions {
  display: flex; gap: 6px; flex-shrink: 0; width: 100%;
}
.aed-media-preview {
  max-width: 100%; max-height: calc(100% - 10px);
  object-fit: contain; border-radius: 4px;
}
.aed-audio-icon { font-size: 52px; opacity: 0.15; }

/* 右：表单 */
.aed-form {
  width: 260px; flex-shrink: 0;
  padding: 14px 16px;
  display: flex; flex-direction: column; gap: 8px;
  border-left: 1px solid rgba(255,255,255,0.07);
  overflow-y: auto;
}
.aed-section-title {
  font-size: 11px; font-weight: 600; color: #5a7aab;
  text-transform: uppercase; letter-spacing: 0.06em;
  margin-top: 4px; padding-top: 8px;
  border-top: 1px solid rgba(255,255,255,0.07);
}
.aed-field { display: flex; flex-direction: column; gap: 3px; }
.aed-field label {
  font-size: 11px; color: #777;
  display: flex; align-items: center; justify-content: space-between;
}
.aed-val { color: #aaa; font-variant-numeric: tabular-nums; }

.aed-input, .aed-select, .aed-textarea {
  padding: 6px 9px;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 4px; color: #ddd; font-size: 12px; outline: none;
  font-family: inherit;
}
.aed-input:focus, .aed-select:focus, .aed-textarea:focus {
  border-color: rgba(74,158,255,0.5);
}
.aed-select option { background: #1a2235; }
.aed-textarea { resize: vertical; min-height: 42px; }

.aed-slider-row {
  display: flex; gap: 6px; align-items: center;
}
.aed-slider { flex: 1; accent-color: #4a9eff; width: 100%; }
.aed-num {
  padding: 4px 6px; text-align: right;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 4px; color: #ddd; font-size: 12px; outline: none;
  box-sizing: border-box;
}
.aed-num:focus { border-color: rgba(74,158,255,0.5); }

/* 对数缩放滑块：中间刻度线 */
.aed-scale-wrap {
  position: relative; display: flex; align-items: center;
}
.aed-scale-wrap .aed-slider { flex: 1; }
.aed-scale-center-mark {
  position: absolute;
  /* 0 在 -3~2 范围内的位置 = 3/5 = 60% */
  left: calc(60% - 1px);
  top: 50%; transform: translateY(-50%);
  width: 2px; height: 10px;
  background: rgba(74,158,255,0.6);
  border-radius: 1px;
  pointer-events: none;
}
.aed-scale-center-mark::after {
  content: '1x';
  position: absolute;
  top: 12px; left: 50%; transform: translateX(-50%);
  font-size: 9px; color: rgba(74,158,255,0.7);
  white-space: nowrap;
}

.aed-btn-mini {
  flex: 1; padding: 5px 6px;
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 4px;
  background: rgba(255,255,255,0.05);
  color: #bbb; font-size: 11px; cursor: pointer;
}
.aed-btn-mini:hover:not(:disabled) { border-color: rgba(74,158,255,0.45); color: #fff; }
.aed-btn-mini:disabled { opacity: 0.4; cursor: not-allowed; }

.aed-actions { display: flex; gap: 8px; margin-top: auto; padding-top: 6px; }
.aed-btn-primary, .aed-btn-gray {
  flex: 1; padding: 8px; border: none;
  border-radius: 5px; font-size: 12px; cursor: pointer;
}
.aed-btn-primary { background: #4a9eff; color: #fff; }
.aed-btn-primary:hover:not(:disabled) { background: #3a8eef; }
.aed-btn-primary:disabled { opacity: 0.4; cursor: not-allowed; }
.aed-btn-gray { background: rgba(255,255,255,0.08); color: #bbb; }
.aed-btn-gray:hover { background: rgba(255,255,255,0.13); color: #fff; }
</style>
