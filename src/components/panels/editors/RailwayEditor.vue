<template>
  <div class="comp-editor">
    <div class="editor-section">
      <div class="editor-section-title" @click="styleOpen = !styleOpen">
        <span class="arrow">{{ styleOpen ? '▾' : '▸' }}</span> 铁路样式
      </div>
      <div v-if="styleOpen" class="editor-section-body">
        <div class="field-row">
          <label>样式</label>
          <select :value="railMode" @change="updateMode(($event.target as HTMLSelectElement).value)">
            <option value="alternating">颜色交错</option>
            <option value="double">双轨枕木</option>
          </select>
        </div>

        <template v-if="railMode === 'alternating'">
          <div class="field-row">
            <label>铁路总宽</label>
            <input type="number" min="1" max="24" step="0.1" :value="comp.width ?? 4"
              @change="emit('update', { width: num($event) })" />
          </div>
          <div class="field-row">
            <label>边框宽度</label>
            <input type="number" min="0" max="8" step="0.1" :value="comp.outlineWidth ?? 1.25"
              @change="emit('update', { outlineWidth: num($event) })" />
          </div>
          <div class="field-row">
            <label>色段宽度</label>
            <input type="number" min="1" max="24" step="0.1" :value="comp.railAlternatingWidth ?? 4.8"
              @change="emit('update', { railAlternatingWidth: num($event) })" />
          </div>
          <div class="field-row">
            <label>交错长度</label>
            <input type="number" min="4" max="80" step="1" :value="comp.railAlternatingLength ?? comp.patternLength ?? 18"
              @change="emit('update', { railAlternatingLength: num($event) })" />
          </div>
          <div class="field-row">
            <label>边框色</label>
            <ColorPicker :model-value="comp.outlineColor ?? '#111111'" @update:model-value="emit('update', { outlineColor: $event })" />
          </div>
          <div class="field-row">
            <label>交错色 A</label>
            <ColorPicker :model-value="comp.color ?? '#111111'" @update:model-value="emit('update', { color: $event })" />
          </div>
          <div class="field-row">
            <label>交错色 B</label>
            <ColorPicker :model-value="comp.secondaryColor ?? '#f5f5f5'" @update:model-value="emit('update', { secondaryColor: $event })" />
          </div>
        </template>

        <template v-else>
          <div class="field-row">
            <label>单轨线宽</label>
            <input type="number" min="0.5" max="20" step="0.1" :value="comp.width ?? 4"
              @change="emit('update', { width: num($event) })" />
          </div>
          <div class="field-row">
            <label>双轨间距</label>
            <input type="number" min="1" max="80" step="1" :value="comp.railGauge ?? 18"
              @change="emit('update', { railGauge: num($event) })" />
          </div>
          <div class="field-row">
            <label>枕木长度</label>
            <input type="number" min="1" max="100" step="1" :value="comp.sleeperLength ?? 18"
              @change="emit('update', { sleeperLength: num($event) })" />
          </div>
          <div class="field-row">
            <label>枕木宽度</label>
            <input type="number" min="0.2" max="20" step="0.1" :value="comp.sleeperWidth ?? 2.2"
              @change="emit('update', { sleeperWidth: num($event) })" />
          </div>
          <div class="field-row">
            <label>枕木间距</label>
            <input type="number" min="1" max="100" step="1" :value="comp.patternLength ?? 18"
              @change="emit('update', { patternLength: num($event) })" />
          </div>
          <div class="field-row">
            <label>双轨线色</label>
            <ColorPicker :model-value="comp.color ?? '#111111'" @update:model-value="emit('update', { color: $event, outlineColor: $event })" />
          </div>
          <div class="field-row">
            <label>枕木色</label>
            <ColorPicker :model-value="comp.sleeperColor ?? '#111111'" @update:model-value="emit('update', { sleeperColor: $event })" />
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { LineComponent } from '../../../types/project'
import ColorPicker from './ColorPicker.vue'

const props = defineProps<{ comp: LineComponent }>()
const emit = defineEmits<{ update: [patch: Partial<LineComponent>] }>()

const styleOpen = ref(true)
const railMode = computed(() => props.comp.railPattern === 'double' ? 'double' : 'alternating')

function updateMode(mode: string) {
  emit('update', { railPattern: mode === 'double' ? 'double' : 'alternating' })
}

function num(e: Event) { return Number((e.target as HTMLInputElement).value) }
</script>

<style scoped src="./editor.css" />
