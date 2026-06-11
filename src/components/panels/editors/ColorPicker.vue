<template>
  <div class="color-picker">
    <div class="color-main-row">
      <input type="color" class="color-swatch" :value="modelValue ?? '#ffffff'"
        @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)" />
      <span class="color-hex">{{ modelValue ?? '继承' }}</span>
      <button v-if="modelValue" class="color-clear" title="清除（继承父级）" @click="emit('update:modelValue', undefined)">✕</button>
    </div>
    <div class="color-presets">
      <div
        v-for="c in presets" :key="c"
        class="color-dot"
        :class="{ active: modelValue === c }"
        :style="{ background: c }"
        @click="emit('update:modelValue', c)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { COLOR_PRESETS } from './colorPresets'
const presets = COLOR_PRESETS
defineProps<{ modelValue?: string }>()
const emit = defineEmits<{ 'update:modelValue': [v: string | undefined] }>()
</script>

<style scoped>
.color-picker { display: flex; flex-direction: column; gap: 5px; }
.color-main-row { display: flex; align-items: center; gap: 6px; }
.color-swatch {
  width: 28px; height: 22px; padding: 1px; border: 1px solid rgba(255,255,255,0.15);
  border-radius: 3px; cursor: pointer; background: none; flex-shrink: 0;
}
.color-hex { font-size: 11px; color: rgba(255,255,255,0.4); font-family: monospace; flex: 1; }
.color-clear {
  background: none; border: none; color: rgba(255,255,255,0.3);
  font-size: 10px; cursor: pointer; padding: 0 2px; line-height: 1;
}
.color-clear:hover { color: rgba(255,255,255,0.7); }
.color-presets { display: flex; gap: 4px; flex-wrap: wrap; }
.color-dot {
  width: 14px; height: 14px; border-radius: 50%; cursor: pointer;
  border: 1px solid rgba(255,255,255,0.15); transition: transform 0.1s;
  flex-shrink: 0;
}
.color-dot:hover { transform: scale(1.25); }
.color-dot.active { outline: 2px solid #fff; outline-offset: 1px; }
</style>
