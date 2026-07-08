<template>
  <div class="okf-panel">
    <div class="panel-header">
      <h3>关键帧</h3>
      <span class="obj-name">{{ object.name }}</span>
    </div>

    <!-- 时间 -->
    <div class="panel-row">
      <label>时间</label>
      <input type="number" :value="kf.time" step="0.1" min="0"
        @change="emit('update', { time: parseFloat(($event.target as HTMLInputElement).value) })" />
      <span class="unit">秒</span>
    </div>

    <!-- 可见性 -->
    <div class="section">
      <label class="section-toggle">
        <input type="checkbox" :checked="kf.visible !== undefined"
          @change="toggleVisible(($event.target as HTMLInputElement).checked)" />
        <span class="toggle-label">可见性</span>
        <span v-if="kf.visible !== undefined" class="badge">{{ kf.visible ? '显示' : '隐藏' }}</span>
      </label>
      <div v-if="kf.visible !== undefined" class="section-bd">
        <div class="field-row">
          <label>显示</label>
          <input type="checkbox" :checked="kf.visible"
            @change="emit('update', { visible: ($event.target as HTMLInputElement).checked })" />
        </div>
      </div>
    </div>

    <!-- 位置 -->
    <div class="section">
      <div v-if="followsParent" class="follows-parent-notice">
        位置由父对象驱动，取消"追随父对象"后可独立设置位置关键帧
      </div>
      <template v-else>
      <label class="section-toggle">
        <input type="checkbox" :checked="!!kf.position"
          @change="togglePosition(($event.target as HTMLInputElement).checked)" />
        <span class="toggle-label">位置</span>
        <span v-if="kf.position" class="badge">已设</span>
      </label>
      <div v-if="kf.position" class="section-bd">
        <div class="field-row">
          <label>经度</label>
          <input type="number" :value="kf.position.lon" step="0.0001"
            @change="updatePosition({ lon: parseFloat(($event.target as HTMLInputElement).value) })" />
          <label>纬度</label>
          <input type="number" :value="kf.position.lat" step="0.0001"
            @change="updatePosition({ lat: parseFloat(($event.target as HTMLInputElement).value) })" />
        </div>
        <div class="field-row">
          <label>高度</label>
          <input type="number" :value="kf.position.height ?? 0" step="100"
            @change="updatePosition({ height: parseFloat(($event.target as HTMLInputElement).value) })" />
          <label>缓动</label>
          <select :value="kf.position.easing ?? 'linear'"
            @change="updatePosition({ easing: ($event.target as HTMLSelectElement).value as any })">
            <option value="linear">线性</option>
            <option value="ease-in">缓入</option>
            <option value="ease-out">缓出</option>
            <option value="ease-in-out">缓入出</option>
            <option value="step">阶跃</option>
          </select>
        </div>

        <!-- 路径驱动（仅当有下一个位置关键帧时显示） -->
        <template v-if="hasNextPosKf">
          <div class="section-divider" />
          <div class="field-row">
            <label>路径驱动</label>
            <input type="checkbox" :checked="!!outgoingPathConfig"
              @change="toggleOutgoingPath(($event.target as HTMLInputElement).checked)" />
            <span v-if="outgoingPathConfig" class="badge">
              {{ outgoingPathConfig.points?.length ?? 0 }} 个路径点
            </span>
          </div>
          <template v-if="outgoingPathConfig">
            <div class="field-row path-actions">
              <button class="btn-path-draw" @click="emit('draw-path')">✏ 在地图绘制</button>
              <button class="btn-path-clear" @click="clearOutgoingPath"
                :disabled="!outgoingPathConfig.points?.length">清除点</button>
            </div>
            <div class="field-row">
              <label>插值</label>
              <select :value="outgoingPathConfig.interpolation ?? 'linear'"
                @change="updateOutgoingPath({ interpolation: ($event.target as HTMLSelectElement).value as any })">
                <option value="linear">线性</option>
                <option value="chaikin">折角平滑</option>
                <option value="smooth">曲线（Catmull-Rom）</option>
                <option value="bspline">B样条</option>
              </select>
            </div>
            <div class="field-row">
              <label>朝向对齐</label>
              <input type="checkbox" :checked="outgoingPathConfig.followHeading ?? false"
                @change="updateOutgoingPath({ followHeading: ($event.target as HTMLInputElement).checked })" />
            </div>
            <div class="field-row">
              <label>轨迹线</label>
              <select :value="outgoingPathConfig.showTrail ?? 'none'"
                @change="updateOutgoingPath({ showTrail: ($event.target as HTMLSelectElement).value as any })">
                <option value="none">不显示</option>
                <option value="full">完整路径</option>
                <option value="history">已走过的</option>
              </select>
            </div>
          </template>
        </template>
        <div v-else-if="kf.position" class="path-no-next">下一位置关键帧不存在，无法设置路径</div>
      </div>
      </template>
    </div>

    <!-- 样式 -->
    <div class="section">
      <label class="section-toggle">
        <input type="checkbox" :checked="!!kf.style"
          @change="toggleStyle(($event.target as HTMLInputElement).checked)" />
        <span class="toggle-label">样式</span>
        <span v-if="kf.style" class="badge">已设</span>
      </label>
      <div v-if="kf.style" class="section-bd">
        <div class="field-row">
          <label>不透明度</label>
          <input type="number" :value="kf.style.opacity ?? 1" step="0.1" min="0" max="1"
            @change="updateStyle({ opacity: parseFloat(($event.target as HTMLInputElement).value) })" />
        </div>
        <div class="field-row">
          <label>颜色</label>
          <input type="color" :value="kf.style.color ?? '#ffffff'"
            @change="updateStyle({ color: ($event.target as HTMLInputElement).value })" />
        </div>
      </div>
    </div>

    <!-- 组件属性 -->
    <template v-if="componentOptions.length">
      <div v-for="opt in componentOptions" :key="opt.index" class="section">
        <label class="section-toggle">
          <input type="checkbox" :checked="hasComponentKF(opt.index)"
            @change="toggleComponent(opt.index, ($event.target as HTMLInputElement).checked)" />
          <span class="toggle-label">{{ opt.label }}</span>
          <span v-if="hasComponentKF(opt.index)" class="badge">已设</span>
        </label>
        <div v-if="hasComponentKF(opt.index)" class="section-bd">
          <div class="field-row" v-for="field in opt.fields" :key="field.key">
            <label>{{ field.label }}</label>
            <input type="number"
              :value="componentValue(opt.index, field.key) ?? field.default"
              :step="field.step"
              @change="updateComponentProp(opt.index, field.key, parseFloat(($event.target as HTMLInputElement).value))" />
          </div>
        </div>
      </div>
    </template>

    <!-- 循环 -->
    <div class="section">
      <label class="section-toggle">
        <input type="checkbox" :checked="!!kf.loop"
          @change="changeLoopRole(($event.target as HTMLInputElement).checked ? 'start' : '')" />
        <span class="toggle-label">循环</span>
        <span v-if="kf.loop" class="badge">{{ kf.loop.role === 'start' ? '起点' : '终点' }}</span>
      </label>
      <div v-if="kf.loop" class="section-bd">
        <div class="field-row">
          <label>角色</label>
          <select :value="kf.loop.role" @change="changeLoopRole(($event.target as HTMLSelectElement).value)">
            <option value="start">循环起点</option>
            <option value="end">循环终点</option>
          </select>
        </div>
        <div class="field-row">
          <label>配对帧</label>
          <select :value="kf.loop.pairId" @change="updateLoop({ pairId: ($event.target as HTMLSelectElement).value })">
            <option value="">选择…</option>
            <option v-for="o in pairCandidates" :key="o.id" :value="o.id">{{ o.label }}</option>
          </select>
        </div>
        <template v-if="kf.loop.role === 'start'">
          <div class="field-row">
            <label>周期</label>
            <input type="number" :value="kf.loop.period ?? 1" step="0.1" min="0.1"
              @change="updateLoop({ period: parseFloat(($event.target as HTMLInputElement).value) })" />
            <span class="unit">秒</span>
          </div>
          <div class="field-row">
            <label>模式</label>
            <select :value="kf.loop.mode ?? 'repeat'"
              @change="updateLoop({ mode: ($event.target as HTMLSelectElement).value as any })">
              <option value="repeat">重复</option>
              <option value="pingpong">往复</option>
            </select>
          </div>
        </template>
        <div class="field-row">
          <label>目标</label>
          <label class="cb"><input type="checkbox" :checked="kf.loop.targets.includes('position')" @change="toggleTarget('position')" /> 位置</label>
          <label class="cb"><input type="checkbox" :checked="kf.loop.targets.includes('style')" @change="toggleTarget('style')" /> 样式</label>
          <label class="cb"><input type="checkbox" :checked="kf.loop.targets.includes('components')" @change="toggleTarget('components')" /> 组件</label>
        </div>
      </div>
    </div>

    <button class="delete-btn" @click="emit('delete')">删除关键帧</button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { ObjectKF, SceneObject, PositionKF, StyleKF, ComponentKF, LoopMarker, PathConfig } from '../../types/project'

