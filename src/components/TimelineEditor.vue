<template>
  <div class="timeline-editor">
    <!-- 控制栏 -->
    <div class="timeline-controls">
      <button class="ctrl-btn" @click="togglePlay">{{ isPlaying ? '⏸' : '▶' }}</button>
      <button class="ctrl-btn" @click="emit('seek', 0)">⏹</button>
      <span class="time-display">{{ formatTime(currentTime) }} / {{ formatTime(totalDuration) }}</span>
      <div class="ctrl-sep"></div>
      <button class="ctrl-btn ctrl-btn-act" title="在当前时间新增幕" @click="emit('add-act', currentTime)">
        <span class="ctrl-icon">＋</span><span>幕</span>
      </button>
      <button
        class="ctrl-btn ctrl-btn-kf"
        :disabled="!selectedObject"
        :title="selectedObject ? '在当前时间为选中对象添加关键帧' : '请先选中一个对象'"
        @click="onAddKeyframe"
      >◆ 关键帧</button>
      <div class="ctrl-sep"></div>
      <button class="ctrl-btn zoom-btn" @click="zoomOut">－</button>
      <span class="zoom-value">{{ (zoom * 100).toFixed(0) }}%</span>
      <button class="ctrl-btn zoom-btn" @click="zoomIn">＋</button>
    </div>

    <!-- 刻度尺 -->
    <div class="timeline-ruler">
      <div class="track-label-col"></div>
      <div class="ruler-ticks" ref="rulerEl">
        <div
          v-for="tick in timelineTicks"
          :key="tick"
          class="tick"
          :style="{ left: `${timeToPercent(tick)}%` }"
        >
          <div class="tick-mark"></div>
          <div class="tick-label">{{ formatTime(tick) }}</div>
        </div>
        <div
          class="playhead-pointer"
          :style="{ left: `${timeToPercent(currentTime)}%` }"
          @mousedown.stop="startDragPlayhead"
        ></div>
      </div>
    </div>

    <!-- 轨道区域 -->
    <div class="tracks-viewport" @wheel.prevent="onWheel">

      <!-- 幕轨道 -->
      <div class="track">
        <div class="track-label">幕</div>
        <div class="track-content" @mousedown="onTrackBgClick">
          <div
            v-for="(act, i) in acts"
            :key="act.seq"
            class="act-block"
            :class="{
              selected: selectedType === 'act' && selectedId === `act-${act.seq}`,
              dragging: isDragging && dragSeq === act.seq && (dragKind === 'move-act' || dragKind === 'resize-act')
            }"
            :style="actBlockStyle(act)"
            @mousedown.stop="startDragAct(act.seq, act.startTime, act.duration, $event)"
          >
            <span class="block-label">{{ act.title || `幕 ${act.seq}` }}</span>
            <div class="resize-handle" @mousedown.stop="startResizeAct(act.seq, act.startTime, act.duration, $event)"></div>
          </div>
          <div class="playhead-line" :style="{ left: `${timeToPercent(currentTime)}%` }"></div>
        </div>
      </div>

      <!-- 相机轨道 -->
      <div class="track">
        <div class="track-label">📷 相机</div>
        <div class="track-content" @mousedown="onTrackBgClick">
          <div
            v-for="cam in cameraTrack"
            :key="cam.id"
            class="camera-block"
            :class="{ selected: isCameraBlockSelected(cam) }"
            :style="blockStyle(cam.startTime, cam.duration)"
            @mousedown.stop="startDragBlock(cam.id, cam.startTime, cam.duration, $event)"
            @dblclick.stop="emit('fly-to', cam.id)"
          >
            <span class="block-label">📷</span>
            <div class="resize-handle" @mousedown.stop="startResize(cam.id, cam.startTime, cam.duration, $event)"></div>
          </div>
          <!-- 过渡区间叠加块（运动从 startTime-duration 开始，在 startTime 完成） -->
          <div
            v-for="cam in cameraTrack.filter(c => c.transition?.type === 'fly' && (c.transition.duration ?? 0) > 0)"
            :key="'trans-' + cam.id"
            class="camera-transition-overlay"
            :style="transitionBlockStyle(cam)"
            :title="`飞行过渡 ${cam.transition!.duration}s · ${cam.transition!.flyMode ?? 'direct'}`"
          ></div>
          <div class="playhead-line" :style="{ left: `${timeToPercent(currentTime)}%` }"></div>
        </div>
      </div>

      <!-- 对象轨道区（选中对象时显示） -->
      <template v-if="objectRows.length">
        <div class="track-section-divider">
          <span class="track-section-label">{{ objectRows.length === 1 ? objectRows[0].obj.name : '对象时间轴' }}</span>
        </div>
        <div
          v-for="row in objectRows"
          :key="row.obj.id"
          class="track track-obj"
          :class="{ active: isObjectRowActive(row.obj) }"
        >
          <div
            class="track-label track-label-obj"
            :style="{ paddingLeft: `${8 + row.depth * 12}px` }"
            :class="{ active: isObjectRowActive(row.obj) }"
            :title="row.obj.name"
          >
            <span class="obj-label-icon">{{ objIcon(row.obj) }}</span>
            <span class="obj-label-name">{{ row.obj.name }}</span>
          </div>
          <div class="track-content" :class="{ active: isObjectRowActive(row.obj) }" @dblclick="onObjTrackDblClick(row.obj.id, $event)">
            <!-- 轨道中心线 -->
            <div class="kf-rail"></div>
            <template v-if="isCameraObject(row.obj)">
              <div
                v-for="kf in cameraTrackKeyframes(row.obj)"
                :key="`${kf.trackId}:${kf.index}:${kf.time}`"
                class="kf-diamond"
                :class="{
                  loop: false,
                  selected: selectedType === 'keyframe' && selectedId === `${row.obj.id}:${kf.trackId}:${kf.index}`,
                  hovered: hoveredKfId === `${row.obj.id}:${kf.trackId}:${kf.index}`
                }"
                :style="{ left: `${timeToPercent(kf.absTime)}%` }"
                :title="cameraKfTitle(kf)"
                @mouseenter="hoveredKfId = `${row.obj.id}:${kf.trackId}:${kf.index}`"
                @mouseleave="hoveredKfId = null"
                @mousedown.stop="emit('select-keyframe', { objectId: row.obj.id, trackId: kf.trackId, index: kf.index })"
                @click.stop="emit('select-keyframe', { objectId: row.obj.id, trackId: kf.trackId, index: kf.index })"
                @dblclick.stop="emit('seek', kf.absTime)"
              ></div>
            </template>
            <template v-else>
              <!-- 可见窗口高亮段 -->
              <div
                v-for="(win, wi) in visibleWindows(row.obj)"
                :key="'win-' + wi"
                class="kf-visible-window"
                :style="{ left: `${timeToPercent(win.start)}%`, width: `${((win.end - win.start) / viewDuration) * 100}%` }"
              ></div>
              <!-- 循环对连线 -->
              <div
                v-for="(seg, si) in loopSegments(row.obj)"
                :key="'loop-' + si"
                class="kf-loop-line"
                :style="{ left: `${timeToPercent(seg.start)}%`, width: `${((seg.end - seg.start) / viewDuration) * 100}%` }"
              ></div>
              <!-- 关键帧菱形 -->
              <div
                v-for="kf in objectKeyframes(row.obj)"
                :key="kf.id"
                class="kf-diamond"
                :class="{
                  loop: !!kf.loop,
                  selected: isObjectKeyframeSelected(row.obj.id, kf.id),
                  hovered: hoveredKfId === `${row.obj.id}:${kf.id}`
                }"
                :style="{ left: `${timeToPercent(kf.time)}%` }"
                :title="kfTitle(kf)"
                @mouseenter="hoveredKfId = `${row.obj.id}:${kf.id}`"
                @mouseleave="hoveredKfId = null"
                @mousedown.stop="startDragKF(row.obj.id, kf, $event)"
                @click.stop="emit('select-keyframe-id', { objectId: row.obj.id, kfId: kf.id })"
                @dblclick.stop="emit('seek', kf.time)"
              ></div>
            </template>
            <div class="playhead-line" :style="{ left: `${timeToPercent(currentTime)}%` }"></div>
          </div>
        </div>
      </template>

    </div>

    <!-- 底部滚动条 -->
    <div class="scrollbar-row">
      <div class="track-label-col"></div>
      <div class="scrollbar-track">
        <input
          class="scrollbar-slider"
          type="range"
          min="0"
          :max="maxViewStart"
          step="0.1"
          :value="viewStart"
          @input="e => viewStart = parseFloat((e.target as HTMLInputElement).value)"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { CameraNode, Act, SceneObject, ObjectKF, Keyframe, TrackNode } from '../types/project'

