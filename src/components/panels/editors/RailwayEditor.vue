<template>
  <div class="comp-editor">
    <!-- 几何 -->
    <div class="editor-section">
      <div class="editor-section-title" @click="geo = !geo">
        <span class="arrow">{{ geo ? '▾' : '▸' }}</span> 几何
      </div>
      <div v-if="geo" class="editor-section-body">
        <div class="field-row">
          <label>宽度（px）</label>
          <input type="number" min="1" :value="comp.width ?? 2.5"
            @change="emit('update', { width: num($event) })" />
        </div>
        <div class="field-row">
          <label>路径平滑</label>
          <select :value="comp.interpolation ?? 'linear'"
            @change="emit('update', { interpolation: ($event.target as HTMLSelectElement).value as any })">
            <option value="linear">线性（折线）</option>
            <option value="smooth">平滑（Catmull-Rom）</option>
            <option value="chaikin">Chaikin</option>
            <option value="bspline">B 样条</option>
          </select>
        </div>
        <div class="field-row">
          <label>纹理</label>
          <select :value="comp.railPattern ?? 'alternating'"
            @change="emit('update', { railPattern: ($event.target as HTMLSelectElement).value as any })">
            <option value="alternating">黑白交错</option>
            <option value="sleeper">枕轨模式</option>
            <option value="solid">双色实线</option>
          </select>
        </div>
        <div class="field-row">
          <label>外边框</label>
          <input type="number" min="0" max="8" step="0.5" :value="comp.outlineWidth ?? 1.25"
            @change="emit('update', { outlineWidth: num($event) })" />
        </div>
        <template v-if="(comp.railPattern ?? 'alternating') === 'alternating'">
          <div class="field-row">
            <label>黑段宽度</label>
            <input type="number" min="1" max="12" step="0.1" :value="comp.railAlternatingWidth ?? 4.8"
              @change="emit('update', { railAlternatingWidth: num($event) })" />
          </div>
          <div class="field-row">
            <label>黑白长度</label>
            <input type="number" min="4" max="40" :value="comp.railAlternatingLength ?? comp.patternLength ?? 18"
              @change="emit('update', { railAlternatingLength: num($event) })" />
          </div>
        </template>
        <template v-if="comp.railPattern === 'sleeper'">
          <div class="field-row">
            <label>枕轨间距</label>
            <input type="number" min="1" max="60" :value="comp.patternLength ?? 18"
              @change="emit('update', { patternLength: num($event) })" />
          </div>
          <div class="field-row">
            <label>枕轨宽度</label>
            <input type="number" min="0.2" max="10" step="0.1" :value="comp.sleeperWidth ?? 2.2"
              @change="emit('update', { sleeperWidth: num($event) })" />
          </div>
          <div class="field-row">
            <label>枕轨长度</label>
            <input type="number" min="1" max="60" :value="comp.sleeperLength ?? 18"
              @change="emit('update', { sleeperLength: num($event) })" />
          </div>
        </template>
        <div class="field-row">
          <label>轨芯色</label>
          <ColorPicker :model-value="comp.secondaryColor ?? '#f5f5f5'" @update:model-value="emit('update', { secondaryColor: $event })" />
        </div>
        <div class="field-row">
          <label>外边框色</label>
          <ColorPicker :model-value="comp.outlineColor ?? '#111111'" @update:model-value="emit('update', { outlineColor: $event })" />
        </div>
        <div class="field-label-row">路径点</div>
        <PointListEditor :points="comp.points" @update="emit('update', { points: $event })" />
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
import type { LineComponent } from '../../../types/project'
import PointListEditor from './PointListEditor.vue'
import ColorPicker from './ColorPicker.vue'

const props = defineProps<{ comp: LineComponent }>()
const emit = defineEmits<{ update: [patch: Partial<LineComponent>] }>()

const geo   = ref(true)
const style = ref(false)

function num(e: Event) { return Number((e.target as HTMLInputElement).value) }
</script>

<style scoped src="./editor.css" />