const props = defineProps<{
  keyframe:           ObjectKF
  object:             SceneObject
  followsParent?:     boolean      // 追随父对象时禁用位置关键帧
  hasNextPosKf?:      boolean      // 是否有下一个位置关键帧（决定是否显示路径驱动）
  outgoingPathConfig?: PathConfig | null  // 下一关键帧的 incomingPath（从本帧到下一帧的路径）
}>()

const emit = defineEmits<{
  update:               [patch: Partial<ObjectKF>]
  delete:               []
  'draw-path':          []                          // 请求在地图上绘制路径
  'update-outgoing-path': [config: PathConfig | null]  // 更新/清除路径配置
}>()

const kf = computed(() => props.keyframe)

// 按组件类型过滤可动画字段
interface FieldDef { key: keyof import('../../types/project').ComponentProps; label: string; step: number; default: number }
const componentOptions = computed(() => {
  const opts: { index: number; label: string; fields: FieldDef[] }[] = []
  ;(props.object.components ?? []).forEach((comp, index) => {
    let fields: FieldDef[] = []
    switch (comp.type) {
      case 'circle':  fields = [{ key: 'radius', label: '半径', step: 100, default: 1000 }]; break
      case 'line': case 'railway': case 'blockade':
        fields = [
          { key: 'drawProgress', label: '绘制进度', step: 0.05, default: 1 },
          { key: 'width', label: '线宽', step: 1, default: 2 },
        ]; break
      case 'tactical':
        fields = [
          { key: 'drawProgress', label: '绘制进度', step: 0.05, default: 1 },
          { key: 'flowSpeed', label: '流速', step: 0.1, default: 0.6 },
        ]; break
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      case 'label': case 'symbol' as any: fields = [{ key: 'fontSize', label: '字号', step: 1, default: 14 }]; break
      case 'icon': case 'model':   fields = [{ key: 'iconScale', label: '缩放', step: 0.1, default: 1 }]; break
      default: return
    }
    opts.push({ index, label: `${index}: ${comp.type}`, fields })
  })
  return opts
})