const props = defineProps<{
  currentTime:    number
  totalDuration:  number
  isPlaying:      boolean
  cameraTrack:    CameraNode[]
  acts:           Act[]
  selectedType:   string | null
  selectedId:     string | null
  selectedObject: SceneObject | null   // 选中对象，显示其 track
  timelineRootObject?: SceneObject | null // 时间轴上下文根：展开其子树用于同组对比
  pinnedObjects?: SceneObject[]        // 锚定到时间轴的对象，常驻显示
}>()

const emit = defineEmits<{
  play:               []
  pause:              []
  seek:               [time: number]
  'add-act':          [time: number]
  'select-act':       [id: string]
  'resize-act':       [payload: { seq: number; duration: number }]
  'move-act':         [payload: { seq: number; targetTime: number }]
  'select-camera':    [id: string]
  'resize-camera':    [payload: { id: string; duration: number; preview?: boolean }]
  'move-camera':      [payload: { id: string; startTime: number; preview?: boolean }]
  'select-track':     [payload: { objectId: string; trackId: string }]
  'select-keyframe':  [payload: { objectId: string; trackId: string; index: number }]
  'add-keyframe-at':  [payload: { objectId: string; trackId: string; time: number }]
  // 新关键帧系统
  'select-keyframe-id': [payload: { objectId: string; kfId: string }]
  'move-keyframe':      [payload: { objectId: string; kfId: string; time: number; preview?: boolean }]
  'add-object-keyframe':[payload: { objectId: string; time: number }]
  'fly-to':           [id: string]
  'resize-track':     [payload: { objectId: string; trackId: string; duration: number; preview?: boolean }]
  'move-track':       [payload: { objectId: string; trackId: string; startTime: number; preview?: boolean }]
  'add-track':        [payload: { objectId: string; startTime: number }]
  'commit-history':   []
}>()

