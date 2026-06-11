<template>
  <div class="point-list-editor">
    <div class="ple-header">
      <span class="ple-col-lon">经度</span>
      <span class="ple-col-lat">纬度</span>
      <span v-if="showHeight" class="ple-col-h">高度(m)</span>
      <label class="ple-toggle-h" title="显示/隐藏高度列">
        <input type="checkbox" :checked="showHeight" @change="showHeight = !showHeight" />
        <span>高度</span>
      </label>
    </div>
    <div v-for="(pt, i) in points" :key="i" class="point-row">
      <input type="number" class="point-input" step="0.0001" :value="pt.lon"
        @change="updatePoint(i, 'lon', num($event))" />
      <input type="number" class="point-input" step="0.0001" :value="pt.lat"
        @change="updatePoint(i, 'lat', num($event))" />
      <input v-if="showHeight" type="number" class="point-input point-input-h" step="100"
        :value="pt.height ?? 0"
        @change="updatePoint(i, 'height', num($event))" />
      <button class="btn-icon-del" @click="removePoint(i)" title="删除">✕</button>
    </div>
    <div class="point-actions">
      <button class="btn-add-row" @click="addPoint">+ 添加点</button>
      <button class="btn-pick-point" @click="pickPoint" title="在地图上选点">📍</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useMapPicker } from '../../../composables/useMapPicker'

const props = defineProps<{
  points: { lon: number; lat: number; height?: number }[]
}>()

const emit = defineEmits<{
  update: [points: { lon: number; lat: number; height?: number }[]]
}>()

const picker = useMapPicker()
const showHeight = ref(props.points.some(p => (p.height ?? 0) !== 0))

function num(e: Event) { return Number((e.target as HTMLInputElement).value) }

function updatePoint(i: number, key: 'lon' | 'lat' | 'height', v: number) {
  const pts = props.points.map(p => ({ ...p }))
  pts[i] = { ...pts[i], [key]: v }
  emit('update', pts)
}

function removePoint(i: number) {
  emit('update', props.points.filter((_, idx) => idx !== i))
}

function addPoint() {
  const last = props.points[props.points.length - 1]
  const newPt = last
    ? { lon: last.lon + 0.1, lat: last.lat, height: last.height }
    : { lon: 0, lat: 0 }
  emit('update', [...props.points, newPt])
}

function pickPoint() {
  picker.start((lon, lat) => {
    emit('update', [...props.points, { lon, lat }])
  }, '点击地图添加点位')
}
</script>

<style scoped>
.point-list-editor { display: flex; flex-direction: column; gap: 4px; }

.ple-header {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  color: rgba(255,255,255,0.3);
  padding: 0 2px;
}
.ple-col-lon, .ple-col-lat { flex: 1; }
.ple-col-h { width: 72px; flex-shrink: 0; }
.ple-toggle-h {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 3px;
  cursor: pointer;
  color: rgba(255,255,255,0.35);
  font-size: 10px;
}
.ple-toggle-h input { width: 11px; height: 11px; accent-color: #4a9eff; cursor: pointer; }
.ple-toggle-h:hover { color: #4a9eff; }

.point-row { display: flex; gap: 4px; align-items: center; }
.point-input {
  flex: 1;
  padding: 3px 5px;
  background: #2a2a2a;
  border: 1px solid #444;
  border-radius: 3px;
  color: #e0e0e0;
  font-size: 11px;
  min-width: 0;
}
.point-input-h { flex: none; width: 68px; }
.point-input:focus { outline: none; border-color: #4a9eff; }

.btn-icon-del {
  width: 20px; height: 20px;
  background: none; border: none;
  color: rgba(255,255,255,0.3); font-size: 10px;
  cursor: pointer; border-radius: 3px; flex-shrink: 0;
}
.btn-icon-del:hover { background: rgba(231,76,60,0.2); color: #e74c3c; }

.point-actions { display: flex; gap: 4px; margin-top: 4px; }
.btn-add-row {
  flex: 1; padding: 4px 8px;
  background: rgba(46,204,113,0.15); border: 1px solid rgba(46,204,113,0.3);
  border-radius: 3px; color: #2ecc71; font-size: 11px; cursor: pointer;
}
.btn-add-row:hover { background: rgba(46,204,113,0.25); }
.btn-pick-point {
  padding: 4px 8px;
  background: rgba(74,158,255,0.15); border: 1px solid rgba(74,158,255,0.3);
  border-radius: 3px; color: #4a9eff; font-size: 11px; cursor: pointer;
}
.btn-pick-point:hover { background: rgba(74,158,255,0.25); }
</style>
