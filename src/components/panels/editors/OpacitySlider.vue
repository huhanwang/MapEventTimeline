<template>
  <div class="opacity-slider">
    <input type="range" min="0" max="1" step="0.05"
      :value="modelValue ?? 1"
      @input="emit('update:modelValue', parseFloat(($event.target as HTMLInputElement).value))" />
    <span class="opacity-val">{{ Math.round((modelValue ?? 1) * 100) }}%</span>
  </div>
</template>

<script setup lang="ts">
defineProps<{ modelValue?: number }>()
const emit = defineEmits<{ 'update:modelValue': [v: number] }>()
</script>

<style scoped>
.opacity-slider { display: flex; align-items: center; gap: 6px; flex: 1; }
.opacity-slider input[type=range] {
  flex: 1; height: 4px; cursor: pointer;
  -webkit-appearance: none; appearance: none;
  background: rgba(255,255,255,0.12); border-radius: 2px; outline: none;
}
.opacity-slider input[type=range]::-webkit-slider-thumb {
  -webkit-appearance: none; width: 12px; height: 12px; border-radius: 50%;
  background: #4a9eff; cursor: pointer; border: none;
}
.opacity-val { font-size: 11px; color: rgba(255,255,255,0.45); min-width: 32px; text-align: right; font-family: monospace; }
</style>