const rulerEl = ref<HTMLElement>()
const zoom = ref(1)
const viewStart = ref(0)
const hoveredKfId = ref<string | null>(null)
const viewDuration = computed(() => props.totalDuration / zoom.value)
const maxViewStart = computed(() => Math.max(0, props.totalDuration - viewDuration.value))

function timeToPercent(t: number): number {
  return ((t - viewStart.value) / viewDuration.value) * 100
}

function blockStyle(startTime: number, duration: number) {
  return {
    left: `${timeToPercent(startTime)}%`,
    width: `${(duration / viewDuration.value) * 100}%`
  }
}

function transitionBlockStyle(cam: CameraNode) {
  const duration = cam.transition?.duration ?? 0
  if (cam._transitionTiming === 'outgoing') {
    const prev = cameraTrackWithPrev.value.find(item => item.cam.id === cam.id)?.prev
    const start = prev?.startTime ?? Math.max(0, cam.startTime - duration)
    const end = Math.min(cam.startTime, start + duration)
    return blockStyle(start, Math.max(0.0001, end - start))
  }
  return blockStyle(cam.startTime - duration, duration)
}

const cameraTrackWithPrev = computed(() =>
  props.cameraTrack.map((cam, index) => ({ cam, prev: props.cameraTrack[index - 1] }))
)

// 幕块：用 act.startTime + act.duration（正确的绝对时间）
function actBlockStyle(act: Act) {
  if (isDragging.value && dragSeq.value === act.seq) {
    const delta = pxToTime(dragCurrentX.value - dragStartX.value)
    if (dragKind.value === 'move-act') {
      return blockStyle(actMovePreviewStart(Math.max(0, dragOrigStart.value + delta)), dragOrigDuration.value)
    }
    if (dragKind.value === 'resize-act') {
      return blockStyle(dragOrigStart.value, Math.max(1, dragOrigDuration.value + delta))
    }
  }
  return blockStyle(act.startTime, act.duration)
}

function actMovePreviewStart(targetTime: number): number {
  const others = props.acts.filter(act => act.seq !== dragSeq.value)
  const insertIndex = findActInsertIndex(targetTime, others)
  return others.slice(0, insertIndex).reduce((sum, act) => sum + act.duration, 0)
}

function findActInsertIndex(time: number, acts: Act[]): number {
  const idx = acts.findIndex(act => time < act.startTime + act.duration)
  if (idx < 0) return acts.length
  const act = acts[idx]
  return time <= act.startTime ? idx : idx + 1
}

function isCameraBlockSelected(cam: CameraNode): boolean {
  if (props.selectedType !== 'keyframe' || !props.selectedId) return false
  const [, trackId, index] = props.selectedId.split(':')
  return cam.id === `${trackId}:kf-${index}`
}

const activeObjectId = computed(() => {
  if (!props.selectedId) return null
  if (props.selectedType === 'object') return props.selectedId
  if (props.selectedType === 'track' || props.selectedType === 'keyframe') {
    return props.selectedId.includes('::')
      ? props.selectedId.split('::')[0]
      : props.selectedId.split(':')[0]
  }
  return null
})

function isObjectRowActive(obj: SceneObject): boolean {
  return activeObjectId.value === obj.id
}

// ─── 对象轨道 ─────────────────────────────────────────────

// 时间轴对象行：展开上下文根对象的子树，用于父子/兄弟对象横向对比
interface FlatObjectRow {
  obj:   SceneObject
  depth: number
}

function flattenObject(obj: SceneObject, depth: number): FlatObjectRow[] {
  const rows: FlatObjectRow[] = [{ obj, depth }]
  if (obj.children?.length) {
    for (const child of obj.children) {
      rows.push(...flattenObject(child, depth + 1))
    }
  }
  return rows
}

const objectRows = computed<FlatObjectRow[]>(() => {
  const rows: FlatObjectRow[] = []
  const seen = new Set<string>()
  for (const obj of props.pinnedObjects ?? []) {
    for (const row of flattenObject(obj, 0)) {
      if (seen.has(row.obj.id)) continue
      seen.add(row.obj.id)
      rows.push(row)
    }
  }
  const root = props.timelineRootObject ?? props.selectedObject
  if (root) {
    for (const row of flattenObject(root, 0)) {
      if (seen.has(row.obj.id)) continue
      seen.add(row.obj.id)
      rows.push(row)
    }
  }
  return rows
})

