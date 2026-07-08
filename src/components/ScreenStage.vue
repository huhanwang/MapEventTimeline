<template>
  <div ref="stageRef" class="screen-stage" :style="stageStyle">
    <MapArea
      v-if="showMap"
      class="screen-stage-map"
      readonly
      active-tool="select"
      :objects="mapObjects"
      :current-time="currentTime"
      :camera-track="cameraTrack"
      :active-camera="activeCamera"
      :is-playing="isPlaying"
    />
    <div class="screen-media-layer">
      <div
        v-for="entry in mediaEntries"
        :key="entry.obj.id"
        class="screen-obj"
        :class="{ selected: entry.obj.id === selectedId && mode === 'edit' }"
        :style="entryStyle(entry.layout)"
        @pointerdown.stop="startDrag($event, entry.obj.id, entry.layout)"
        @click.stop="select(entry.obj.id)"
      >
        <template v-if="entry.comp.mediaType === 'image'">
          <img class="screen-media" :src="entry.asset.url" :style="{ objectFit: entry.layout.fit ?? 'cover' }" />
        </template>
        <template v-else>
          <video
            class="screen-media"
            :src="entry.asset.url"
            :style="{ objectFit: entry.layout.fit ?? 'cover' }"
            :ref="el => setVideoRef(entry.obj.id, el)"
            playsinline
            preload="auto"
            muted
          />
        </template>
        <div
          v-if="entry.obj.id === selectedId && mode === 'edit'"
          class="resize-handle"
          @pointerdown.stop="startResize($event, entry.obj.id, entry.layout)"
        ></div>
        <div
          v-if="entry.obj.id === selectedId && mode === 'edit'"
          class="rotate-handle"
          @pointerdown.stop="startRotate($event, entry.obj.id, entry.layout)"
        ></div>
      </div>
    </div>
    <div class="screen-text-layer">
      <div
        v-for="entry in textEntries"
        :key="entry.obj.id"
        class="screen-text"
        :class="{ selected: entry.obj.id === selectedId && mode === 'edit', background: entry.comp.background }"
        :style="textStyle(entry)"
        @pointerdown.stop="startDrag($event, entry.obj.id, entry.layout)"
        @click.stop="select(entry.obj.id)"
      >
        {{ entryText(entry) }}
        <div
          v-if="entry.obj.id === selectedId && mode === 'edit'"
          class="resize-handle"
          @pointerdown.stop="startResize($event, entry.obj.id, entry.layout)"
        ></div>
        <div
          v-if="entry.obj.id === selectedId && mode === 'edit'"
          class="rotate-handle"
          @pointerdown.stop="startRotate($event, entry.obj.id, entry.layout)"
        ></div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUpdate, onMounted, onUnmounted, ref, watch, type ComponentPublicInstance } from 'vue'
import MapArea from './MapArea.vue'
import { fetchAssets, type Asset } from '../api/assets'
import type { CameraNode, ComponentProps, MediaComponent, OutputRatio, SceneObject, ScreenLabelComponent, ScreenLayout, TrackNode } from '../types/project'

interface MediaEntry {
  obj: SceneObject
  comp: MediaComponent
  track: TrackNode
  layout: ScreenLayout
  asset: Asset
}
interface TextEntry {
  obj: SceneObject
  comp: ScreenLabelComponent
  track: TrackNode
  layout: ScreenLayout
  props: ComponentProps
}

const props = defineProps<{
  objects?: SceneObject[]
  currentTime: number
  cameraTrack?: CameraNode[]
  activeCamera?: CameraNode | null
  isPlaying: boolean
  ratio: OutputRatio
  mode?: 'edit' | 'preview'
  selectedId?: string | null
  showMap?: boolean
}>()

const emit = defineEmits<{
  selectObject: [id: string]
  updateLayout: [payload: { id: string; layout: ScreenLayout; preview?: boolean }]
  commitHistory: []
}>()

