<template>
  <div class="comp-editor">
    <!-- 文本 -->
    <div class="editor-section">
      <div class="editor-section-title" @click="sec.text = !sec.text">
        <span class="arrow">{{ sec.text ? '▾' : '▸' }}</span> 文本
      </div>
      <div v-if="sec.text" class="editor-section-body">
        <div class="field-row">
          <label>符号模式</label>
          <input type="checkbox" :checked="isSymbolMode" @change="toggleSymbolMode" />
        </div>

        <!-- 符号模式 -->
        <template v-if="isSymbolMode">
          <div v-for="group in symbolPresetGroups" :key="group.group" class="symbol-group">
            <div class="symbol-group-title">{{ group.group }}</div>
            <div class="symbol-grid">
              <button
                v-for="item in group.items"
                :key="`${group.group}-${item.symbol}`"
                class="symbol-btn"
                :class="{ active: comp.symbol === item.symbol }"
                :title="item.name"
                @click="selectPreset(item)"
              >{{ item.symbol }}</button>
            </div>
          </div>
          <div class="field-row">
            <label>符号</label>
            <input type="text" maxlength="2" :value="comp.symbol"
              @input="emit('update', { symbol: ($event.target as HTMLInputElement).value || '★' })" />
          </div>
          <div class="field-row">
            <label>字重</label>
            <input type="number" min="100" max="900" step="100" :value="comp.fontWeight ?? 700"
              @change="emit('update', { fontWeight: num($event) })" />
          </div>
        </template>

        <!-- 文本模式 -->
        <template v-else>
          <div class="field-row">
            <label>内容</label>
            <input type="text" :value="comp.text"
              @input="emit('update', { text: ($event.target as HTMLInputElement).value })" />
          </div>
        </template>

        <!-- 通用字段 -->
        <div class="field-row">
          <label>字号（px）</label>
          <input type="number" min="8" max="128" :value="comp.fontSize ?? (isSymbolMode ? 30 : 14)"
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
          <label>背景</label>
          <input type="checkbox" :checked="comp.background ?? false"
            @change="emit('update', { background: ($event.target as HTMLInputElement).checked })" />
        </div>
        <div v-if="comp.background" class="field-row">
          <label>背景色</label>
          <ColorPicker :model-value="comp.backgroundColor" @update:model-value="emit('update', { backgroundColor: $event })" />
        </div>
      </div>
    </div>

    <!-- 显示 -->
    <div class="editor-section">
      <div class="editor-section-title" @click="sec.visibility = !sec.visibility">
        <span class="arrow">{{ sec.visibility ? '▾' : '▸' }}</span> 显示
      </div>
      <div v-if="sec.visibility" class="editor-section-body">
        <div class="field-row">
          <label>策略</label>
          <select :value="comp.visibilityMode ?? 'fixed'" @change="emit('update', visibilityPreset(($event.target as HTMLSelectElement).value))">
            <option value="fixed">固定大小</option>
            <option value="scale">距离缩放</option>
            <option value="fade">缩放淡出</option>
            <option value="hide">远距隐藏</option>
          </select>
        </div>
        <template v-if="(comp.visibilityMode ?? 'fixed') !== 'fixed'">
          <div class="field-row">
            <label>近距</label>
            <input type="number" min="0" step="1000" :value="comp.nearDistance ?? 50000"
              @change="emit('update', { nearDistance: num($event) })" />
          </div>
          <div class="field-row">
            <label>远距</label>
            <input type="number" min="1000" step="10000" :value="comp.farDistance ?? 550000"
              @change="emit('update', { farDistance: num($event) })" />
          </div>
          <div v-if="(comp.visibilityMode ?? 'fixed') !== 'hide'" class="field-row">
            <label>远距缩放</label>
            <input type="number" min="0.05" max="1" step="0.05" :value="comp.farScale ?? 0.45"
              @change="emit('update', { farScale: num($event) })" />
          </div>
        </template>
      </div>
    </div>

    <!-- 样式 -->
    <div class="editor-section">
      <div class="editor-section-title" @click="sec.style = !sec.style">
        <span class="arrow">{{ sec.style ? '▾' : '▸' }}</span> 样式
        <span v-if="comp.color" class="override-dot" />
      </div>
      <div v-if="sec.style" class="editor-section-body">
        <div class="field-row">
          <label>文字颜色</label>
          <ColorPicker :model-value="comp.color" @update:model-value="emit('update', { color: $event })" />
        </div>
        <div class="field-row">
          <label>启用描边</label>
          <input type="checkbox" :checked="(comp.outlineWidth ?? defaultOutlineWidth) > 0"
            @change="emit('update', { outlineWidth: ($event.target as HTMLInputElement).checked ? (isSymbolMode ? 2 : 1.5) : 0 })" />
        </div>
        <template v-if="(comp.outlineWidth ?? defaultOutlineWidth) > 0">
          <div class="field-row">
            <label>描边宽度</label>
            <input type="number" min="0" max="8" step="0.5" :value="comp.outlineWidth ?? defaultOutlineWidth"
              @change="emit('update', { outlineWidth: num($event) })" />
          </div>
          <div class="field-row">
            <label>描边颜色</label>
            <ColorPicker :model-value="comp.outlineColor ?? '#111111'" @update:model-value="emit('update', { outlineColor: $event })" />
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive } from 'vue'
import type { LabelComponent } from '../../../types/project'
import { symbolPresetGroups, type SymbolPreset } from '../../../config/symbolPresets'
import ColorPicker from './ColorPicker.vue'

const props = defineProps<{ comp: LabelComponent }>()
const emit = defineEmits<{ update: [patch: Partial<LabelComponent>] }>()

const sec = reactive({ text: true, visibility: false, style: true })

const isSymbolMode = computed(() => !!(props.comp as any).symbol)
const defaultOutlineWidth = computed(() => isSymbolMode.value ? 2 : 0)

function toggleSymbolMode(e: Event) {
  const on = (e.target as HTMLInputElement).checked
  if (on) {
    emit('update', { symbol: props.comp.text || '★' })
  } else {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    emit('update', { symbol: undefined } as any)
  }
}

function selectPreset(item: SymbolPreset) {
  emit('update', { symbol: item.symbol, color: item.color, outlineColor: item.outlineColor })
}

function num(e: Event) { return Number((e.target as HTMLInputElement).value) }

function visibilityPreset(mode: string): Partial<LabelComponent> {
  if (mode === 'fixed') return { visibilityMode: 'fixed' }
  if (mode === 'scale') return { visibilityMode: 'scale', nearDistance: 50000, farDistance: 650000, farScale: 0.45, fadeOut: false }
  if (mode === 'fade') return { visibilityMode: 'fade', nearDistance: 50000, farDistance: 650000, farScale: 0.45, fadeOut: true }
  return { visibilityMode: 'hide', nearDistance: 50000, farDistance: 550000 }
}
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