function objIcon(obj: SceneObject): string {
  if (obj.space === 'camera') return '📷'
  const types = obj.components?.map(c => c.type) ?? []
  if (types.includes('camera')) return '📷'
  if (!types.length) return '📁'
  if (types.includes('circle') || types.includes('rings')) return '⬤'
  if (types.includes('polygon')) return '⬡'
  if (types.includes('line') || types.includes('railway') || types.includes('blockade')) return '─'
  if (types.includes('icon')) return '🖼'
  if (types.includes('label')) return '🏷'
  return '◆'
}

// ─── 新关键帧系统：对象行 ─────────────────────────────────

function objectKeyframes(obj: SceneObject): ObjectKF[] {
  return [...(obj.keyframes ?? [])].sort((a, b) => a.time - b.time)
}

function isCameraObject(obj: SceneObject): boolean {
  return obj.space === 'camera' || !!obj.components?.some(c => c.type === 'camera')
}

function cameraTrackFor(obj: SceneObject): TrackNode | null {
  return obj.track?.find(t => (t.keyframes?.some(kf => !!kf.cameraState) ?? false)) ?? null
}

function cameraTrackKeyframes(obj: SceneObject): Array<Keyframe & { absTime: number; trackId: string; index: number }> {
  const track = cameraTrackFor(obj)
  if (!track?.keyframes?.length) return []
  return track.keyframes
    .map((kf, index) => ({ ...kf, absTime: track.startTime + kf.time, trackId: track.id, index }))
    .filter(kf => !!kf.cameraState)
}

function kfTitle(kf: ObjectKF): string {
  const parts: string[] = [`${kf.time.toFixed(2)}s`]
  if (kf.visible !== undefined) parts.push(kf.visible ? '显示' : '隐藏')
  if (kf.position) parts.push('位置')
  if (kf.style) parts.push('样式')
  if (kf.components?.length) parts.push('组件')
  if (kf.loop) parts.push(kf.loop.role === 'start' ? '循环起' : '循环止')
  return parts.join(' · ')
}

function isObjectKeyframeSelected(objectId: string, kfId: string): boolean {
  if (props.selectedType !== 'keyframe' || !props.selectedId) return false
  return props.selectedId === `${objectId}::${kfId}` || props.selectedId === `${objectId}:${kfId}`
}

function cameraKfTitle(kf: Keyframe & { absTime: number; trackId: string; index: number }): string {
  const parts = [`${kf.absTime.toFixed(2)}s`]
  if (kf.cameraState?.transition?.type === 'fly') parts.push(`飞行 ${kf.cameraState.transition.duration ?? 0}s`)
  if (kf.cameraState?.transition?.type === 'cut') parts.push('切换')
  return parts.join(' · ')
}

// 可见窗口：成对的 visible:true → visible:false 区间
function visibleWindows(obj: SceneObject): { start: number; end: number }[] {
  const visKFs = objectKeyframes(obj).filter(k => k.visible !== undefined)
  const wins: { start: number; end: number }[] = []
  let openStart: number | null = null
  for (const k of visKFs) {
    if (k.visible && openStart === null) openStart = k.time
    else if (!k.visible && openStart !== null) {
      wins.push({ start: openStart, end: k.time })
      openStart = null
    }
  }
  if (openStart !== null) wins.push({ start: openStart, end: props.totalDuration })
  return wins
}

// 循环对：start/end 配对的连线区间
function loopSegments(obj: SceneObject): { start: number; end: number }[] {
  const kfs = objectKeyframes(obj)
  const segs: { start: number; end: number }[] = []
  for (const start of kfs.filter(k => k.loop?.role === 'start')) {
    const end = kfs.find(k => k.loop?.role === 'end' && k.loop.pairId === start.id)
    if (end) segs.push({ start: start.time, end: end.time })
  }
  return segs
}

let lastDblClickTime = 0
function onObjTrackDblClick(objectId: string, e: MouseEvent) {
  const target = e.target as HTMLElement
  // 不在菱形上、且距上次拖拽结束超过 300ms 才新建关键帧
  if (target.closest('.kf-diamond')) return
  const now = Date.now()
  if (now - lastKFDragEndTime < 300) return
  if (now - lastDblClickTime < 400) return   // 防连击
  lastDblClickTime = now
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const time = Math.max(0, viewStart.value + ((e.clientX - rect.left) / rect.width) * viewDuration.value)
  const obj = objectRows.value.find(row => row.obj.id === objectId)?.obj
  const cameraTrack = obj ? cameraTrackFor(obj) : null
  if (obj && cameraTrack) {
    emit('add-keyframe-at', {
      objectId,
      trackId: cameraTrack.id,
      time: parseFloat(Math.max(0, Math.min(time - cameraTrack.startTime, cameraTrack.duration)).toFixed(3)),
    })
    return
  }
  emit('add-object-keyframe', { objectId, time: parseFloat(time.toFixed(3)) })
}

