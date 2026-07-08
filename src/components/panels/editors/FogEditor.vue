<template>
  <div class="comp-editor">
    <div class="field-row">
      <label>启用</label>
      <input type="checkbox" :checked="comp.enabled ?? true"
        @change="emit('update', { enabled: ($event.target as HTMLInputElement).checked })" />
    </div>
    <div class="field-row">
      <label>雾密度</label>
      <input type="number" min="0" max="0.02" step="0.0001"
        :value="comp.density ?? 0.0012"
        @change="emit('update', { density: num($event) })" />
    </div>
    <div class="field-row">
      <label>视觉强度</label>
      <input type="number" min="0" max="2" step="0.05"
        :value="comp.visualDensityScalar ?? 0.6"
        @change="emit('update', { visualDensityScalar: num($event) })" />
    </div>
    <div class="field-row">
      <label>高度衰减</label>
      <input type="number" min="0.1" max="5" step="0.05"
        :value="comp.heightFalloff ?? 0.59"
        @change="emit('update', { heightFalloff: num($event) })" />
    </div>
    <div class="field-row">
      <label>最大高度</label>
      <input type="number" min="1000" max="5000000" step="10000"
        :value="comp.maxHeight ?? 800000"
        @change="emit('update', { maxHeight: num($event) })" />
      <span class="unit">米</span>
    </div>
    <div class="field-row">
      <label>最低亮度</label>
      <input type="number" min="0" max="1" step="0.05"
        :value="comp.minimumBrightness ?? 0.05"
        @change="emit('update', { minimumBrightness: num($event) })" />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { FogComponent } from '../../../types/project'

defineProps<{ comp: FogComponent }>()
const emit = defineEmits<{ update: [patch: Partial<FogComponent>] }>()

function num(e: Event) { return Number((e.target as HTMLInputElement).value) }
</script>

<style scoped src="./editor.css" />
<style scoped>
.unit { font-size: 10px; color: rgba(255,255,255,0.35); flex-shrink: 0; }
</style>
