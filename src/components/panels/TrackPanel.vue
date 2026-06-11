<template>
  <div class="track-panel">
    <div class="panel-header">
      <h3>轨道节点</h3>
      <span class="obj-name">{{ objectName }}</span>
    </div>

    <!-- 时间 -->
    <div class="panel-row">
      <label>开始</label>
      <input type="number" :value="track.startTime" step="0.1" min="0"
        @change="emit('update', { startTime: parseFloat(($event.target as HTMLInputElement).value) })" />
      <label>时长</label>
      <input type="number" :value="track.duration" step="0.1" min="0.1" :disabled="track.extendToEnd"
        @change="emit('update', { duration: parseFloat(($event.target as HTMLInputElement).value) })" />
      <span class="unit">秒</span>
    </div>
    <div class="panel-row panel-row-compact">
      <span></span>
      <label class="checkbox-inline">
        <input
          type="checkbox"
          :checked="track.extendToEnd ?? false"
          @change="toggleExtendToEnd(($event.target as HTMLInputElement).checked)"
        />
        延长到最后
      </label>
      <span class="hint-inline">自动对齐最后一幕结束时间</span>
    </div>

    <!-- ─── 循环 ─────────────────────────────────────────── -->
    <div class="section">
      <div class="section-hd" @click="showLoop = !showLoop">
        <span class="arrow">{{ showLoop ? '▾' : '▸' }}</span>
        循环
        <span v-if="track.loop?.enabled" class="badge">开启</span>
        <span v-else class="badge-empty">关闭</span>
      </div>
      <div v-if="showLoop" class="section-bd">
        <div class="field-row">
          <label>启用</label>
          <label class="toggle">
            <input type="checkbox" :checked="track.loop?.enabled ?? false"
              @change="updateLoop({ enabled: ($event.target as HTMLInputElement).checked })" />
            <span class="toggle-track"></span>
          </label>
        </div>
        <div class="field-row">
          <label>模式</label>
          <select :value="track.loop?.mode ?? 'pingpong'"
            @change="updateLoop({ mode: ($event.target as HTMLSelectElement).value as any })">
            <option value="repeat">重复</option>
            <option value="pingpong">往返</option>
          </select>
        </div>
        <div class="field-row">
          <label>周期</label>
          <input type="number" step="0.1" min="0.1" :value="track.loop?.period ?? 1"
            @change="updateLoop({ period: parseFloat(($event.target as HTMLInputElement).value) })" />
          <span class="unit">秒</span>
        </div>
        <div class="field-row">
          <label>延迟</label>
          <input type="number" step="0.1" min="0" :value="track.loop?.delay ?? 0"
            @change="updateLoop({ delay: parseFloat(($event.target as HTMLInputElement).value) })" />
          <span class="unit">秒</span>
        </div>
      </div>
    </div>

    <!-- ─── 运动路径 ─────────────────────────────────────── -->
    <div v-if="!disableMotionPath" class="section">
      <div class="section-hd" @click="showMotion = !showMotion">
        <span class="arrow">{{ showMotion ? '▾' : '▸' }}</span>
        运动路径 / 3D轨迹
        <span v-if="track.motion?.points?.length" class="badge">{{ track.motion.points.length }} 点</span>
        <span v-else class="badge-empty">未设置</span>
      </div>
      <div v-if="showMotion" class="section-bd">
        <!-- follow.position=true 时禁止添加路径 -->
        <template v-if="followPosition">
          <div class="hint hint-warn">跟随父对象位置时不能设置运动路径，请先在对象属性中关闭「跟随位置」</div>
        </template>
        <template v-else-if="!track.motion?.points?.length">
          <div class="hint">设置后对象将沿路径移动；路径点高度和轨迹显示在这里配置，关键帧里的位置字段会被忽略</div>
          <button class="btn-set-path" @click="startDrawPath">✏️ 在地图上绘制路径</button>
        </template>
        <template v-else>
          <!-- 运动类型 -->
          <div class="field-row">
            <label>类型</label>
            <select :value="track.motion.motionType ?? 'normal'"
              @change="updateMotion('motionType', ($event.target as HTMLSelectElement).value)">
              <option value="normal">普通</option>
              <option value="missile">导弹抛物线</option>
            </select>
          </div>
          <div v-if="(track.motion.motionType ?? 'normal') === 'missile'" class="field-row">
            <label>最高点</label>
            <input type="number" step="1000" min="0"
              :value="track.motion.peakHeight ?? 50000"
              @change="updateMotion('peakHeight', parseFloat(($event.target as HTMLInputElement).value))" />
            <span class="unit">m</span>
          </div>

          <!-- 插值 -->
          <div class="field-row">
            <label>插值</label>
            <select :value="track.motion.interpolation ?? 'linear'"
              @change="updateMotion('interpolation', ($event.target as HTMLSelectElement).value)">
              <option value="linear">线性（折线）</option>
              <option value="smooth">平滑（Catmull-Rom）</option>
              <option value="chaikin">Chaikin 细分</option>
              <option value="bspline">B 样条（最平滑）</option>
            </select>
          </div>
          <div v-if="(track.motion.interpolation ?? 'linear') === 'smooth'" class="field-row tension-row">
            <label>张力</label>
            <input type="range" min="0" max="1" step="0.05"
              :value="track.motion.tension ?? 1.0"
              @input="updateMotion('tension', parseFloat(($event.target as HTMLInputElement).value))" />
            <span class="tension-val">{{ (track.motion.tension ?? 1.0).toFixed(2) }}</span>
          </div>
          <div v-if="(track.motion.interpolation ?? 'linear') === 'chaikin'" class="field-row tension-row">
            <label>细分次数</label>
            <input type="range" min="1" max="5" step="1"
              :value="track.motion.iterations ?? 3"
              @input="updateMotion('iterations', parseInt(($event.target as HTMLInputElement).value))" />
            <span class="tension-val">{{ track.motion.iterations ?? 3 }}</span>
          </div>
          <div class="field-row">
            <label>跟随朝向</label>
            <label class="toggle">
              <input type="checkbox" :checked="track.motion.followHeading ?? false"
                @change="updateMotion('followHeading', ($event.target as HTMLInputElement).checked)" />
              <span class="toggle-track"></span>
            </label>
          </div>

          <!-- 轨迹显示 -->
          <div class="subsection-title">3D轨迹显示</div>
          <div class="field-row">
            <label>模式</label>
            <select :value="track.motion.showTrail ?? 'none'"
              @change="updateMotion('showTrail', ($event.target as HTMLSelectElement).value)">
              <option value="none">不显示</option>
              <option value="full">完整路径</option>
              <option value="history">已走轨迹</option>
              <option value="navigation">导航模式</option>
            </select>
          </div>
          <template v-if="(track.motion.showTrail ?? 'none') !== 'none'">
            <div class="field-row">
              <label>颜色</label>
              <input type="color" class="color-input"
                :value="track.motion.trailStyle?.color ?? '#4a9eff'"
                @input="updateTrailStyle('color', ($event.target as HTMLInputElement).value)" />
              <span class="color-val">{{ track.motion.trailStyle?.color ?? '#4a9eff' }}</span>
            </div>
            <div class="field-row tension-row">
              <label>线宽</label>
              <input type="range" min="1" max="10" step="0.5"
                :value="track.motion.trailStyle?.width ?? 2"
                @input="updateTrailStyle('width', parseFloat(($event.target as HTMLInputElement).value))" />
              <span class="tension-val">{{ track.motion.trailStyle?.width ?? 2 }}px</span>
            </div>
            <div class="field-row">
              <label>虚线</label>
              <label class="toggle">
                <input type="checkbox"
                  :checked="!!(track.motion.trailStyle?.dashPattern?.length)"
                  @change="updateTrailStyle('dashPattern',
                    ($event.target as HTMLInputElement).checked ? [8, 4] : undefined)" />
                <span class="toggle-track"></span>
              </label>
            </div>
          </template>

          <!-- 路径点 -->
          <div class="field-label-row">路径点</div>
          <PointListEditor :points="track.motion.points" @update="updateMotionPoints" />
          <div class="path-actions">
            <button class="btn-edit-path" @click="startDrawPath">✏️ 重新绘制</button>
            <button class="btn-clear-path" @click="clearPath">✕ 清除</button>
          </div>
        </template>
      </div>
    </div>

    <!-- ─── 关键帧 ─────────────────────────────────────────── -->
    <div class="section">
      <div class="section-hd">
        <span class="arrow-placeholder"></span>
        关键帧
        <span class="kf-count">{{ track.keyframes?.length ?? 0 }}</span>
        <span class="kf-hint">在时间轴上点击菱形编辑</span>
      </div>
      <div class="kf-list">
        <div v-if="!track.keyframes?.length" class="kf-empty">
          暂无关键帧
        </div>
        <div v-for="(kf, i) in track.keyframes" :key="i" class="kf-item">
          <span class="kf-time">{{ kf.time.toFixed(2) }}s</span>
          <span class="kf-easing">{{ kf.easing || 'linear' }}</span>
          <span class="kf-summary">{{ kfSummary(kf) }}</span>
        </div>
      </div>
    </div>

    <div class="panel-actions">
      <button class="btn-danger" @click="emit('delete')">删除轨道节点</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import type { TrackNode, Keyframe, MotionPath, TrackLoop } from '../../types/project'