// 拖拽关键帧菱形
let lastKFDragEndTime = 0
const kfDragObjectId = ref('')
const kfDragId = ref('')
const kfDragOrigTime = ref(0)

function startDragKF(objectId: string, kf: ObjectKF, e: MouseEvent) {
  isDragging.value = true
  dragKind.value = 'move-kf'
  kfDragObjectId.value = objectId
  kfDragId.value = kf.id
  kfDragOrigTime.value = kf.time
  dragStartX.value = e.clientX
  dragCurrentX.value = e.clientX
  emit('select-keyframe-id', { objectId, kfId: kf.id })
  document.addEventListener('mousemove', onMouseMove)
  document.addEventListener('mouseup', onMouseUp)
}

const timelineTicks = computed(() => {
  const vd = viewDuration.value
  const interval = vd <= 20 ? 2 : vd <= 60 ? 5 : vd <= 150 ? 10 : vd <= 400 ? 30 : 60
  const start = Math.floor(viewStart.value / interval) * interval
  const ticks: number[] = []
  for (let t = start; t <= viewStart.value + vd + interval; t += interval) {
    if (t >= 0) ticks.push(t)
  }
  return ticks
})

function formatTime(s: number): string {
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}

function togglePlay() {
  if (props.isPlaying) emit('pause')
  else emit('play')
}

function applyZoom(newZoom: number, anchorRatio = 0.5) {
  newZoom = Math.max(0.1, Math.min(8, newZoom))
  const anchorTime = viewStart.value + anchorRatio * viewDuration.value
  zoom.value = newZoom
  const newVD = props.totalDuration / zoom.value
  viewStart.value = Math.max(0, Math.min(anchorTime - anchorRatio * newVD, maxViewStart.value))
}

function zoomIn() { applyZoom(zoom.value * 1.25) }
function zoomOut() { applyZoom(zoom.value / 1.25) }

function onWheel(e: WheelEvent) {
  const rect = rulerEl.value?.getBoundingClientRect()
  const anchorRatio = rect ? Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) : 0.5
  applyZoom(zoom.value * (e.deltaY > 0 ? 0.85 : 1.18), anchorRatio)
}

function onTrackBgClick(e: MouseEvent) {
  const target = e.target as HTMLElement
  if (target.closest('.act-block,.camera-block,.resize-handle')) return
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const time = Math.max(0, viewStart.value + ((e.clientX - rect.left) / rect.width) * viewDuration.value)
  emit('seek', time)
}

function onObjTrackBgClick(objectId: string, e: MouseEvent) {
  const target = e.target as HTMLElement
  if (target.closest('.track-block,.resize-handle')) return
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const time = Math.max(0, viewStart.value + ((e.clientX - rect.left) / rect.width) * viewDuration.value)
  emit('add-track', { objectId, startTime: time })
}

// 拖拽
const isDragging = ref(false)
const dragKind = ref<'playhead' | 'move' | 'move-track' | 'move-act' | 'resize' | 'resize-track' | 'resize-act' | 'move-kf'>('playhead')
const dragId = ref('')
const dragSeq = ref(0)
const dragObjectId = ref('')
const dragStartX = ref(0)
const dragCurrentX = ref(0)
const dragOrigStart = ref(0)
const dragOrigDuration = ref(0)

function pxToTime(px: number): number {
  const w = rulerEl.value?.clientWidth || 1000
  return (px / w) * viewDuration.value
}

function startDragPlayhead(e: MouseEvent) {
  isDragging.value = true
  dragKind.value = 'playhead'
  dragStartX.value = e.clientX
  dragCurrentX.value = e.clientX
  dragOrigStart.value = props.currentTime
  document.addEventListener('mousemove', onMouseMove)
  document.addEventListener('mouseup', onMouseUp)
}

function startDragBlock(id: string, startTime: number, duration: number, e: MouseEvent) {
  isDragging.value = true
  dragKind.value = 'move'
  dragId.value = id
  dragStartX.value = e.clientX
  dragCurrentX.value = e.clientX
  dragOrigStart.value = startTime
  dragOrigDuration.value = duration
  emit('select-camera', id)
  document.addEventListener('mousemove', onMouseMove)
  document.addEventListener('mouseup', onMouseUp)
}

function startResize(id: string, startTime: number, duration: number, e: MouseEvent) {
  isDragging.value = true
  dragKind.value = 'resize'
  dragId.value = id
  dragStartX.value = e.clientX
  dragCurrentX.value = e.clientX
  dragOrigStart.value = startTime
  dragOrigDuration.value = duration
  document.addEventListener('mousemove', onMouseMove)
  document.addEventListener('mouseup', onMouseUp)
}

function startDragAct(seq: number, startTime: number, duration: number, e: MouseEvent) {
  isDragging.value = true
  dragKind.value = 'move-act'
  dragSeq.value = seq
  dragStartX.value = e.clientX
  dragCurrentX.value = e.clientX
  dragOrigStart.value = startTime
  dragOrigDuration.value = duration
  emit('select-act', `act-${seq}`)
  document.addEventListener('mousemove', onMouseMove)
  document.addEventListener('mouseup', onMouseUp)
}

