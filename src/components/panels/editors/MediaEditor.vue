<template>
  <div class="comp-editor">
    <div class="editor-section">
      <div class="editor-section-title" @click="media = !media">
        <span class="arrow">{{ media ? '▾' : '▸' }}</span> 媒体
      </div>
      <div v-if="media" class="editor-section-body">
        <div class="field-row">
          <label>类型</label>
          <select :value="comp.mediaType" @change="emit('update', { mediaType: ($event.target as HTMLSelectElement).value as any, assetId: '' })">
            <option value="image">图片</option>
            <option value="video">视频</option>
          </select>
        </div>
        <div class="field-row">
          <label>资源</label>
          <button class="pick-btn" @click="pickerOpen = true">{{ comp.assetId ? '更换资源' : '选择资源' }}</button>
        </div>
        <div class="field-row">
          <label>填充</label>
          <select :value="comp.fit ?? 'cover'" @change="emit('update', { fit: ($event.target as HTMLSelectElement).value as any })">
            <option value="cover">cover</option>
            <option value="contain">contain</option>
            <option value="fill">fill</option>
          </select>
        </div>
      </div>
    </div>

    <div v-if="comp.mediaType === 'video'" class="editor-section">
      <div class="editor-section-title" @click="video = !video">
        <span class="arrow">{{ video ? '▾' : '▸' }}</span> 视频
      </div>
      <div v-if="video" class="editor-section-body">
        <div class="field-row">
          <label>静音</label>
          <input type="checkbox" :checked="comp.muted ?? true" @change="emit('update', { muted: ($event.target as HTMLInputElement).checked })" />
        </div>
        <div class="field-row">
          <label>音量</label>
          <input type="number" min="0" max="1" step="0.05" :value="comp.volume ?? 1" @change="emit('update', { volume: num($event) })" />
        </div>
        <div class="field-row">
          <label>速度</label>
          <input type="number" min="0.1" max="4" step="0.1" :value="comp.playbackRate ?? 1" @change="emit('update', { playbackRate: num($event) })" />
        </div>
        <div class="field-row">
          <label>裁入</label>
          <input type="number" min="0" step="0.1" :value="comp.trimIn ?? 0" @change="emit('update', { trimIn: num($event) })" />
        </div>
      </div>
    </div>
  </div>

  <AssetBrowser
    :visible="pickerOpen"
    mode="pick"
    :pick-type="comp.mediaType"
    @close="pickerOpen = false"
    @select="onAssetSelected"
  />
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { MediaComponent } from '../../../types/project'
import type { Asset } from '../../../api/assets'
import type { Prefab } from '../../../api/prefabs'
import AssetBrowser from '../../AssetBrowser.vue'

const props = defineProps<{ comp: MediaComponent }>()
const emit = defineEmits<{ update: [patch: Partial<MediaComponent>] }>()

const media = ref(true)
const video = ref(false)
const pickerOpen = ref(false)

function num(e: Event) {
  return Number((e.target as HTMLInputElement).value)
}

function onAssetSelected(item: Asset | Prefab) {
  if (!('type' in item)) return
  emit('update', { assetId: item.id })
  pickerOpen.value = false
}
</script>

<style scoped src="./editor.css" />