const assets = ref<Record<string, Asset>>({})
const videoEls = new Map<string, HTMLVideoElement>()
const videoSyncState = new Map<string, { entryKey: string; wasPlaying: boolean }>()
const stageRef = ref<HTMLElement | null>(null)
const defaultScreenLayout: ScreenLayout = { x: 0.5, y: 0.5, width: 0.3, height: 0.22, zIndex: 20, fit: 'cover', rotation: 0 }

onMounted(async () => {
  const list = await fetchAssets().catch(() => [])
  assets.value = Object.fromEntries(list.map(a => [a.id, a]))
})

onBeforeUpdate(() => {
  videoEls.clear()
})

function setVideoRef(id: string, el: Element | ComponentPublicInstance | null) {
  if (el instanceof HTMLVideoElement) videoEls.set(id, el)
}

const stageStyle = computed(() => ({
  aspectRatio: ratioMap[props.ratio],
  '--ratio': String(ratioMap[props.ratio]),
}))

const mapObjects = computed(() => filterMapObjects(props.objects ?? []))
const mediaEntries = computed(() => collectMediaEntries(props.objects ?? []).sort(sortByLayout))
const textEntries = computed(() => collectTextEntries(props.objects ?? []).sort(sortByLayout))

// media 列表或播放状态变化时立即同步；播放中开启 2s 漂移修正轮询
let driftTimer: ReturnType<typeof setInterval> | null = null

function startDriftCheck() {
  if (driftTimer !== null) return
  driftTimer = setInterval(syncVideos, 2000)
}
function stopDriftCheck() {
  if (driftTimer !== null) { clearInterval(driftTimer); driftTimer = null }
}

watch(
  () => [mediaEntries.value.map(e => e.obj.id).join('|'), props.isPlaying] as const,
  ([, playing]) => {
    syncVideos()
    playing ? startDriftCheck() : stopDriftCheck()
  },
  { flush: 'post' }
)

// 编辑态拖动时间轴时同步视频位置（播放中由漂移轮询处理，不需要每帧触发）
watch(
  () => props.currentTime,
  () => { if (!props.isPlaying) syncVideos() },
  { flush: 'post' }
)

onUnmounted(stopDriftCheck)

function syncVideos() {
  const activeVideoIds = new Set<string>()
  for (const entry of mediaEntries.value) {
    if (entry.comp.mediaType !== 'video') continue
    activeVideoIds.add(entry.obj.id)
    const el = videoEls.get(entry.obj.id)
    if (!el) continue
    const rate = entry.comp.playbackRate ?? 1
    const trimIn = entry.comp.trimIn ?? 0
    const trimOut = entry.comp.trimOut && entry.comp.trimOut > trimIn ? entry.comp.trimOut : undefined
    const sourceTime = trimIn + (props.currentTime - entry.track.startTime) * rate
    const clampedTime = trimOut !== undefined ? Math.min(sourceTime, trimOut) : sourceTime
    const entryKey = `${entry.track.id}:${entry.track.startTime}:${trimIn}:${trimOut ?? ''}:${rate}`
    const state = videoSyncState.get(entry.obj.id)
    const enteringClip = state?.entryKey !== entryKey || state.wasPlaying !== props.isPlaying
    const drift = Math.abs(el.currentTime - clampedTime)
    const shouldSeek = Number.isFinite(clampedTime) && (
      !props.isPlaying ||
      enteringClip ||
      drift > 0.75
    )
    if (shouldSeek) {
      el.currentTime = Math.max(0, clampedTime)
    }
    el.playbackRate = rate
    el.muted = entry.comp.muted ?? true
    el.volume = entry.comp.muted ? 0 : Math.max(0, Math.min(1, entry.comp.volume ?? 1))
    const shouldPlay = props.isPlaying && (trimOut === undefined || sourceTime < trimOut)
    if (shouldPlay) {
      if (el.paused) el.play().catch(() => {})
    } else if (!el.paused) {
      el.pause()
    }
    videoSyncState.set(entry.obj.id, { entryKey, wasPlaying: props.isPlaying })
  }
  for (const [id, el] of videoEls) {
    if (!activeVideoIds.has(id)) {
      if (!el.paused) el.pause()
      videoSyncState.delete(id)
    }
  }
}