function startResizeAct(seq: number, startTime: number, duration: number, e: MouseEvent) {
  isDragging.value = true
  dragKind.value = 'resize-act'
  dragSeq.value = seq
  dragStartX.value = e.clientX
  dragCurrentX.value = e.clientX
  dragOrigStart.value = startTime
  dragOrigDuration.value = duration
  emit('select-act', `act-${seq}`)
  document.addEventListener('mousemove', onMouseMove)
  document.addEventListener('mouseup', onMouseUp)
}

function startResizeTrack(objectId: string, trackId: string, startTime: number, duration: number, e: MouseEvent) {
  isDragging.value = true
  dragKind.value = 'resize-track'
  dragId.value = trackId
  dragObjectId.value = objectId
  dragStartX.value = e.clientX
  dragCurrentX.value = e.clientX
  dragOrigStart.value = startTime
  dragOrigDuration.value = duration
  document.addEventListener('mousemove', onMouseMove)
  document.addEventListener('mouseup', onMouseUp)
}

function startDragTrack(objectId: string, trackId: string, startTime: number, duration: number, e: MouseEvent) {
  isDragging.value = true
  dragKind.value = 'move-track'
  dragId.value = trackId
  dragObjectId.value = objectId
  dragStartX.value = e.clientX
  dragCurrentX.value = e.clientX
  dragOrigStart.value = startTime
  dragOrigDuration.value = duration
  document.addEventListener('mousemove', onMouseMove)
  document.addEventListener('mouseup', onMouseUp)
}

// 当前激活的 track（selectedType === 'track' 时）
const activeTrackId = computed(() => {
  if (props.selectedType !== 'track' || !props.selectedId) return null
  return props.selectedId  // 格式 "{objectId}:{trackId}"
})

function onAddKeyframe() {
  if (!props.selectedObject) return
  const cameraTrack = cameraTrackFor(props.selectedObject)
  if (cameraTrack) {
    emit('add-keyframe-at', {
      objectId: props.selectedObject.id,
      trackId: cameraTrack.id,
      time: parseFloat(Math.max(0, Math.min(props.currentTime - cameraTrack.startTime, cameraTrack.duration)).toFixed(3)),
    })
    return
  }
  emit('add-object-keyframe', { objectId: props.selectedObject.id, time: parseFloat(props.currentTime.toFixed(3)) })
}

function onMouseMove(e: MouseEvent) {
  if (!isDragging.value) return
  dragCurrentX.value = e.clientX
  const delta = pxToTime(e.clientX - dragStartX.value)

  if (dragKind.value === 'playhead') {
    emit('seek', Math.max(0, dragOrigStart.value + delta))
  } else if (dragKind.value === 'resize') {
    const newDuration = Math.max(0.1, dragOrigDuration.value + delta)
    emit('resize-camera', { id: dragId.value, duration: newDuration, preview: true })
  } else if (dragKind.value === 'move') {
    const newStartTime = Math.max(0, dragOrigStart.value + delta)
    emit('move-camera', { id: dragId.value, startTime: newStartTime, preview: true })
  } else if (dragKind.value === 'resize-track') {
    const newDuration = Math.max(1, dragOrigDuration.value + delta)
    emit('resize-track', { objectId: dragObjectId.value, trackId: dragId.value, duration: newDuration, preview: true })
  } else if (dragKind.value === 'move-track') {
    const newStartTime = Math.max(0, dragOrigStart.value + delta)
    emit('move-track', { objectId: dragObjectId.value, trackId: dragId.value, startTime: newStartTime, preview: true })
  } else if (dragKind.value === 'move-kf') {
    const newTime = Math.max(0, parseFloat((kfDragOrigTime.value + delta).toFixed(3)))
    emit('move-keyframe', { objectId: kfDragObjectId.value, kfId: kfDragId.value, time: newTime, preview: true })
  }
}

function onMouseUp() {
  const needsHistoryCommit =
    isDragging.value &&
    ['resize', 'move', 'resize-track', 'move-track', 'move-kf'].includes(dragKind.value) &&
    Math.abs(dragCurrentX.value - dragStartX.value) > 0.5
  if (isDragging.value && dragKind.value === 'move-kf' && Math.abs(dragCurrentX.value - dragStartX.value) > 0.5) {
    const delta = pxToTime(dragCurrentX.value - dragStartX.value)
    const newTime = Math.max(0, parseFloat((kfDragOrigTime.value + delta).toFixed(3)))
    emit('move-keyframe', { objectId: kfDragObjectId.value, kfId: kfDragId.value, time: newTime })
  }
  if (isDragging.value && dragKind.value === 'move-act' && Math.abs(dragCurrentX.value - dragStartX.value) > 3) {
    const delta = pxToTime(dragCurrentX.value - dragStartX.value)
    emit('move-act', { seq: dragSeq.value, targetTime: Math.max(0, dragOrigStart.value + delta) })
  } else if (isDragging.value && dragKind.value === 'resize-act') {
    const delta = pxToTime(dragCurrentX.value - dragStartX.value)
    const duration = Math.max(1, dragOrigDuration.value + delta)
    if (Math.abs(duration - dragOrigDuration.value) > 0.01) {
      emit('resize-act', { seq: dragSeq.value, duration })
    }
  }
  if (needsHistoryCommit) emit('commit-history')
  if (isDragging.value && dragKind.value === 'move-kf') lastKFDragEndTime = Date.now()
  isDragging.value = false
  document.removeEventListener('mousemove', onMouseMove)
  document.removeEventListener('mouseup', onMouseUp)
}
</script>

