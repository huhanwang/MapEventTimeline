<template>
  <div class="comp-editor">

    <div class="field-row">
      <label class="field-label">主色</label>
      <ColorPicker :model-value="comp.color ?? '#e84040'"
        @update:model-value="emit('update', { color: $event })" />
    </div>

    <div class="field-row">
      <label class="field-label">轮廓色</label>
      <ColorPicker :model-value="comp.outlineColor"
        @update:model-value="emit('update', { outlineColor: $event })" />
    </div>

    <div class="field-row">
      <label class="field-label">轮廓宽度</label>
      <input type="number" class="field-input" min="0" max="10" step="0.5"
        :value="comp.outlineWidth ?? 2"
        @change="emit('update', { outlineWidth: num($event) })" />
    </div>

    <div class="field-section">尺寸</div>

    <div class="field-row">
      <label class="field-label">整体大小</label>
      <input type="range" class="field-range" min="0.4" max="2.5" step="0.05"
        :value="comp.sizeScale ?? 1"
        @input="emit('update', { sizeScale: num($event) })" />
      <span class="field-val">{{ (comp.sizeScale ?? 1).toFixed(2) }}x</span>
    </div>

    <div class="field-section">高级尺寸（留空则自动）</div>

    <div class="field-row">
      <label class="field-label">尾部宽（km）</label>
      <input type="number" class="field-input" min="1" step="5" placeholder="自动"
        :value="comp.tailWidth != null ? Math.round(comp.tailWidth / 1000) : ''"
        @change="onSizeChange('tailWidth', $event)" />
    </div>

    <div class="field-row">
      <label class="field-label">头部半宽（km）</label>
      <input type="number" class="field-input" min="1" step="5" placeholder="自动"
        :value="comp.headWidth != null ? Math.round(comp.headWidth / 1000) : ''"
        @change="onSizeChange('headWidth', $event)" />
    </div>

    <div class="field-row">
      <label class="field-label">箭头长度（km）</label>
      <input type="number" class="field-input" min="1" step="5" placeholder="自动"
        :value="comp.headLength != null ? Math.round(comp.headLength / 1000) : ''"
        @change="onSizeChange('headLength', $event)" />
    </div>

    <div class="field-section">动画</div>

    <div class="field-row">
      <label class="field-label">流动效果</label>
      <input type="checkbox" :checked="!!comp.flow"
        @change="emit('update', { flow: ($event.target as HTMLInputElement).checked })" />
    </div>
    <template v-if="comp.flow">
      <div class="field-row">
        <label class="field-label">流速</label>
        <input type="range" class="field-range" min="0.1" max="2" step="0.1"
          :value="comp.flowSpeed ?? 0.6"
          @input="emit('update', { flowSpeed: num($event) })" />
        <span class="field-val">{{ (comp.flowSpeed ?? 0.6).toFixed(1) }}</span>
      </div>
    </template>

    <div class="field-section">路径点</div>
    <div class="path-action-row">
      <span class="field-hint">{{ comp.points?.length ?? 0 }} 个点</span>
      <button v-if="comp.points?.length" class="btn-edit" title="在地图上拖动路径点" @click="emit('edit-points')">
        <span class="btn-icon">✏️</span>
        <span>在地图上编辑路径点</span>
      </button>
      <button v-else class="btn-draw" :class="{ active: isDrawing }" @click="toggleDraw">
        {{ isDrawing ? '✓ 完成绘制' : '🖊 绘制路径' }}
      </button>
    </div>
    <PointListEditor
      v-if="comp.points?.length"
      :points="comp.points"
      @update="emit('update', { points: $event })"
    />
    <div v-if="comp.points?.length" class="field-row">
      <button class="btn-clear" @click="emit('update', { points: [] })">清除路径</button>
    </div>

  </div>
</template>

<script setup lang="ts">
import { ref, onUnmounted } from 'vue'
import type { TacticalComponent } from '../../../types/project'
import ColorPicker from './ColorPicker.vue'
import PointListEditor from './PointListEditor.vue'
import { useMapPicker } from '../../../composables/useMapPicker'

const props = defineProps<{ comp: TacticalComponent }>()
const emit = defineEmits<{
  update: [patch: Partial<TacticalComponent>]
  'edit-points': []
}>()

const picker = useMapPicker()
const isDrawing = ref(false)

function toggleDraw() {
  if (isDrawing.value) { picker.finishMulti(); isDrawing.value = false }
  else startDraw()
}

function startDraw() {
  isDrawing.value = true
  picker.startMulti(
    (pts) => { emit('update', { points: pts }); isDrawing.value = false },
    '左键加点，右键撤销，双击完成，Esc 取消',
  )
}

onUnmounted(() => { if (isDrawing.value) picker.cancel() })

function num(e: Event) { return Number((e.target as HTMLInputElement).value) }

// 尺寸字段：空字符串 → undefined（恢复自动），有值 → 转米
function onSizeChange(key: 'tailWidth' | 'headWidth' | 'headLength', e: Event) {
  const raw = (e.target as HTMLInputElement).value.trim()
  emit('update', { [key]: raw === '' ? undefined : Number(raw) * 1000 })
}
</script>

<style scoped>
.field-row, .path-action-row { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.path-action-row { align-items: center; }
.field-label { font-size: 11px; color: #777; width: 80px; flex-shrink: 0; }
.field-input {
  flex: 1; padding: 5px 8px;
  background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1);
  border-radius: 4px; color: #ddd; font-size: 12px; outline: none;
}
.field-input::placeholder { color: #444; }
.field-input:focus { border-color: rgba(74,158,255,0.4); }
.field-range { flex: 1; accent-color: #4a9eff; }
.field-val { width: 42px; color: #777; font-size: 11px; text-align: right; flex-shrink: 0; }
.field-hint { font-size: 11px; color: #555; flex: 1; }
.field-section {
  font-size: 10px; color: #555; text-transform: uppercase; letter-spacing: 0.05em;
  margin: 8px 0 4px; border-top: 1px solid rgba(255,255,255,0.06); padding-top: 8px;
}
.btn-draw, .btn-edit {
  padding: 5px 10px; font-size: 11px; border: 1px solid rgba(74,158,255,0.4);
  border-radius: 4px; background: rgba(74,158,255,0.1); color: #4a9eff; cursor: pointer;
  display: inline-flex; align-items: center; gap: 5px;
}
.btn-draw.active { background: rgba(74,158,255,0.25); border-color: #4a9eff; }
.btn-draw:hover, .btn-edit:hover { background: rgba(74,158,255,0.2); }
.btn-edit { border-color: rgba(80,200,140,0.4); background: rgba(80,200,140,0.1); color: #58d391; }
.btn-edit:hover { background: rgba(80,200,140,0.18); }
.btn-icon { line-height: 1; }
.btn-clear {
  flex: 1; padding: 4px 8px; font-size: 11px; border: 1px solid rgba(255,80,80,0.3);
  border-radius: 4px; background: rgba(255,80,80,0.08); color: #e06060; cursor: pointer;
}
.btn-clear:hover { background: rgba(255,80,80,0.15); }
</style>