const pairCandidates = computed(() =>
  (props.object.keyframes ?? [])
    .filter(k => k.id !== kf.value.id)
    .map(k => ({ id: k.id, label: `${k.time.toFixed(2)}s` }))
)

function toggleVisible(on: boolean) {
  emit('update', { visible: on ? true : undefined })
}

function togglePosition(on: boolean) {
  emit('update', { position: on
    ? { lon: props.object.transform.lon ?? 0, lat: props.object.transform.lat ?? 0, height: props.object.transform.height }
    : undefined })
}
function updatePosition(patch: Partial<PositionKF>) {
  emit('update', { position: { ...(kf.value.position as PositionKF), ...patch } })
}

// ── 路径驱动（outgoing path = 下一关键帧的 incomingPath）──
function toggleOutgoingPath(on: boolean) {
  emit('update-outgoing-path', on ? { points: [] } : null)
}
function updateOutgoingPath(patch: Partial<PathConfig>) {
  const base = props.outgoingPathConfig ?? { points: [] }
  emit('update-outgoing-path', { ...base, ...patch })
}
function clearOutgoingPath() {
  emit('update-outgoing-path', { ...(props.outgoingPathConfig ?? { points: [] }), points: [] })
}

function toggleStyle(on: boolean) {
  emit('update', { style: on ? { opacity: 1 } : undefined })
}
function updateStyle(patch: Partial<StyleKF>) {
  emit('update', { style: { ...(kf.value.style ?? {}), ...patch } })
}

