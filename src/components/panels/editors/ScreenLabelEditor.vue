<template>
  <div class="comp-editor">
    <div class="editor-section">
      <div class="editor-section-title" @click="text = !text">
        <span class="arrow">{{ text ? '▾' : '▸' }}</span> 屏幕文本
      </div>
      <div v-if="text" class="editor-section-body">
        <div class="field-row">
          <label>内容</label>
          <textarea :value="comp.text" rows="3"
            @input="emit('update', { text: ($event.target as HTMLTextAreaElement).value })" />
        </div>
        <div class="field-row">
          <label>字号</label>
          <input type="number" min="8" max="160" :value="comp.fontSize ?? 28"
            @change="emit('update', { fontSize: num($event) })" />
        </div>
        <div class="field-row">
          <label>字重</label>
          <input type="number" min="100" max="900" step="100" :value="comp.fontWeight ?? 600"
            @change="emit('update', { fontWeight: num($event) })" />
        </div>
        <div class="field-row">
          <label>行高</label>
          <input type="number" min="1" max="3" step="0.05" :value="comp.lineHeight ?? 1.35"
            @change="emit('update', { lineHeight: num($event) })" />
        </div>
        <div class="field-row">
          <label>水平</label>
          <select :value="comp.textAlign ?? 'center'" @change="emit('update', { textAlign: ($event.target as HTMLSelectElement).value as any })">
            <option value="left">左对齐</option>
            <option value="center">居中</option>
            <option value="right">右对齐</option>
          </select>
        </div>
        <div class="field-row">
          <label>垂直</label>
          <select :value="comp.verticalAlign ?? 'middle'" @change="emit('update', { verticalAlign: ($event.target as HTMLSelectElement).value as any })">
            <option value="top">顶部</option>
            <option value="middle">居中</option>
            <option value="bottom">底部</option>
          </select>
        </div>
        <div class="field-row">
          <label>内边距</label>
          <input type="number" min="0" max="80" :value="comp.padding ?? 10"
            @change="emit('update', { padding: num($event) })" />
        </div>
      </div>
    </div>

    <div class="editor-section">
      <div class="editor-section-title" @click="style = !style">
        <span class="arrow">{{ style ? '▾' : '▸' }}</span> 样式
      </div>
      <div v-if="style" class="editor-section-body">
        <div class="field-row">
          <label>文字颜色</label>
          <ColorPicker :model-value="comp.color ?? '#ffffff'" @update:model-value="emit('update', { color: $event })" />
        </div>
        <div class="field-row">
          <label>背景</label>
          <input type="checkbox" :checked="comp.background ?? false"
            @change="emit('update', { background: ($event.target as HTMLInputElement).checked })" />
        </div>
        <div class="field-row">
          <label>背景色</label>
          <ColorPicker :model-value="comp.backgroundColor ?? '#000000'" @update:model-value="emit('update', { backgroundColor: $event })" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { ScreenLabelComponent } from '../../../types/project'
import ColorPicker from './ColorPicker.vue'

const props = defineProps<{ comp: ScreenLabelComponent }>()
const emit = defineEmits<{ update: [patch: Partial<ScreenLabelComponent>] }>()

const text = ref(true)
const style = ref(false)

function num(e: Event) {
  return Number((e.target as HTMLInputElement).value)
}
</script>

<style scoped src="./editor.css" />
