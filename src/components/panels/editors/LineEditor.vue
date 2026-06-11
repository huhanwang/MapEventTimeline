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
          <label>箭头</label>
          <select :value="comp.arrowHead ?? 'none'"
            @change="emit('update', { arrowHead: ($event.target as HTMLSelectElement).value as any })">
            <option value="none">无</option>
            <option value="end">末端</option>
            <option value="both">两端</option>
          </select>
        </div>
        <div class="field-row">
          <label>虚线</label>
          <select :value="dashMode" @change="onDashChange(($event.target as HTMLSelectElement).value)">
            <option value="solid">实线</option>
            <option value="dash">虚线</option>
            <option value="dot">点线</option>
          </select>
        </div>
        <div class="field-row">
          <label>发光</label>
          <input type="checkbox" :checked="!!comp.glow" @change="emit('update', { glow: ($event.target as HTMLInputElement).checked })" />
        </div>
        <template v-if="comp.glow">
          <div class="field-row">
            <label>光晕强度</label>
            <input type="number" min="0.01" max="1" step="0.01" :value="comp.glowPower ?? 0.22"
              @change="emit('update', { glowPower: num($event) })" />
          </div>
          <div class="field-row">
            <label>尾端收束</label>
            <input type="number" min="0" max="2" step="0.05" :value="comp.taperPower ?? 0.8"
              @change="emit('update', { taperPower: num($event) })" />
          </div>
        </template>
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
import { ref, computed } from 'vue'
import type { LineComponent } from '../../../types/project'
import PointListEditor from './PointListEditor.vue'
import ColorPicker from './ColorPicker.vue'

const props = defineProps<{ comp: LineComponent }>()
const emit = defineEmits<{ update: [patch: Partial<LineComponent>] }>()

const geo   = ref(true)
const style = ref(false)

function num(e: Event) { return Number((e.target as HTMLInputElement).value) }

const dashMode = computed(() => {
  if (!props.comp.dashPattern?.length) return 'solid'
  if (props.comp.dashPattern[0] <= 4) return 'dot'
  return 'dash'
})

function onDashChange(v: string) {
  if (v === 'solid') emit('update', { dashPattern: undefined })
  else if (v === 'dash') emit('update', { dashPattern: [8, 4] })
  else emit('update', { dashPattern: [2, 4] })
}
</script>

<style scoped src="./editor.css" />
