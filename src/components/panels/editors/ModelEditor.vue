<template>
  <div class="comp-editor">
    <!-- 已选资产预览 -->
    <div v-if="comp.assetId" class="asset-preview">
      <img v-if="thumbUrl" :src="thumbUrl" class="asset-thumb" />
      <span v-else class="asset-thumb-icon">📦</span>
      <div class="asset-info">
        <div class="asset-name">{{ assetName || comp.assetId }}</div>
        <button class="btn-change" @click="pickerOpen = true">更换</button>
      </div>
    </div>
    <div v-else class="asset-empty">
      <button class="btn-pick" @click="pickerOpen = true">📦 选择模型资产</button>
    </div>

    <div class="field-row">
      <label class="field-label">缩放</label>
      <input type="number" class="field-input" min="0.01" step="0.1" :value="comp.scale ?? 1"
        @change="emit('update', { scale: num($event) })" />
    </div>

    <div class="section-title">旋转（°）</div>
    <div class="field-row">
      <label class="field-label">X 俯仰</label>
      <input type="number" class="field-input" step="5" :value="comp.rotationX ?? 0"
        @change="emit('update', { rotationX: num($event) })" />
    </div>
    <div class="field-row">
      <label class="field-label">Y 偏转</label>
      <input type="number" class="field-input" step="5" :value="comp.rotationY ?? 0"
        @change="emit('update', { rotationY: num($event) })" />
    </div>
    <div class="field-row">
      <label class="field-label">Z 朝向</label>
      <input type="number" class="field-input" step="5" :value="comp.rotationZ ?? 0"
        @change="emit('update', { rotationZ: num($event) })" />
    </div>

    <div class="section-title">偏移（m）</div>
    <div class="field-row">
      <label class="field-label">横向 X</label>
      <input type="number" class="field-input" step="10" :value="comp.offsetX ?? 0"
        @change="emit('update', { offsetX: num($event) })" />
    </div>
    <div class="field-row">
      <label class="field-label">纵向 Y</label>
      <input type="number" class="field-input" step="10" :value="comp.offsetY ?? 0"
        @change="emit('update', { offsetY: num($event) })" />
    </div>
    <div class="field-row">
      <label class="field-label">高度 Z</label>
      <input type="number" class="field-input" step="10" :value="comp.offsetZ ?? 0"
        @change="emit('update', { offsetZ: num($event) })" />
    </div>

    <div class="field-row">
      <label class="field-label">亮度</label>
      <input type="range" class="field-range" min="0" max="3" step="0.05"
        :value="comp.brightness ?? 1"
        @input="emit('update', { brightness: num($event) })" />
      <span class="field-val">{{ Math.round((comp.brightness ?? 1) * 100) }}%</span>
    </div>

    <div class="field-row">
      <label class="field-label">透明度</label>
      <input type="range" class="field-range" min="0" max="1" step="0.05"
        :value="comp.opacity ?? 1"
        @input="emit('update', { opacity: num($event) })" />
      <span class="field-val">{{ Math.round((comp.opacity ?? 1) * 100) }}%</span>
    </div>

    <div class="field-row">
      <label class="field-label">叠加色</label>
      <div class="color-row">
        <span v-if="!comp.color" class="native-badge">原色</span>
        <ColorPicker v-else :model-value="comp.color" @update:model-value="emit('update', { color: $event })" />
        <button v-if="!comp.color" class="btn-add-color"
          @click="emit('update', { color: '#ffffff' })">＋ 叠色</button>
        <button v-else class="btn-clear-color" title="移除叠加色，恢复原始贴图"
          @click="emit('update', { color: undefined })">✕ 原色</button>
      </div>
    </div>

    <div v-if="comp.color" class="field-row">
      <label class="field-label">混合模式</label>
      <select class="field-select" :value="comp.colorBlendMode ?? 'highlight'"
        @change="emit('update', { colorBlendMode: ($event.target as HTMLSelectElement).value as any })">
        <option value="highlight">高亮（乘法）</option>
        <option value="mix">混合</option>
        <option value="replace">替换</option>
      </select>
    </div>

    <div v-if="comp.color && comp.colorBlendMode === 'mix'" class="field-row">
      <label class="field-label">混合量</label>
      <input type="range" class="field-range" min="0" max="1" step="0.05"
        :value="comp.colorBlendAmount ?? 0.5"
        @input="emit('update', { colorBlendAmount: num($event) })" />
      <span class="field-val">{{ Math.round((comp.colorBlendAmount ?? 0.5) * 100) }}%</span>
    </div>
  </div>

  <AssetBrowser
    :visible="pickerOpen"
    mode="pick"
    pick-type="model"
    @close="pickerOpen = false"
    @select="onSelect"
  />
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import type { ModelComponent } from '../../../types/project'
import AssetBrowser from '../../AssetBrowser.vue'
import ColorPicker from './ColorPicker.vue'
import { fetchAssets, type Asset } from '../../../api/assets'