function select(id: string) {
  if (props.mode === 'edit') emit('selectObject', id)
}

function startDrag(e: PointerEvent, id: string, layout: ScreenLayout) {
  if (props.mode !== 'edit') return
  emit('selectObject', id)
  const rect = stageRef.value?.getBoundingClientRect()
  if (!rect) return
  const startX = e.clientX
  const startY = e.clientY
  const base = { ...layout }
  const onMove = (ev: PointerEvent) => {
    const dx = (ev.clientX - startX) / rect.width
    const dy = (ev.clientY - startY) / rect.height
    emit('updateLayout', {
      id,
      layout: clampLayout({
        ...base,
        x: base.x + dx,
        y: base.y + dy,
      }),
      preview: true,
    })
  }
  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    emit('commitHistory')
  }
  ;(e.target as HTMLElement)?.setPointerCapture?.(e.pointerId)
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}

function startResize(e: PointerEvent, id: string, layout: ScreenLayout) {
  if (props.mode !== 'edit') return
  emit('selectObject', id)
  const rect = stageRef.value?.getBoundingClientRect()
  if (!rect) return
  const startX = e.clientX
  const startY = e.clientY
  const base = { ...layout }
  const onMove = (ev: PointerEvent) => {
    const dx = (ev.clientX - startX) / rect.width
    const dy = (ev.clientY - startY) / rect.height
    const nextWidth = Math.max(0.02, Math.min(1, base.width + dx))
    const nextHeight = Math.max(0.02, Math.min(1, base.height + dy))
    emit('updateLayout', {
      id,
      layout: clampLayout({
        ...base,
        width: nextWidth,
        height: nextHeight,
      }),
      preview: true,
    })
  }
  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    emit('commitHistory')
  }
  ;(e.target as HTMLElement)?.setPointerCapture?.(e.pointerId)
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}

function startRotate(e: PointerEvent, id: string, layout: ScreenLayout) {
  if (props.mode !== 'edit') return
  emit('selectObject', id)
  const rect = stageRef.value?.getBoundingClientRect()
  if (!rect) return
  const cx = rect.left + rect.width * layout.x
  const cy = rect.top + rect.height * layout.y
  const base = layout.rotation ?? 0
  const startAngle = Math.atan2(e.clientY - cy, e.clientX - cx)
  const onMove = (ev: PointerEvent) => {
    const nextAngle = Math.atan2(ev.clientY - cy, ev.clientX - cx)
    emit('updateLayout', {
      id,
      layout: {
        ...layout,
        rotation: base + (nextAngle - startAngle) * 180 / Math.PI,
      },
      preview: true,
    })
  }
  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    emit('commitHistory')
  }
  ;(e.target as HTMLElement)?.setPointerCapture?.(e.pointerId)
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}

function clampLayout(layout: ScreenLayout): ScreenLayout {
  const width = Math.max(0.02, Math.min(1, layout.width))
  const height = Math.max(0.02, Math.min(1, layout.height))
  const halfW = width / 2
  const halfH = height / 2
  return {
    ...layout,
    width,
    height,
    x: Math.max(halfW, Math.min(1 - halfW, layout.x)),
    y: Math.max(halfH, Math.min(1 - halfH, layout.y)),
    rotation: layout.rotation ?? 0,
  }
}

function filterMapObjects(objects: SceneObject[]): SceneObject[] {
  return objects
    .filter(obj => obj.space !== 'screen')
    .map(obj => obj.children?.length ? { ...obj, children: filterMapObjects(obj.children) } : obj)
}

function activeTrack(obj: SceneObject) {
  return obj.track?.find(t => props.currentTime >= t.startTime && props.currentTime < t.startTime + t.duration) ?? null
}

