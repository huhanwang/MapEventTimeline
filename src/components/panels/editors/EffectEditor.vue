<template>
  <div class="comp-editor">
    <div class="field-row">
      <label>类型</label>
      <select :value="comp.effectType" @change="emit('update', defaultPatch(($event.target as HTMLSelectElement).value as EffectType))">
        <option value="pulse">脉冲扩散圆</option>
        <option value="radar">雷达扫描</option>
        <option value="grid">警戒网格区</option>
      </select>
    </div>
    <div class="field-row">
      <label>颜色</label>
      <ColorPicker :model-value="comp.color ?? '#4a9eff'" @update:model-value="emit('update', { color: $event })" />
    </div>
    <div v-if="comp.effectType === 'pulse' || comp.effectType === 'radar' || comp.effectType === 'grid'" class="field-row">
      <label>半径（km）</label>
      <input type="number" min="1" step="5" :value="Math.round((comp.radius ?? defaultRadius(comp.effectType)) / 1000)"
        @change="emit('update', { radius: num($event) * 1000 })" />
    </div>
    <div class="field-row">
      <label>速度</label>
      <input type="number" min="0.05" max="3" step="0.05" :value="comp.speed ?? defaultSpeed(comp.effectType)"
        @change="emit('update', { speed: num($event) })" />
    </div>
    <div class="field-row">
      <label>强度</label>
      <input type="number" min="0.05" max="2" step="0.05" :value="comp.intensity ?? 1"
        @change="emit('update', { intensity: num($event) })" />
    </div>
    <div class="field-row">
      <label>环数</label>
      <input type="number" min="1" max="6" step="1" :value="comp.ringCount ?? defaultRingCount(comp.effectType)"
        @change="emit('update', { ringCount: Math.round(num($event)) })" />
    </div>
    <div v-if="comp.effectType === 'radar'" class="field-row">
      <label>扇面角度</label>
      <input type="number" min="8" max="170" step="1" :value="comp.sweepAngle ?? 70"
        @change="emit('update', { sweepAngle: num($event) })" />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { EffectComponent, EffectType } from '../../../types/project'
import ColorPicker from './ColorPicker.vue'

const props = defineProps<{ comp: EffectComponent }>()
const emit = defineEmits<{ update: [patch: Partial<EffectComponent>] }>()

function defaultRadius(type: EffectType) {
  return type === 'radar' ? 100000 : type === 'grid' ? 40000 : 20000
}

function defaultSpeed(type: EffectType) {
  return type === 'radar' ? 0.24 : 0.36
}

function defaultRingCount(type: EffectType) {
  return type === 'pulse' ? 3 : 4
}

function defaultPatch(type: EffectType): Partial<EffectComponent> {
  return {
    effectType: type,
    radius: props.comp.radius ?? defaultRadius(type),
    speed: props.comp.speed ?? defaultSpeed(type),
    ringCount: props.comp.ringCount ?? defaultRingCount(type),
    intensity: props.comp.intensity ?? 1,
    sweepAngle: type === 'radar' ? props.comp.sweepAngle ?? 70 : undefined,
    text: undefined,
    fontSize: undefined,
  }
}

function num(e: Event) {
  return Number((e.target as HTMLInputElement).value)
}
</script>

<style scoped src="./editor.css" />
