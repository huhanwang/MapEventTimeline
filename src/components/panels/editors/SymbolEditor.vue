<template>
  <div class="comp-editor">
    <div v-for="group in symbolPresetGroups" :key="group.group" class="symbol-group">
      <div class="symbol-group-title">{{ group.group }}</div>
      <div class="symbol-grid">
        <button
          v-for="item in group.items"
          :key="`${group.group}-${item.symbol}-${item.name}`"
          class="symbol-btn"
          :class="{ active: comp.symbol === item.symbol }"
          :title="item.name"
          @click="selectPreset(item)"
        >
          {{ item.symbol }}
        </button>
      </div>
    </div>

    <div class="field-row">
      <label>符号</label>
      <input type="text" maxlength="2" :value="comp.symbol"
        @input="emit('update', { symbol: ($event.target as HTMLInputElement).value || '★' })" />
    </div>
    <div class="field-row">
      <label>字号（px）</label>
      <input type="number" min="8" max="128" :value="comp.fontSize ?? 30"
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
      <label>字重</label>
      <input type="number" min="100" max="900" step="100" :value="comp.fontWeight ?? 700"
        @change="emit('update', { fontWeight: num($event) })" />
    </div>
    <div class="field-row">
      <label>描边宽</label>
      <input type="number" min="0" max="10" step="0.5" :value="comp.outlineWidth ?? 2"
        @change="emit('update', { outlineWidth: num($event) })" />
    </div>
    <div class="field-row">
      <label>颜色</label>
      <ColorPicker :model-value="comp.color" @update:model-value="emit('update', { color: $event })" />
    </div>
    <div class="field-row">
      <label>描边</label>
      <ColorPicker :model-value="comp.outlineColor" @update:model-value="emit('update', { outlineColor: $event })" />
    </div>
    <div class="field-row">
      <label>背景</label>
      <input type="checkbox" :checked="comp.background ?? false"
        @change="emit('update', { background: ($event.target as HTMLInputElement).checked })" />
    </div>
    <div v-if="comp.background" class="field-row">
      <label>背景色</label>
      <ColorPicker :model-value="comp.backgroundColor" @update:model-value="emit('update', { backgroundColor: $event })" />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { SymbolComponent } from '../../../types/project'
import { symbolPresetGroups, type SymbolPreset } from '../../../config/symbolPresets'
import ColorPicker from './ColorPicker.vue'

defineProps<{ comp: SymbolComponent }>()
const emit = defineEmits<{ update: [patch: Partial<SymbolComponent>] }>()

function selectPreset(item: SymbolPreset) {
  emit('update', {
    symbol: item.symbol,
    color: item.color,
    outlineColor: item.outlineColor,
  })
}

function num(e: Event) { return Number((e.target as HTMLInputElement).value) }
</script>

<style scoped src="./editor.css" />
<style scoped>
.symbol-group { margin-bottom: 8px; }
.symbol-group-title {
  margin-bottom: 5px;
  font-size: 11px;
  color: rgba(255,255,255,0.5);
}
.symbol-grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 5px;
  margin-bottom: 8px;
}
.symbol-btn {
  height: 30px;
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 4px;
  background: rgba(255,255,255,0.04);
  color: #ddd;
  font-size: 18px;
  cursor: pointer;
}
.symbol-btn:hover,
.symbol-btn.active {
  border-color: #4a9eff;
  color: #fff;
  background: rgba(74,158,255,0.18);
}
</style>