function collectMediaEntries(objects: SceneObject[], out: MediaEntry[] = []): MediaEntry[] {
  for (const obj of objects) {
    const comp = obj.components?.find((c): c is MediaComponent => c.type === 'media')
    const track = activeTrack(obj)
    if (obj.space === 'screen' && comp && track && assets.value[comp.assetId]) {
      out.push({
        obj,
        comp,
        track,
        layout: resolveLayout(obj, track),
        asset: assets.value[comp.assetId],
      })
    }
    if (obj.children?.length) collectMediaEntries(obj.children, out)
  }
  return out
}

function collectTextEntries(objects: SceneObject[], out: TextEntry[] = []): TextEntry[] {
  for (const obj of objects) {
    const comp = obj.components?.find((c): c is ScreenLabelComponent => c.type === 'screen-label')
    const track = activeTrack(obj)
    if (obj.space === 'screen' && comp && track) {
      const props = resolveComponentProps(track)
      out.push({
        obj,
        comp,
        track,
        layout: resolveLayout(obj, track, props.screenLayout),
        props,
      })
    }
    if (obj.children?.length) collectTextEntries(obj.children, out)
  }
  return out
}

function resolveLayout(obj: SceneObject, track: TrackNode, override?: Partial<ScreenLayout>): ScreenLayout {
  const base = ratioLayout(obj, track)
  return {
    ...base,
    ...override,
    fit: override?.fit ?? base.fit ?? 'cover',
    zIndex: override?.zIndex ?? base.zIndex ?? 20,
    rotation: override?.rotation ?? base.rotation ?? 0,
  }
}

function ratioLayout(obj: SceneObject, track: TrackNode): ScreenLayout {
  const layout = obj.screenLayouts?.[props.ratio]
  if (layout) return layout
  return obj.screenLayouts && Object.keys(obj.screenLayouts).length > 0
    ? defaultScreenLayout
    : legacyLayout(obj, track)
}

function legacyLayout(obj: SceneObject, track: TrackNode): ScreenLayout {
  return obj.screenLayout ?? track.baseScreenLayout ?? defaultScreenLayout
}

function resolveComponentProps(track: TrackNode): ComponentProps {
  const kfs = [...(track.keyframes ?? [])].sort((a, b) => a.time - b.time)
  if (!kfs.length) return {}
  const loop = track.loop
  let rel = props.currentTime - track.startTime
  if (loop?.enabled && loop.period > 0) {
    const delay = loop.delay ?? 0
    const local = Math.max(0, rel - delay)
    if (local > 0) {
      const cycle = local / loop.period
      const phase = cycle % 1
      if (loop.mode === 'repeat') {
        rel = phase * loop.period
      } else {
        const whole = Math.floor(cycle)
        const sub = phase * loop.period
        rel = whole % 2 === 0 ? sub : loop.period - sub
      }
    }
  }
  let prevIdx = 0
  for (let i = 0; i < kfs.length; i++) {
    if (kfs[i].time <= rel) prevIdx = i
    else break
  }
  const prev = kfs[prevIdx]
  const next = kfs[prevIdx + 1]
  if (!next) return { ...(prev.componentProps ?? {}) }
  const span = Math.max(0.0001, next.time - prev.time)
  const t = Math.max(0, Math.min(1, (rel - prev.time) / span))
  return {
    ...(prev.componentProps ?? {}),
    ...(t < 1 ? prev.componentProps : next.componentProps),
    text: t < 1 ? prev.componentProps?.text ?? prev.componentProps?.labelText : next.componentProps?.text ?? next.componentProps?.labelText,
    labelText: t < 1 ? prev.componentProps?.labelText ?? prev.componentProps?.text : next.componentProps?.labelText ?? next.componentProps?.text,
    screenLayout: interpolateLayout(prev.componentProps?.screenLayout ?? {}, next.componentProps?.screenLayout ?? {}, t),
  }
}