import { useMapPicker } from '../../composables/useMapPicker'
import PointListEditor from './editors/PointListEditor.vue'

const props = defineProps<{
  track:             TrackNode
  objectName:        string
  followPosition?:   boolean   // true 时禁止添加路径
  disableMotionPath?: boolean  // true 时完全隐藏运动路径区块（如趋势箭头）
  totalDuration?:      number
}>()

const emit = defineEmits<{
  update: [updates: Partial<TrackNode>]
  delete: []
}>()

const picker = useMapPicker()
const showMotion = ref(!!props.track.motion?.points?.length)
const showLoop = ref(false)

watch(
  () => props.track.id,
  () => {
    showMotion.value = !!props.track.motion?.points?.length
  }
)

function updateMotion(key: keyof MotionPath, value: any) {
  emit('update', {
    motion: { points: [], ...props.track.motion, [key]: value } as MotionPath
  })
}

function updateTrailStyle(key: 'color' | 'width' | 'dashPattern', value: any) {
  emit('update', {
    motion: {
      ...props.track.motion,
      trailStyle: { ...props.track.motion?.trailStyle, [key]: value }
    } as MotionPath
  })
}

function updateLoop(patch: Partial<TrackLoop>) {
  emit('update', {
    loop: { enabled: true, mode: 'pingpong', period: 1, ...props.track.loop, ...patch }
  })
}

