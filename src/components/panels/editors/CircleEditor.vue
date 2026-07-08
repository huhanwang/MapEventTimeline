<template>
  <div class="comp-editor">
    <!-- 几何 -->
    <div class="editor-section">
      <div class="editor-section-title" @click="geo = !geo">
        <span class="arrow">{{ geo ? '▾' : '▸' }}</span> 几何
      </div>
      <div v-if="geo" class="editor-section-body">
        <div class="field-row">
          <label>半径（米）</label>
          <input type="number" min="1" :value="comp.radius"
            @change="emit('update', { radius: num($event) })" />
        </div>
      </div>
    </div>
    <!-- 样式 -->
    <div class="editor-section">
      <div class="editor-section-title" @click="style = !style">
        <span class="arrow">{{ style ? '▾' : '▸' }}</span> 样式
        <span v-if="hasStyleOverride" class="override-dot" title="已覆盖对象色" />
      </div>
      <div v-if="style" class="editor-section-body">
        <div class="field-row">
          <label>颜色</label>
          <ColorPicker :model-value="comp.color" @update:model-value="emit('update', { color: $event })" />
        </div>
        <div class="field-row">
          <label>整体透明度</label>
          <OpacitySlider :model-value="comp.opacity" @update:model-value="emit('update', { opacity: $event })" />
        </div>
        <div class="field-row">
          <label>填充透明度</label>
          <OpacitySlider :model-value="comp.fillOpacity ?? 0.35" @update:model-value="emit('update', { fillOpacity: $event })" />
        </div>
        <div class="field-row">
          <label>描边脉冲</label>
          <input type="checkbox" :checked="!!comp.outlinePulse" @change="emit('update', { outlinePulse: ($event.target as HTMLInputElement).checked })" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import type { CircleComponent } from '../../../types/project'
import ColorPicker from './ColorPicker.vue'
import OpacitySlider from './OpacitySlider.vue'

const props = defineProps<{ comp: CircleComponent }>()
const emit = defineEmits<{ update: [patch: Partial<CircleComponent>] }>()

const geo   = ref(true)
const style = ref(false)

const hasStyleOverride = computed(() => !!(props.comp.color || props.comp.opacity !== undefined || props.comp.fillOpacity !== undefined))

function num(e: Event) { return Number((e.target as HTMLInputElement).value) }
</script>

<style scoped src="./editor.css" />
