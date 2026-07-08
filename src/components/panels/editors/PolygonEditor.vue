<template>
  <div class="comp-editor">

    <!-- 形状选择 -->
    <div class="field-row">
      <label class="field-label">形状</label>
      <select class="field-select" :value="comp.shape ?? 'custom'"
        @change="emit('update', { shape: ($event.target as HTMLSelectElement).value as any })">
        <option value="custom">自定义（手动画点）</option>
        <option value="trapezoid">梯形</option>
        <option value="triangle">三角形</option>
        <option value="rectangle">矩形</option>
      </select>
    </div>

    <!-- 预设形状参数 -->
    <template v-if="comp.shape && comp.shape !== 'custom'">
      <div class="field-row">
        <label class="field-label">朝向（°）</label>
        <input type="number" class="field-input" min="-180" max="180" step="5"
          :value="comp.heading ?? 0"
          @change="emit('update', { heading: num($event) })" />
      </div>
      <div class="field-row">
        <label class="field-label">横向偏移（km）</label>
        <input type="number" class="field-input" step="1"
          :value="Math.round((comp.offsetX ?? 0) / 1000)"
          @change="emit('update', { offsetX: num($event) * 1000 })" />
      </div>
      <div class="field-row">
        <label class="field-label">纵向偏移（km）</label>
        <input type="number" class="field-input" step="1"
          :value="Math.round((comp.offsetY ?? 0) / 1000)"
          @change="emit('update', { offsetY: num($event) * 1000 })" />
      </div>
      <div class="field-row">
        <label class="field-label">宽度（km）</label>
        <input type="number" class="field-input" min="1" max="2000" step="5"
          :value="Math.round((comp.size ?? 60000) / 1000)"
          @change="emit('update', { size: num($event) * 1000 })" />
      </div>
      <div v-if="comp.shape !== 'triangle'" class="field-row">
        <label class="field-label">纵深（km）</label>
        <input type="number" class="field-input" min="1" max="1000" step="5"
          :value="Math.round((comp.depth ?? 30000) / 1000)"
          @change="emit('update', { depth: num($event) * 1000 })" />
      </div>
      <div v-if="comp.shape === 'trapezoid'" class="field-row">
        <label class="field-label">上底比</label>
        <input type="range" class="field-range" min="0.05" max="0.95" step="0.05"
          :value="comp.topRatio ?? 0.5"
          @input="emit('update', { topRatio: num($event) })" />
        <span class="field-val">{{ Math.round((comp.topRatio ?? 0.5) * 100) }}%</span>
      </div>
    </template>

    <!-- 自定义：顶点列表 -->
    <template v-else>
      <div class="editor-section">
        <div class="editor-section-title" @click="geo = !geo">
          <span class="arrow">{{ geo ? '▾' : '▸' }}</span> 几何
        </div>
        <div v-if="geo" class="editor-section-body">
          <div class="field-label-row">顶点列表</div>
          <PointListEditor :points="comp.points" @update="emit('update', { points: $event })" />
        </div>
      </div>
    </template>

    <!-- 样式 -->
    <div class="editor-section">
      <div class="editor-section-title" @click="style = !style">
        <span class="arrow">{{ style ? '▾' : '▸' }}</span> 样式
        <span v-if="hasStyleOverride" class="override-dot" />
      </div>
      <div v-if="style" class="editor-section-body">
        <div class="field-row">
          <label>填充样式</label>
          <select :value="comp.fillPattern ?? 'solid'" @change="emit('update', { fillPattern: ($event.target as HTMLSelectElement).value as any })">
            <option value="solid">实色</option>
            <option value="stripe">条纹</option>
          </select>
        </div>
        <div class="field-row">
          <label>填充色</label>
          <ColorPicker :model-value="comp.fillColor" @update:model-value="emit('update', { fillColor: $event })" />
        </div>
        <div class="field-row">
          <label>填充透明度</label>
          <OpacitySlider :model-value="comp.fillOpacity ?? 0.4" @update:model-value="emit('update', { fillOpacity: $event })" />
        </div>
        <div class="field-row">
          <label>描边色</label>
          <ColorPicker :model-value="comp.strokeColor" @update:model-value="emit('update', { strokeColor: $event })" />
        </div>
        <div class="field-row">
          <label>描边宽度</label>
          <input type="number" min="0" step="0.5" :value="comp.strokeWidth ?? 1"
            @change="emit('update', { strokeWidth: num($event) })" />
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
import type { PolygonComponent } from '../../../types/project'
import PointListEditor from './PointListEditor.vue'
import ColorPicker from './ColorPicker.vue'
import OpacitySlider from './OpacitySlider.vue'

const props = defineProps<{ comp: PolygonComponent }>()
const emit = defineEmits<{ update: [patch: Partial<PolygonComponent>] }>()

const geo   = ref(true)
const style = ref(false)

const hasStyleOverride = computed(() =>
  !!(props.comp.fillColor || props.comp.strokeColor || props.comp.fillOpacity !== undefined || props.comp.strokeWidth !== undefined)
)

function num(e: Event) { return Number((e.target as HTMLInputElement).value) }
</script>

<style scoped src="./editor.css" />
