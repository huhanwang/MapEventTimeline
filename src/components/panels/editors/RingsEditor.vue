<template>
  <div class="comp-editor">
    <!-- 几何 -->
    <div class="editor-section">
      <div class="editor-section-title" @click="geo = !geo">
        <span class="arrow">{{ geo ? '▾' : '▸' }}</span> 几何
      </div>
      <div v-if="geo" class="editor-section-body">
        <div class="field-label-row">半径列表（米）</div>
        <div v-for="(r, i) in comp.radii" :key="i" class="field-row">
          <input type="number" min="1" :value="r" @change="updateRadius(i, num($event))" />
          <button class="btn-icon-del" @click="removeRadius(i)">✕</button>
        </div>
        <button class="btn-add-row" @click="addRadius">+ 添加半径</button>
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
          <label>颜色</label>
          <ColorPicker :model-value="comp.color" @update:model-value="emit('update', { color: $event })" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { RingsComponent } from '../../../types/project'
import ColorPicker from './ColorPicker.vue'

const props = defineProps<{ comp: RingsComponent }>()
const emit = defineEmits<{ update: [patch: Partial<RingsComponent>] }>()

const geo   = ref(true)
const style = ref(false)

function num(e: Event) { return Number((e.target as HTMLInputElement).value) }
function updateRadius(i: number, v: number) {
  const radii = [...props.comp.radii]; radii[i] = v; emit('update', { radii })
}
function removeRadius(i: number) {
  emit('update', { radii: props.comp.radii.filter((_, idx) => idx !== i) })
}
function addRadius() {
  const last = props.comp.radii[props.comp.radii.length - 1] ?? 30000
  emit('update', { radii: [...props.comp.radii, last + 30000] })
}
</script>

<style scoped src="./editor.css" />