function hasComponentKF(index: number): boolean {
  return !!kf.value.components?.some(c => c.index === index)
}
function toggleComponent(index: number, on: boolean) {
  const list = [...(kf.value.components ?? [])]
  if (on) list.push({ index, props: {} })
  else { const i = list.findIndex(c => c.index === index); if (i >= 0) list.splice(i, 1) }
  emit('update', { components: list })
}
function componentValue(index: number, key: string): number | undefined {
  return kf.value.components?.find(c => c.index === index)?.props[key as keyof ComponentKF['props']] as number | undefined
}
function updateComponentProp(index: number, key: string, value: number) {
  const list = (kf.value.components ?? []).map(c =>
    c.index === index ? { ...c, props: { ...c.props, [key]: value } } : c)
  emit('update', { components: list })
}

function changeLoopRole(role: string) {
  if (!role) { emit('update', { loop: undefined }); return }
  const base: LoopMarker = kf.value.loop
    ? { ...kf.value.loop, role: role as 'start' | 'end' }
    : { role: role as 'start' | 'end', pairId: '', targets: ['position'] }
  if (role === 'start' && base.period === undefined) base.period = 1
  emit('update', { loop: base })
}
function updateLoop(patch: Partial<LoopMarker>) {
  if (!kf.value.loop) return
  emit('update', { loop: { ...kf.value.loop, ...patch } })
}
function toggleTarget(target: 'position' | 'style' | 'components') {
  if (!kf.value.loop) return
  const targets = kf.value.loop.targets.includes(target)
    ? kf.value.loop.targets.filter(t => t !== target)
    : [...kf.value.loop.targets, target]
  updateLoop({ targets })
}
</script>

<style scoped>
.section-divider { height: 1px; background: rgba(255,255,255,0.08); margin: 6px 0; }
.path-actions { gap: 4px; }
.btn-path-draw { flex: 1; padding: 3px 6px; background: rgba(74,158,255,0.2); border: 1px solid rgba(74,158,255,0.4); border-radius: 3px; color: #7ec8ff; cursor: pointer; font-size: 11px; }
.btn-path-draw:hover { background: rgba(74,158,255,0.35); }
.btn-path-clear { padding: 3px 6px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); border-radius: 3px; color: #aaa; cursor: pointer; font-size: 11px; }
.btn-path-clear:disabled { opacity: 0.4; cursor: default; }
.path-no-next { font-size: 10px; color: #666; padding: 2px 0; }
.follows-parent-notice {
  font-size: 11px;
  color: #888;
  padding: 4px 6px;
  background: rgba(255,255,255,0.04);
  border-radius: 4px;
  border-left: 2px solid #555;
  margin: 4px 0;
}
.okf-panel { padding: 8px; color: #ddd; font-size: 12px; }
.panel-header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; }
.panel-header h3 { margin: 0; font-size: 13px; }
.obj-name { color: #888; font-size: 11px; }
.panel-row { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; flex-wrap: wrap; }
.panel-row label, .field-row label { color: #aaa; min-width: 40px; }
.unit { color: #777; }
input[type=number], select { background: #16213e; border: 1px solid rgba(255,255,255,0.12); color: #fff; border-radius: 3px; padding: 2px 4px; width: 80px; }
input[type=color] { width: 40px; height: 24px; background: none; border: 1px solid rgba(255,255,255,0.12); }
.section { border: 1px solid rgba(255,255,255,0.08); border-radius: 4px; margin-bottom: 6px; overflow: hidden; }
.section-toggle {
  display: flex; align-items: center; gap: 6px;
  padding: 5px 8px; cursor: pointer;
  background: rgba(255,255,255,0.03);
  user-select: none;
}
.section-toggle input[type=checkbox] { cursor: pointer; flex-shrink: 0; }
.toggle-label { flex: 1; color: #ccc; }
.section-bd { padding: 6px 8px; display: flex; flex-direction: column; gap: 6px; border-top: 1px solid rgba(255,255,255,0.06); }
.field-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.cb { display: inline-flex; align-items: center; gap: 3px; color: #ccc; cursor: pointer; }
.badge { background: rgba(46,204,113,0.25); color: #2ecc71; padding: 1px 6px; border-radius: 8px; font-size: 10px; }
.badge-empty { color: #666; font-size: 10px; }
.comp-block { border-top: 1px dashed rgba(255,255,255,0.08); padding-top: 6px; }
.delete-btn { width: 100%; margin-top: 8px; padding: 6px; background: rgba(231,76,60,0.15); border: 1px solid rgba(231,76,60,0.4); color: #e74c3c; border-radius: 4px; cursor: pointer; }
.delete-btn:hover { background: rgba(231,76,60,0.3); }
</style>
