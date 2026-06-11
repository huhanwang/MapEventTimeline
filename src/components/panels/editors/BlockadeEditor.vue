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
      <input type="number" min="1" :value="comp.width ?? 2"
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
      <select :value="comp.blockadePattern ?? 'half-sleeper'"
        @change="emit('update', { blockadePattern: ($event.target as HTMLSelectElement).value as any })">
        <option value="half-sleeper">半边枕木</option>
        <option value="dash">点划线</option>
      </select>
    </div>
    <div v-if="(comp.blockadePattern ?? 'half-sleeper') === 'half-sleeper'" class="field-row">
      <label>方向</label>
      <select :value="comp.blockadeSide ?? 'right'"
        @change="emit('update', { blockadeSide: ($event.target as HTMLSelectElement).value as any })">
        <option value="left">左侧</option>
        <option value="right">右侧</option>
      </select>
    </div>
    <div v-if="(comp.blockadePattern ?? 'half-sleeper') === 'half-sleeper'" class="field-row">
      <label>短杠颜色</label>
      <ColorPicker :model-value="comp.sleeperColor ?? (comp.color ?? '#111111')"
        @update:model-value="emit('update', { sleeperColor: $event })" />
    </div>
    <div v-if="(comp.blockadePattern ?? 'half-sleeper') === 'half-sleeper'" class="field-row">
      <label>短杠宽</label>
      <input type="number" min="0.5" step="0.1" :value="comp.sleeperWidth ?? 2.2"
        @change="emit('update', { sleeperWidth: num($event) })" />
    </div>
    <div v-if="(comp.blockadePattern ?? 'half-sleeper') === 'half-sleeper'" class="field-row">
      <label>短杠长</label>
      <input type="number" min="1" step="1" :value="comp.sleeperLength ?? 12"
        @change="emit('update', { sleeperLength: num($event) })" />
    </div>
    <div v-if="(comp.blockadePattern ?? 'half-sleeper') === 'half-sleeper'" class="field-row">
      <label>短杠间距</label>
      <input type="number" min="1" step="1" :value="comp.patternLength ?? 8"
        @change="emit('update', { patternLength: num($event) })" />
    </div>
    <div v-if="(comp.blockadePattern ?? 'half-sleeper') === 'half-sleeper'" class="field-row">
      <label>边框色</label>
      <ColorPicker :model-value="comp.outlineColor ?? '#111111'"
        @update:model-value="emit('update', { outlineColor: $event })" />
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
