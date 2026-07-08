<template>
  <div class="comp-editor">
    <div class="field-row">
      <label>类型</label>
      <select :value="comp.particleType"
        @change="emit('update', { particleType: ($event.target as HTMLSelectElement).value as any })">
        <option value="smoke">烟雾</option>
        <option value="fire">火焰</option>
        <option value="dust">扬尘</option>
        <option value="explosion">爆炸</option>
      </select>
    </div>
    <div class="field-row">
      <label>颜色</label>
      <ColorPicker :model-value="comp.color" @update:model-value="emit('update', { color: $event })" />
    </div>
    <div class="field-row">
      <label>粒子大小</label>
      <input type="number" min="8" max="512" step="4"
        :value="comp.size ?? defaultSize(comp.particleType)"
        @change="emit('update', { size: num($event) })" />
      <span class="unit">px</span>
    </div>
    <div class="field-row">
      <label>发射速率</label>
      <input type="number" min="1" max="100" step="1"
        :value="comp.rate ?? defaultRate(comp.particleType)"
        @change="emit('update', { rate: num($event) })" />
      <span class="unit">粒/秒</span>
    </div>
    <div class="field-row">
      <label>粒子寿命</label>
      <input type="number" min="2" max="120" step="2"
        :value="comp.lifetime ?? defaultLifetime(comp.particleType)"
        @change="emit('update', { lifetime: num($event) })" />
      <span class="unit">秒</span>
    </div>
    <div class="field-row">
      <label>特效时长</label>
      <input type="number" min="0.2" max="300" step="0.2"
        :value="comp.duration ?? defaultDuration(comp.particleType)"
        @change="emit('update', { duration: num($event) })" />
      <span class="unit">秒</span>
    </div>
    <div class="field-row">
      <label>循环</label>
      <input type="checkbox"
        :checked="comp.loop ?? true"
        @change="emit('update', { loop: ($event.target as HTMLInputElement).checked })" />
    </div>
    <div class="field-row">
      <label>初速度</label>
      <input type="number" min="50" max="5000" step="50"
        :value="comp.speed ?? defaultSpeed(comp.particleType)"
        @change="emit('update', { speed: num($event) })" />
      <span class="unit">m/s</span>
    </div>
    <div class="field-row">
      <label>发射高度</label>
      <input type="number" min="0" max="20000" step="500"
        :value="comp.emitHeight ?? 3000"
        @change="emit('update', { emitHeight: num($event) })" />
      <span class="unit">米</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ParticleComponent, ParticleType } from '../../../types/project'
import ColorPicker from './ColorPicker.vue'

defineProps<{ comp: ParticleComponent }>()
const emit = defineEmits<{ update: [patch: Partial<ParticleComponent>] }>()

function defaultSize(t: ParticleType)     { return t === 'explosion' ? 72 : t === 'fire' ? 48 : t === 'dust' ? 56 : 56 }
function defaultRate(t: ParticleType)     { return t === 'explosion' ? 1 : t === 'fire' ? 30 : t === 'dust' ? 8 : 12 }
function defaultLifetime(t: ParticleType) { return t === 'explosion' ? 3 : t === 'fire' ? 15 : t === 'dust' ? 35 : 28 }
function defaultDuration(t: ParticleType) { return t === 'explosion' ? 2.2 : 60 }
function defaultSpeed(t: ParticleType)    { return t === 'explosion' ? 1800 : t === 'fire' ? 800 : t === 'dust' ? 180 : 450 }
function num(e: Event) { return Number((e.target as HTMLInputElement).value) }
</script>

<style scoped src="./editor.css" />
<style scoped>
.unit { font-size: 10px; color: rgba(255,255,255,0.35); flex-shrink: 0; }
</style>