const props = defineProps<{ comp: ModelComponent }>()
const emit = defineEmits<{ update: [patch: Partial<ModelComponent>] }>()

const pickerOpen = ref(false)
const thumbUrl   = ref('')
const assetName  = ref('')

onMounted(async () => {
  if (!props.comp.assetId) return
  try {
    const list = await fetchAssets('model')
    const a = list.find(x => x.id === props.comp.assetId)
    if (a) { thumbUrl.value = a.thumbnail ?? ''; assetName.value = a.name }
  } catch {}
})

function onSelect(item: Asset | { id: string; name: string; thumbnail?: string }) {
  const asset = item as Asset
  thumbUrl.value  = asset.thumbnail ?? ''
  assetName.value = asset.name
  emit('update', {
    assetId: asset.id,
    scale: asset.scale ?? 1,
    rotationX: asset.rotationX ?? 0,
    rotationY: asset.rotationY ?? asset.rotation ?? 0,
    rotationZ: asset.rotationZ ?? 0,
    offsetX: asset.offsetX ?? 0,
    offsetY: asset.offsetY ?? 0,
    offsetZ: asset.offsetZ ?? 0,
  })
}

function num(e: Event) { return Number((e.target as HTMLInputElement).value) }
</script>

<style scoped>
.asset-preview {
  display: flex; align-items: center; gap: 10px;
  padding: 8px; background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.1); border-radius: 6px; margin-bottom: 8px;
}
.asset-thumb {
  width: 48px; height: 48px; object-fit: cover;
  border-radius: 4px; background: #0d1525; flex-shrink: 0;
}
.asset-thumb-icon { font-size: 32px; width: 48px; text-align: center; flex-shrink: 0; }
.asset-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.asset-name { font-size: 12px; color: #ccc; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.btn-change {
  padding: 3px 8px; font-size: 11px; border: none; border-radius: 3px;
  background: rgba(255,255,255,0.08); color: #aaa; cursor: pointer; align-self: flex-start;
}
.btn-change:hover { background: rgba(255,255,255,0.14); color: #fff; }
.asset-empty { margin-bottom: 8px; }
.btn-pick {
  width: 100%; padding: 8px; border: 1px dashed rgba(255,255,255,0.2);
  border-radius: 6px; background: none; color: #888; font-size: 12px; cursor: pointer;
}
.btn-pick:hover { border-color: #4a9eff; color: #4a9eff; }
.field-row { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.color-row { flex: 1; display: flex; align-items: center; gap: 6px; }
.native-badge {
  font-size: 11px; color: #888; background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.1); border-radius: 3px; padding: 2px 7px;
}
.btn-add-color {
  font-size: 11px; color: #4a9eff; background: none;
  border: 1px dashed rgba(74,158,255,0.35); border-radius: 3px;
  padding: 2px 7px; cursor: pointer;
}
.btn-add-color:hover { background: rgba(74,158,255,0.08); }
.btn-clear-color {
  font-size: 11px; color: #888; background: none;
  border: 1px solid rgba(255,255,255,0.1); border-radius: 3px;
  padding: 2px 7px; cursor: pointer; white-space: nowrap;
}
.btn-clear-color:hover { color: #e74c3c; border-color: rgba(231,76,60,0.4); }
.section-title { margin: 10px 0 6px; color: rgba(255,255,255,0.38); font-size: 11px; font-weight: 600; }
.field-label { font-size: 11px; color: #777; width: 60px; flex-shrink: 0; }
.field-input {
  flex: 1; padding: 5px 8px;
  background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1);
  border-radius: 4px; color: #ddd; font-size: 12px; outline: none;
}
.field-range { flex: 1; accent-color: #4a9eff; }
.field-val { font-size: 11px; color: #666; width: 32px; text-align: right; flex-shrink: 0; }
.field-select {
  flex: 1; padding: 5px 8px;
  background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1);
  border-radius: 4px; color: #ddd; font-size: 12px; outline: none;
}
</style>