<style scoped>
.timeline-editor {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #1a1a2e;
  color: #fff;
  overflow: hidden;
  user-select: none;
}
.timeline-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  background: #16213e;
  border-bottom: 1px solid rgba(255,255,255,0.08);
  flex-shrink: 0;
}
.ctrl-btn {
  padding: 4px 9px;
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 4px;
  color: #fff;
  font-size: 12px;
  cursor: pointer;
}
.ctrl-btn:hover { background: rgba(255,255,255,0.12); }
.ctrl-btn:disabled { opacity: 0.35; cursor: not-allowed; }
.ctrl-btn-kf { color: #ffe066; border-color: rgba(255,224,102,0.3); }
.ctrl-btn-kf:not(:disabled):hover { background: rgba(255,224,102,0.12); }
.ctrl-btn-act { display: inline-flex; align-items: center; gap: 4px; color: #c7e0ff; border-color: rgba(74,158,255,0.32); }
.ctrl-btn-act:hover { background: rgba(74,158,255,0.12); }
.ctrl-icon { font-size: 14px; line-height: 1; font-weight: 700; }
.ctrl-sep { width: 1px; height: 16px; background: rgba(255,255,255,0.1); margin: 0 2px; }
.time-display { font-size: 12px; color: #aaa; font-variant-numeric: tabular-nums; }
.zoom-value { font-size: 11px; color: #888; min-width: 36px; text-align: center; }

.timeline-ruler {
  display: flex;
  height: 24px;
  background: #16213e;
  border-bottom: 1px solid rgba(255,255,255,0.06);
  flex-shrink: 0;
}
.ruler-ticks {
  flex: 1;
  position: relative;
  overflow: hidden;
}
.tick {
  position: absolute;
  top: 0;
  transform: translateX(-50%);
}
.tick-mark { width: 1px; height: 6px; background: rgba(255,255,255,0.2); margin: 0 auto; }
.tick-label { font-size: 10px; color: #666; text-align: center; margin-top: 1px; }
.playhead-pointer {
  position: absolute;
  top: 0;
  width: 12px;
  height: 12px;
  background: #4a9eff;
  clip-path: polygon(50% 100%, 0 0, 100% 0);
  transform: translateX(-50%);
  cursor: ew-resize;
  z-index: 10;
}

.tracks-viewport {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
}
.track {
  display: flex;
  height: 48px;
  border-bottom: 1px solid rgba(255,255,255,0.05);
}
.track-obj {
  height: 28px;
}
.track-obj.active .track-label,
.track-obj.active .track-content {
  background: rgba(255,224,102,0.06);
}
.track-obj.active .track-label {
  color: #ffe8a3;
  border-right-color: rgba(255,224,102,0.22);
}
.track-obj.active .track-content {
  box-shadow: inset 0 0 0 1px rgba(255,224,102,0.18);
}
.track-label {
  width: 80px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 0 10px;
  font-size: 12px;
  color: #888;
  background: #16213e;
  border-right: 1px solid rgba(255,255,255,0.06);
}
.track-content {
  flex: 1;
  position: relative;
  overflow: hidden;
  cursor: crosshair;
}
.track-content.active {
  background: linear-gradient(90deg, rgba(255,224,102,0.04), transparent 18%);
}
.playhead-line {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: #4a9eff;
  pointer-events: none;
  z-index: 5;
}

.act-block, .camera-block {
  position: absolute;
  top: 3px;
  bottom: 3px;
  border-radius: 3px;
  display: flex;
  align-items: center;
  padding: 0 6px;
  cursor: pointer;
  overflow: hidden;
  box-sizing: border-box;
}
.act-block {
  background: rgba(80, 120, 200, 0.25);
  border: 1px solid rgba(80, 120, 200, 0.4);
  cursor: grab;
}
.act-block.selected {
  background: rgba(80, 120, 200, 0.45);
  border-color: #4a9eff;
}
.act-block.dragging {
  cursor: grabbing;
  z-index: 8;
  box-shadow: 0 6px 18px rgba(0,0,0,0.25);
}
.camera-block {
  background: rgba(74, 158, 255, 0.2);
  border: 1px solid rgba(74, 158, 255, 0.4);
  min-width: 20px;
}
.camera-block.selected {
  background: rgba(74, 158, 255, 0.4);
  border-color: #4a9eff;
}
.camera-transition-overlay {
  position: absolute;
  top: 3px;
  bottom: 3px;
  background: repeating-linear-gradient(
    -45deg,
    rgba(74, 200, 255, 0.18),
    rgba(74, 200, 255, 0.18) 3px,
    transparent 3px,
    transparent 7px
  );
  border: 1px dashed rgba(74, 200, 255, 0.55);
  border-radius: 3px;
  pointer-events: none;
  z-index: 2;
  box-sizing: border-box;
}
.block-label {
  font-size: 11px;
  color: #ccc;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
}
.resize-handle {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 0;
  width: 6px;
  cursor: ew-resize;
  background: rgba(255,255,255,0.1);
}
.resize-handle:hover { background: rgba(74,158,255,0.5); }

/* ─── 对象轨道 ───────────────────────────────────────────── */
.track-section-divider {
  display: flex;
  align-items: center;
  height: 22px;
  background: rgba(74,158,255,0.06);
  border-top: 1px solid rgba(74,158,255,0.2);
  border-bottom: 1px solid rgba(74,158,255,0.1);
  padding: 0 10px;
  flex-shrink: 0;
}
.track-section-label {
  font-size: 11px;
  color: rgba(74,158,255,0.7);
  font-weight: 500;
  letter-spacing: 0.3px;
}
.track-label-obj {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow: hidden;
}
.track-label-obj.active {
  background: rgba(255,224,102,0.1);
}
.obj-label-icon { font-size: 11px; flex-shrink: 0; }
.obj-label-name {
  font-size: 11px;
  color: #aaa;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.track-block {
  position: absolute;
  top: 3px;
  bottom: 3px;
  border-radius: 3px;
  display: flex;
  align-items: center;
  padding: 0 6px;
  cursor: pointer;
  overflow: hidden;
  box-sizing: border-box;
}
.obj-block {
  background: rgba(46,204,113,0.18);
  border: 1px solid rgba(46,204,113,0.35);
  min-width: 8px;
}
.obj-block:hover {
  background: rgba(46,204,113,0.28);
  border-color: rgba(46,204,113,0.6);
}
.obj-block.selected {
  background: rgba(46,204,113,0.32);
  border-color: rgba(46,204,113,0.8);
}

/* 关键帧菱形 */
.kf-diamond {
  position: absolute;
  width: 10px;
  height: 10px;
  background: #ffe066;
  transform: translateX(-50%) rotate(45deg);
  top: 50%;
  margin-top: -5px;
  cursor: grab;
  z-index: 4;
  border: 1.5px solid rgba(0,0,0,0.5);
  box-shadow: 0 1px 3px rgba(0,0,0,0.4);
  transition: transform 0.08s, background 0.08s;
}
.kf-diamond:active { cursor: grabbing; }
.kf-diamond.hovered {
  background: #fff8cc;
  transform: translateX(-50%) rotate(45deg) scale(1.5);
}
.kf-diamond.selected {
  background: #fff;
  border-color: #ff9f43;
  transform: translateX(-50%) rotate(45deg) scale(1.9);
  box-shadow: 0 0 0 2px rgba(255,159,67,0.5), 0 0 8px rgba(255,159,67,0.6);
}
.kf-diamond.selected.hovered {
  transform: translateX(-50%) rotate(45deg) scale(2.1);
}
.kf-diamond.loop {
  background: #4a9eff;
  border-color: rgba(255,255,255,0.4);
}
.kf-diamond.loop.hovered { background: #8ec5ff; }
.kf-diamond.loop.selected { background: #2d7fff; border-color: #fff; }

/* 轨道中心线 */
.kf-rail {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: 2px;
  margin-top: -1px;
  background: rgba(255,255,255,0.12);
  border-radius: 1px;
  pointer-events: none;
  z-index: 1;
}

/* 可见段：高亮轨道线，不撑满整行 */
.kf-visible-window {
  position: absolute;
  top: 50%;
  height: 4px;
  margin-top: -2px;
  background: rgba(46,204,113,0.55);
  border-radius: 2px;
  z-index: 2;
  pointer-events: none;
}

/* 循环对连线 */
.kf-loop-line {
  position: absolute;
  top: 50%;
  height: 2px;
  margin-top: -1px;
  background: repeating-linear-gradient(90deg, rgba(74,158,255,0.7) 0 6px, transparent 6px 12px);
  z-index: 2;
  pointer-events: none;
}

.scrollbar-row {
  display: flex;
  height: 16px;
  background: #16213e;
  border-top: 1px solid rgba(255,255,255,0.06);
  flex-shrink: 0;
}
.track-label-col { width: 80px; flex-shrink: 0; }
.scrollbar-track { flex: 1; display: flex; align-items: center; padding: 0 4px; }
.scrollbar-slider { width: 100%; accent-color: #4a9eff; }
</style>