function toggleExtendToEnd(enabled: boolean) {
  const patch: Partial<TrackNode> = { extendToEnd: enabled }
  if (enabled) {
    patch.duration = Math.max(0.1, (props.totalDuration ?? props.track.startTime + props.track.duration) - props.track.startTime)
  }
  emit('update', patch)
}

function updateMotionPoints(points: { lon: number; lat: number; height?: number }[]) {
  emit('update', {
    motion: { ...props.track.motion, points } as MotionPath
  })
}

function clearPath() {
  emit('update', { motion: undefined })
}

function startDrawPath() {
  // 起点自动设为轨道块的 baseTransform 位置（或对象默认位置）
  const origin = props.track.baseTransform
  const initialPoints: { lon: number; lat: number }[] = (origin?.lon !== undefined && origin?.lat !== undefined)
    ? [{ lon: origin.lon, lat: origin.lat }]
    : []

  picker.startMulti(
    (points) => {
      emit('update', {
        motion: {
          points,
          interpolation: props.track.motion?.interpolation ?? 'linear',
          tension:        props.track.motion?.tension ?? 0.5,
          iterations:     props.track.motion?.iterations ?? 3,
          followHeading:  props.track.motion?.followHeading ?? false,
        }
      })
    },
    '左键加点，右键撤销，双击完成路径',
    initialPoints
  )
}

