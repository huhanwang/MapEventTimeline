<template>
  <div class="comp-editor">
    <!-- 已选资产预览 -->
    <div v-if="comp.assetId" class="asset-preview">
      <img v-if="thumbUrl" :src="thumbUrl" class="asset-thumb" />
      <span v-else class="asset-thumb-icon">🖼</span>
      <div class="asset-info">
        <div class="asset-name">{{ assetName || comp.assetId }}</div>
        <button class="btn-change" @click="pickerOpen = true">更换</button>
      </div>
    </div>
    <div v-else class="asset-empty">
      <button class="btn-pick" @click="pickerOpen = true">🖼 选择图标资产</button>
    </div>

    <div class="field-row">
      <label class="field-label">宽度（px）</label>
      <input type="number" class="field-input" min="8" :value="comp.width ?? 32"
        @change="emit('update', { width: num($event) })" />
    </div>
    <div class="field-row">
      <label class="field-label">高度（px）</label>
      <input type="number" class="field-input" min="8" :value="comp.height ?? 32"
        @change="emit('update', { height: num($event) })" />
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
      <ColorPicker :model-value="comp.color" @update:model-value="emit('update', { color: $event })" />
    </div>
    <div class="field-row">
      <label class="field-label">显示策略</label>
      <select class="field-input" :value="comp.visibilityMode ?? 'fixed'" @change="emit('update', visibilityPreset(($event.target as HTMLSelectElement).value))">
        <option value="fixed">固定大小</option>
        <option value="scale">距离缩放</option>
        <option value="fade">缩放淡出</option>
        <option value="hide">远距隐藏</option>
      </select>
    </div>
    <template v-if="(comp.visibilityMode ?? 'fixed') !== 'fixed'">
      <div class="field-row">
        <label class="field-label">近距</label>
        <input type="number" class="field-input" min="0" step="1000" :value="comp.nearDistance ?? 50000"
          @change="emit('update', { nearDistance: num($event) })" />
      </div>
      <div class="field-row">
        <label class="field-label">远距</label>
        <input type="number" class="field-input" min="1000" step="10000" :value="comp.farDistance ?? 550000"
          @change="emit('update', { farDistance: num($event) })" />
      </div>
      <div class="field-row">
        <label class="field-label">远缩放</label>
        <input type="number" class="field-input" min="0.05" max="1" step="0.05" :value="comp.farScale ?? 0.45"
          @change="emit('update', { farScale: num($event) })" />
      </div>
    </template>
  </div>

  <AssetBrowser
    :visible="pickerOpen"
    mode="pick"
    pick-type="icon"
    @close="pickerOpen = false"
    @select="onSelect"
  />
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import type { IconComponent } from '../../../types/project'
import AssetBrowser from '../../AssetBrowser.vue'
import ColorPicker from './ColorPicker.vue'
import { fetchAssets, type Asset } from '../../../api/assets'

const props = defineProps<{ comp: IconComponent }>()
const emit = defineEmits<{ update: [patch: Partial<IconComponent>] }>()

const pickerOpen = ref(false)
const thumbUrl   = ref('')
const assetName  = ref('')

onMounted(async () => {
  if (!props.comp.assetId) return
  try {
    const list = await fetchAssets('icon')
    const a = list.find(x => x.id === props.comp.assetId)
    if (a) { thumbUrl.value = a.thumbnail ?? ''; assetName.value = a.name }
  } catch {}
})

function onSelect(item: Asset | { id: string; name: string; thumbnail?: string }) {
  const asset = item as Asset
  thumbUrl.value  = asset.thumbnail ?? ''
  assetName.value = asset.name
  emit('update', { assetId: asset.id })
}

function num(e: Event) { return Number((e.target as HTMLInputElement).value) }

function visibilityPreset(mode: string): Partial<IconComponent> {
  if (mode === 'fixed') return { visibilityMode: 'fixed' }
  if (mode === 'scale') return { visibilityMode: 'scale', nearDistance: 50000, farDistance: 650000, farScale: 0.45, fadeOut: false }
  if (mode === 'fade') return { visibilityMode: 'fade', nearDistance: 50000, farDistance: 650000, farScale: 0.45, fadeOut: true }
  return { visibilityMode: 'hide', nearDistance: 50000, farDistance: 550000, farScale: 0.35, fadeOut: true }
}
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
.field-label { font-size: 11px; color: #777; width: 60px; flex-shrink: 0; }
.field-input {
  flex: 1; padding: 5px 8px;
  background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1);
  border-radius: 4px; color: #ddd; font-size: 12px; outline: none;
}
.field-range { flex: 1; accent-color: #4a9eff; }
.field-val { font-size: 11px; color: #666; width: 32px; text-align: right; flex-shrink: 0; }
</style>