function interpolateLayout(prev: Partial<ScreenLayout>, next: Partial<ScreenLayout>, t: number): Partial<ScreenLayout> {
  const out: Partial<ScreenLayout> = { ...prev, ...next }
  for (const key of ['x', 'y', 'width', 'height', 'zIndex'] as const) {
    if (prev[key] !== undefined && next[key] !== undefined) out[key] = lerp(prev[key]!, next[key]!, t)
  }
  return out
}

function sortByLayout(a: MediaEntry | TextEntry, b: MediaEntry | TextEntry) {
  return (a.layout.zIndex ?? 0) - (b.layout.zIndex ?? 0)
}

function entryStyle(layout: ScreenLayout) {
  const left = (layout.x - layout.width / 2) * 100
  const top = (layout.y - layout.height / 2) * 100
  return {
    left: `${left}%`,
    top: `${top}%`,
    width: `${layout.width * 100}%`,
    height: `${layout.height * 100}%`,
    zIndex: `${layout.zIndex ?? 20}`,
    transform: `rotate(${layout.rotation ?? 0}deg)`,
    transformOrigin: 'center center',
  }
}

function textStyle(entry: TextEntry) {
  return {
    ...entryStyle(entry.layout),
    fontSize: `${entry.props.fontSize ?? entry.comp.fontSize ?? 28}px`,
    fontWeight: `${entry.props.fontWeight ?? entry.comp.fontWeight ?? 600}`,
    lineHeight: `${entry.props.lineHeight ?? entry.comp.lineHeight ?? 1.35}`,
    color: entry.props.color ?? entry.comp.color ?? '#fff',
    textAlign: entry.props.textAlign ?? entry.comp.textAlign ?? 'center',
    alignItems: verticalAlign(entry.comp.verticalAlign),
    justifyContent: alignText(entry.props.textAlign ?? entry.comp.textAlign ?? 'center'),
    padding: `${entry.comp.padding ?? 10}px`,
    backgroundColor: (entry.props.background ?? entry.comp.background)
      ? (entry.props.backgroundColor ?? entry.comp.backgroundColor ?? 'rgba(0,0,0,0.45)')
      : 'transparent',
  }
}

function entryText(entry: TextEntry) {
  return entry.props.text ?? entry.props.labelText ?? entry.comp.text
}

function verticalAlign(v?: ScreenLabelComponent['verticalAlign']) {
  if (v === 'top') return 'flex-start'
  if (v === 'bottom') return 'flex-end'
  return 'center'
}

function alignText(v?: ScreenLabelComponent['textAlign']) {
  if (v === 'left') return 'flex-start'
  if (v === 'right') return 'flex-end'
  return 'center'
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

const ratioMap: Record<OutputRatio, number> = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '4:3': 4 / 3,
  '1:1': 1,
}

</script>

<style scoped>
.screen-stage {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  pointer-events: none;
}
.screen-stage-map {
  position: absolute;
  inset: 0;
  pointer-events: auto;
}
.screen-media-layer,
.screen-text-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.screen-obj {
  position: absolute;
  overflow: hidden;
  pointer-events: auto;
  cursor: move;
  box-sizing: border-box;
}
.screen-obj.selected,
.screen-text.selected {
  outline: 2px solid #4a9eff;
  outline-offset: -2px;
}
.screen-media,
.screen-text {
  width: 100%;
  height: 100%;
  display: flex;
}
.screen-media {
  object-fit: cover;
}
.screen-text {
  position: absolute;
  white-space: pre-wrap;
  text-shadow: 0 1px 2px rgba(0,0,0,0.4);
  pointer-events: auto;
  cursor: move;
  box-sizing: border-box;
}
.screen-text.background {
  border-radius: 4px;
}
.resize-handle {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 12px;
  height: 12px;
  border-left: 2px solid #4a9eff;
  border-top: 2px solid #4a9eff;
  background: rgba(10, 18, 30, 0.86);
  cursor: nwse-resize;
  pointer-events: auto;
}
</style>