function kfSummary(kf: Keyframe): string {
  const parts: string[] = []
  if (kf.transform && Object.values(kf.transform).some(v => v !== undefined)) parts.push('位置')
  if (kf.offset && Object.values(kf.offset).some(v => v !== undefined)) parts.push('偏移')
  if (kf.style && Object.values(kf.style).some(v => v !== undefined)) parts.push('样式')
  if (kf.componentProps && Object.values(kf.componentProps).some(v => v !== undefined)) parts.push('属性')
  return parts.join(' · ') || '空'
}
</script>

<style scoped>
.track-panel {
  padding: 10px 12px;
  overflow-y: auto;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.panel-header {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(255,255,255,0.1);
}
.panel-header h3 { margin: 0; font-size: 13px; color: #fff; font-weight: 500; }
.obj-name { font-size: 11px; color: #888; }

.panel-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.panel-row label { font-size: 11px; color: #888; }
.panel-row input[type="number"] {
  width: 72px;
  padding: 4px 6px;
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 3px;
  color: #fff;
  font-size: 12px;
}
.panel-row input:disabled { opacity: 0.55; cursor: not-allowed; }
.unit { font-size: 11px; color: #555; }
.panel-row-compact { margin-top: -4px; padding-bottom: 6px; }
.checkbox-inline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #cfd7e6;
  font-size: 12px;
  cursor: pointer;
}
.hint-inline { font-size: 11px; color: #666; }

.subsection-title {
  font-size: 10px;
  color: rgba(255,255,255,0.3);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  padding: 4px 0 2px;
  border-top: 1px solid rgba(255,255,255,0.05);
  margin-top: 2px;
}

.color-input {
  width: 28px; height: 22px;
  padding: 1px; border: 1px solid #444;
  border-radius: 3px; cursor: pointer;
  background: none;
}
.color-val { font-size: 11px; color: #888; font-variant-numeric: tabular-nums; }

/* ─── 折叠分区 ─────────────────────────────────────────── */
.section { border-top: 1px solid rgba(255,255,255,0.06); padding-top: 2px; }
.section-hd {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 0 4px;
  font-size: 10px;
  color: rgba(255,255,255,0.35);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  cursor: pointer;
  user-select: none;
}
.section-hd:hover { color: rgba(255,255,255,0.6); }
.arrow { font-size: 9px; width: 10px; flex-shrink: 0; }
.arrow-placeholder { width: 10px; flex-shrink: 0; }

.section-bd {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-bottom: 6px;
}

.badge {
  margin-left: auto;
  font-size: 10px;
  background: rgba(74,158,255,0.15);
  color: #4a9eff;
  border-radius: 8px;
  padding: 0 6px;
  text-transform: none;
  letter-spacing: 0;
}
.badge-empty {
  margin-left: auto;
  font-size: 10px;
  color: rgba(255,255,255,0.2);
  text-transform: none;
  letter-spacing: 0;
}

.hint {
  font-size: 11px;
  color: rgba(255,255,255,0.3);
  line-height: 1.5;
}
.hint-warn {
  color: rgba(255,180,50,0.8);
  background: rgba(255,180,50,0.08);
  border: 1px solid rgba(255,180,50,0.2);
  border-radius: 4px;
  padding: 6px 8px;
}

.btn-set-path {
  padding: 5px 10px;
  background: rgba(74,158,255,0.12);
  border: 1px solid rgba(74,158,255,0.25);
  border-radius: 4px;
  color: #4a9eff;
  font-size: 12px;
  cursor: pointer;
  text-align: left;
}
.btn-set-path:hover { background: rgba(74,158,255,0.22); }

.path-info { font-size: 11px; color: rgba(255,255,255,0.5); }

.field-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.field-row label {
  font-size: 11px;
  color: rgba(255,255,255,0.45);
  min-width: 52px;
  flex-shrink: 0;
}
.field-row select {
  flex: 1;
  padding: 3px 6px;
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 3px;
  color: #e0e0e0;
  font-size: 11px;
}
.field-row select:focus { outline: none; border-color: rgba(74,158,255,0.5); }

.field-label-row {
  font-size: 10px;
  color: rgba(255,255,255,0.3);
  padding: 4px 0 2px;
}

.tension-row input[type="range"] {
  flex: 1;
  accent-color: #4a9eff;
  cursor: pointer;
}
.tension-val {
  font-size: 11px;
  color: #4a9eff;
  min-width: 28px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.toggle { display: flex; align-items: center; cursor: pointer; }
.toggle input { display: none; }
.toggle-track {
  width: 30px; height: 15px; border-radius: 8px;
  background: rgba(255,255,255,0.12); position: relative; transition: background 0.2s;
}
.toggle-track::after {
  content: ''; position: absolute; top: 2px; left: 2px;
  width: 11px; height: 11px; border-radius: 50%;
  background: rgba(255,255,255,0.4); transition: transform 0.2s, background 0.2s;
}
.toggle input:checked + .toggle-track { background: rgba(74,158,255,0.4); }
.toggle input:checked + .toggle-track::after { transform: translateX(15px); background: #4a9eff; }

.path-actions { display: flex; gap: 6px; }
.btn-edit-path, .btn-clear-path {
  flex: 1;
  padding: 4px 8px;
  border-radius: 3px;
  font-size: 11px;
  cursor: pointer;
  border: 1px solid;
}
.btn-edit-path {
  background: rgba(74,158,255,0.1);
  border-color: rgba(74,158,255,0.25);
  color: #4a9eff;
}
.btn-edit-path:hover { background: rgba(74,158,255,0.2); }
.btn-clear-path {
  background: rgba(231,76,60,0.1);
  border-color: rgba(231,76,60,0.25);
  color: #e74c3c;
}
.btn-clear-path:hover { background: rgba(231,76,60,0.2); }

/* ─── 关键帧 ─────────────────────────────────────────────── */
.kf-count {
  background: rgba(255,224,102,0.15);
  color: #ffe066;
  border-radius: 8px;
  padding: 0 5px;
  font-size: 10px;
}
.kf-hint { margin-left: auto; font-size: 10px; color: #555; text-transform: none; letter-spacing: 0; }
.kf-list { display: flex; flex-direction: column; gap: 2px; }
.kf-empty { font-size: 11px; color: #555; padding: 4px 0 6px; }
.kf-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 6px;
  background: rgba(255,255,255,0.03);
  border-radius: 3px;
  font-size: 11px;
}
.kf-time { color: #ffe066; font-weight: 500; min-width: 40px; font-variant-numeric: tabular-nums; }
.kf-easing { color: #666; min-width: 60px; }
.kf-summary { color: #555; }

.panel-actions {
  padding-top: 8px;
  border-top: 1px solid rgba(255,255,255,0.08);
  margin-top: auto;
}
.btn-danger {
  width: 100%;
  padding: 6px 12px;
  background: rgba(231,76,60,0.12);
  border: 1px solid rgba(231,76,60,0.25);
  border-radius: 4px;
  color: #e74c3c;
  font-size: 12px;
  cursor: pointer;
}
.btn-danger:hover { background: rgba(231,76,60,0.22); }
</style>
