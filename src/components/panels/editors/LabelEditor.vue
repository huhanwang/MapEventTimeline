<template>
  <div class="comp-editor">
    <!-- 文本 -->
    <div class="editor-section">
      <div class="editor-section-title" @click="text = !text">
        <span class="arrow">{{ text ? '▾' : '▸' }}</span> 文本
      </div>
      <div v-if="text" class="editor-section-body">
        <div class="field-row">
          <label>内容</label>
          <input type="text" :value="comp.text"
            @input="emit('update', { text: ($event.target as HTMLInputElement).value })" />
        </div>
        <div class="field-row">
          <label>字号（px）</label>
          <input type="number" min="8" max="72" :value="comp.fontSize ?? 14"
            @change="emit('update', { fontSize: num($event) })" />
        </div>
        <div class="field-row">
          <label>偏移 X</label>
          <input type="number" :value="comp.offset?.x ?? 0"
            @change="emit('update', { offset: { x: num($event), y: comp.offset?.y ?? 0 } })" />
        </div>
        <div class="field-row">
          <label>偏移 Y</label>
          <input type="number" :value="comp.offset?.y ?? 0"
            @change="emit('update', { offset: { x: comp.offset?.x ?? 0, y: num($event) } })" />
        </div>
        <div class="field-row">
          <label>背景</label>
          <input type="checkbox" :checked="comp.background ?? false"
            @change="emit('update', { background: ($event.target as HTMLInputElement).checked })" />
        </div>
      </div>
    </div>
    <!-- 样式 -->
    <div class="editor-section">
      <div class="editor-section-title" @click="style = !style">
        <span class="arrow">{{ style ? '▾' : '▸' }}</span> 样式
        <span v-if="comp.color" class="override-dot" />
      </div>
      <div v-if="style" class="editor-section-body">
        <div class="field-row">
          <label>文字颜色</label>
          <ColorPicker :model-value="comp.color" @update:model-value="emit('update', { color: $event })" />
        </div>
        <div class="field-row">
          <label>启用描边</label>
          <input type="checkbox" :checked="(comp.outlineWidth ?? 0) > 0"
            @change="emit('update', { outlineWidth: ($event.target as HTMLInputElement).checked ? 1.5 : 0 })" />
        </div>
        <template v-if="(comp.outlineWidth ?? 0) > 0">
          <div class="field-row">
            <label>描边宽度</label>
            <input type="number" min="0" max="8" step="0.5" :value="comp.outlineWidth ?? 1.5"
              @change="emit('update', { outlineWidth: num($event) })" />
          </div>
          <div class="field-row">
            <label>描边颜色</label>
            <ColorPicker :model-value="comp.outlineColor ?? '#111111'" @update:model-value="emit('update', { outlineColor: $event })" />
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { LabelComponent } from '../../../types/project'
import ColorPicker from './ColorPicker.vue'

const props = defineProps<{ comp: LabelComponent }>()
const emit = defineEmits<{ update: [patch: Partial<LabelComponent>] }>()

const text  = ref(true)
const style = ref(true)

function num(e: Event) { return Number((e.target as HTMLInputElement).value) }
</script>

<style scoped src="./editor.css" />
