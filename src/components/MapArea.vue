<template>
  <div ref="mapContainer" class="map-area">
    <!-- 选点模式提示条（优先级最高） -->
    <div v-if="!readonly && picker.isActive.value" class="map-mode-hint map-mode-hint--picker">
      {{ picker.hint.value }}
      <button class="hint-cancel" @click="picker.cancel()">取消</button>
    </div>
    <!-- 绘制工具提示条 -->
    <div v-else-if="!readonly && (activeTool ?? 'select') !== 'select'" class="map-mode-hint">
      <template v-if="SINGLE_POINT_TOOLS_TEMPLATE.includes(activeTool ?? 'select')">
        点击地图放置，按 <kbd>Esc</kbd> 取消
      </template>
      <template v-else-if="activeTool === 'kf-path'">
        左键添加路径点，右键撤销，双击完成（终点自动连接下一关键帧）
        <span v-if="drawingPoints.length > 0">（已 {{ drawingPoints.length }} 个点）</span>
      </template>
      <template v-else>
        左键加点，右键撤销，双击完成，<kbd>Esc</kbd> 取消
        <span v-if="drawingPoints.length > 0">（已 {{ drawingPoints.length }} 个点）</span>
      </template>
      <button class="hint-cancel" @click="emit('cancel-tool')">取消</button>
    </div>

    <!-- 指南针 -->
    <div
      class="compass"
      :title="compassTitle"
      @dblclick.stop="resetNorth"
    >
      <div class="compass-ring" :style="{ transform: `rotate(${compassRotation}deg)` }">
        <div class="compass-n">N</div>
        <div class="compass-needle-n"></div>
        <div class="compass-needle-s"></div>
      </div>
    </div>

    <!-- 几何编辑模式提示条 -->
    <div v-if="!readonly && editPoints && !picker.isActive.value && (activeTool ?? 'select') === 'select'" class="map-mode-hint map-mode-hint--edit">
      ✏️ 几何编辑模式 — 拖拽控制点调整形状
      <button class="hint-cancel" @click="emit('exit-edit')">完成</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue'
import * as Cesium from 'cesium'
import { getOrCreateViewer, destroyViewer } from '../cesium/globalViewer'
import { clearMotionPaths, rebuildScene, updateScene, setAssetCalibrations } from '../cesium/renderObjects'
import { fetchAssets } from '../api/assets'
import { setCameraImmediate, flyToCamera } from '../cesium/camera'
import { interpolateCamera } from '../cesium/cameraTransitions'
import { useMapPicker } from '../composables/useMapPicker'
import type { SceneObject, CameraNode, Component, MapTool } from '../types/project'

const props = defineProps<{
  objects?:      SceneObject[]
  currentTime?:  number
  cameraTrack?:  CameraNode[]
  activeCamera?: CameraNode | null
  isPlaying?:    boolean
  driveCamera?:   boolean
  showAllObjects?: boolean
  activeTool?:   MapTool
  readonly?:     boolean
  exportMode?:   boolean
  // 几何编辑模式：传入后在地图上显示可拖拽控制点
  editPoints?:   { objectId: string; compIndex: number; points: { lon: number; lat: number }[] } | null
  // kf-path 绘制模式：终点（下一关键帧位置），绘制时自动显示虚线连接预览
  kfPathEndPoint?: { lon: number; lat: number } | null
}>()

const emit = defineEmits<{
  'pick-object':       [objectId: string]
  'place-single':      [lon: number, lat: number]
  'place-multi':       [points: { lon: number; lat: number }[]]
  'cancel-tool':       []
  'exit-edit':         []
  'edit-point-move':   [payload: { objectId: string; compIndex: number; pointIndex: number; lon: number; lat: number }]
  'edit-point-commit': [payload: { objectId: string; compIndex: number; points: { lon: number; lat: number }[] }]
}>()

const mapContainer = ref<HTMLElement | null>(null)
let viewer: Cesium.Viewer | null = null
let clickHandler: Cesium.ScreenSpaceEventHandler | null = null
let defaultGlobeSse = 2
let resizeObserver: ResizeObserver | null = null
let pendingTileCount = 0
let scheduledUpdateRaf = 0
let imageryStyleState = { brightness: 1, saturation: 1, contrast: 1, hue: 0, gamma: 1 }

const drawingPoints = ref<{ lon: number; lat: number }[]>([])
const PREVIEW_ID = '__drawing_preview__'

// ─── 几何编辑控制点 ────────────────────────────────────────

const EDIT_PREFIX = '__edit__'
let editHandler: Cesium.ScreenSpaceEventHandler | null = null
let draggingPointIndex = -1
let draggingPoints: { lon: number; lat: number }[] = []
let editPointerReleaseBound = false
let editObjectId = ''
let editCompIndex = -1

function buildEditPointId(ptIdx: number) {
  return `${EDIT_PREFIX}${editObjectId}:${editCompIndex}:${ptIdx}`
}

function parseEditPointId(id: string): number {
  if (!id.startsWith(EDIT_PREFIX)) return -1
  const parts = id.slice(EDIT_PREFIX.length).split(':')
  return parseInt(parts[2] ?? '-1')
}

function renderEditPoints(pts: { lon: number; lat: number }[]) {
  if (!viewer) return
  clearEditPoints()
  pts.forEach((pt, i) => {
    viewer!.entities.add({
      id: buildEditPointId(i),
      position: Cesium.Cartesian3.fromDegrees(pt.lon, pt.lat, 0),
      point: {
        pixelSize: 12,
        color: Cesium.Color.fromCssColorString('#4a9eff'),
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 3,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
      }
    })
  })
  // 连线预览
  if (pts.length >= 2) {
    viewer!.entities.add({
      id: `${EDIT_PREFIX}__line__`,
      polyline: {
        positions: new Cesium.CallbackProperty(() =>
          Cesium.Cartesian3.fromDegreesArray(draggingPoints.flatMap(p => [p.lon, p.lat])), false),
        width: 1.5,
        material: new Cesium.ColorMaterialProperty(Cesium.Color.fromCssColorString('#4a9eff').withAlpha(0.5)),
        clampToGround: true,
      }
    })
  }
}

function clearEditPoints() {
  if (!viewer) return
  viewer.entities.values
    .filter(e => typeof e.id === 'string' && (e.id as string).startsWith(EDIT_PREFIX))
    .map(e => e.id as string)
    .forEach(id => viewer!.entities.removeById(id))
}

function updateEditPointPosition(ptIdx: number, lon: number, lat: number) {
  if (!viewer) return
  const e = viewer.entities.getById(buildEditPointId(ptIdx))
  if (e) {
    e.position = new Cesium.ConstantPositionProperty(
      Cesium.Cartesian3.fromDegrees(lon, lat, 0)
    ) as any
  }
}

function bindEditPointerRelease() {
  if (editPointerReleaseBound) return
  editPointerReleaseBound = true
  window.addEventListener('mouseup', finishEditPointDrag)
  window.addEventListener('pointerup', finishEditPointDrag)
}

function unbindEditPointerRelease() {
  if (!editPointerReleaseBound) return
  editPointerReleaseBound = false
  window.removeEventListener('mouseup', finishEditPointDrag)
  window.removeEventListener('pointerup', finishEditPointDrag)
}

function finishEditPointDrag() {
  if (!viewer || draggingPointIndex < 0) return
  viewer.scene.screenSpaceCameraController.enableRotate = true
  viewer.scene.screenSpaceCameraController.enableTranslate = true
  emit('edit-point-commit', {
    objectId: editObjectId,
    compIndex: editCompIndex,
    points: [...draggingPoints],
  })
  draggingPointIndex = -1
  unbindEditPointerRelease()
}

function setupEditHandler() {
  if (!viewer) return
  editHandler?.destroy()
  editHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas)

  editHandler.setInputAction((e: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
    if (!viewer || !props.editPoints) return
    const picked = viewer.scene.pick(e.position)
    if (!Cesium.defined(picked) || !picked.id) return
    const entityId: string = typeof picked.id === 'string' ? picked.id : picked.id?.id ?? ''
    const ptIdx = parseEditPointId(entityId)
    if (ptIdx < 0) return
    draggingPointIndex = ptIdx
    draggingPoints = [...props.editPoints.points]
    // 拖拽时禁用地图旋转
    viewer.scene.screenSpaceCameraController.enableRotate = false
    viewer.scene.screenSpaceCameraController.enableTranslate = false
    bindEditPointerRelease()
  }, Cesium.ScreenSpaceEventType.LEFT_DOWN)

  editHandler.setInputAction((e: Cesium.ScreenSpaceEventHandler.MotionEvent) => {
    if (!viewer || draggingPointIndex < 0) return
    const pos = screenToLonLat(viewer, e.endPosition)
    if (!pos) return
    draggingPoints[draggingPointIndex] = { lon: pos.lon, lat: pos.lat }
    updateEditPointPosition(draggingPointIndex, pos.lon, pos.lat)
    emit('edit-point-move', {
      objectId: editObjectId,
      compIndex: editCompIndex,
      pointIndex: draggingPointIndex,
      lon: pos.lon,
      lat: pos.lat,
    })
  }, Cesium.ScreenSpaceEventType.MOUSE_MOVE)

  editHandler.setInputAction(() => finishEditPointDrag(), Cesium.ScreenSpaceEventType.LEFT_UP)
}

function destroyEditHandler() {
  editHandler?.destroy()
  editHandler = null
  if (viewer) {
    viewer.scene.screenSpaceCameraController.enableRotate = true
    viewer.scene.screenSpaceCameraController.enableTranslate = true
  }
  draggingPointIndex = -1
  unbindEditPointerRelease()
}

// editPoints prop 变化时同步控制点
watch(() => props.editPoints, (ep) => {
  if (!ep) {
    clearEditPoints()
    destroyEditHandler()
    return
  }
  editObjectId  = ep.objectId
  editCompIndex = ep.compIndex
  draggingPoints = [...ep.points]
  renderEditPoints(ep.points)
  setupEditHandler()
}, { deep: true })

const picker = useMapPicker()

// 单点工具（点一下就完成）
const SINGLE_POINT_TOOLS: MapTool[] = ['circle', 'rings', 'label', 'icon', 'model', 'trapezoid', 'triangle', 'rectangle']
// 多点工具（逐点绘制，双击完成）
const MULTI_POINT_TOOLS: MapTool[]  = ['polygon', 'line', 'railway', 'blockade', 'tactical-trend', 'kf-path']
// 模板里用（避免 template 里直接用 SINGLE_POINT_TOOLS 报错）
const SINGLE_POINT_TOOLS_TEMPLATE = SINGLE_POINT_TOOLS

// ─── 指南针 ────────────────────────────────────────────────
const compassRotation = ref(0)
const compassTitle = ref('双击重置指北')
let compassRafId = 0

function updateCompass() {
  if (viewer) {
    const heading = Cesium.Math.toDegrees(viewer.camera.heading)
    compassRotation.value = -heading
    compassTitle.value = `航向 ${heading.toFixed(1)}°  双击重置指北`
  }
  compassRafId = requestAnimationFrame(updateCompass)
}

function resetNorth() {
  if (!viewer) return
  viewer.camera.flyTo({
    destination: viewer.camera.positionWC,
    orientation: {
      heading: 0,
      pitch: viewer.camera.pitch,
      roll: 0,
    },
    duration: 0.6,
    easingFunction: Cesium.EasingFunction.QUADRATIC_OUT,
  })
}

onMounted(async () => {
  if (!mapContainer.value) return
  viewer = await getOrCreateViewer(mapContainer.value, { localImagery: props.exportMode })
  defaultGlobeSse = viewer.scene.globe.maximumScreenSpaceError
  viewer.scene.globe.tileLoadProgressEvent.addEventListener((count: number) => {
    pendingTileCount = count
  })
  applyPlaybackTileStrategy()
  applyExportRenderStrategy()
  applyImageryStyle(imageryStyleState)
  resizeObserver = new ResizeObserver(() => {
    viewer?.resize()
    viewer?.scene.requestRender()
  })
  resizeObserver.observe(mapContainer.value)
  setupClickHandler()
  // 加载资产库校准参数，await 确保首次渲染前校准已就绪
  const initAssets = await fetchAssets().catch(() => [])
  setAssetCalibrations(initAssets)
  doRebuild()
  if (props.driveCamera && props.cameraTrack?.length && props.currentTime !== undefined) {
    applyCameraAtTime(viewer, props.cameraTrack, props.currentTime)
  }
  updateCompass()
})

onUnmounted(() => {
  clickHandler?.destroy()
  resizeObserver?.disconnect()
  resizeObserver = null
  if (scheduledUpdateRaf) cancelAnimationFrame(scheduledUpdateRaf)
  scheduledUpdateRaf = 0
  if (compassRafId) cancelAnimationFrame(compassRafId)
  if (viewer) { destroyViewer(viewer); viewer = null }
})

// objects 变化分两类：
// - 结构变化：对象/组件/轨道/运动路径结构变了，需要重建 Cesium entity。
// - 属性变化：坐标/颜色/文本/尺寸等变了，只更新已有 entity state。
let lastObjectStructureSignature = ''
watch(
  () => objectStructureSignature(props.objects ?? []),
  (signature) => {
    if (!lastObjectStructureSignature) {
      lastObjectStructureSignature = signature
      return
    }
    if (signature === lastObjectStructureSignature) return
    lastObjectStructureSignature = signature
    doRebuild()
  },
  { flush: 'post' }
)

watch(
  () => props.objects,
  () => scheduleUpdate(),
  { deep: true, flush: 'post' }
)

// isPlaying 切换时重建一次，让播放态/编辑态使用同一套实体结构。
// 播放过程中 currentTime 变化仍然只做 update，不每帧重建。
watch(
  () => props.isPlaying,
  () => {
    applyPlaybackTileStrategy()
    applyExportRenderStrategy()
    doRebuild()
  }
)

watch(
  () => props.exportMode,
  () => applyExportRenderStrategy()
)

watch(
  () => props.showAllObjects,
  () => doRebuild()
)

// currentTime 变化 → 原地更新（不重建 entity）+ 播放时驱动相机
watch(
  () => props.currentTime,
  (t) => {
    doUpdate()
    if (!viewer || !props.cameraTrack?.length || t === undefined) return
    if (props.isPlaying || props.driveCamera) {
      applyCameraAtTime(viewer, props.cameraTrack, t)
    }
  }
)

watch(
  () => props.activeCamera?.id,
  () => {
    if (!viewer || !props.activeCamera || props.isPlaying) return
    flyToCamera(viewer, props.activeCamera, props.activeCamera.transition?.duration ?? 1.5)
  }
)

function doRebuild() {
  if (!viewer || !props.objects) return
  lastObjectStructureSignature = objectStructureSignature(props.objects)
  rebuildScene(viewer, props.objects, props.currentTime ?? 0, props.isPlaying ?? false, props.showAllObjects ?? false)
}

function doUpdate() {
  if (!viewer || !props.objects) return
  updateScene(viewer, props.objects, props.currentTime ?? 0, props.isPlaying ?? false, props.showAllObjects ?? false)
}

function scheduleUpdate() {
  if (scheduledUpdateRaf) return
  scheduledUpdateRaf = requestAnimationFrame(() => {
    scheduledUpdateRaf = 0
    doUpdate()
  })
}

function objectStructureSignature(objects: SceneObject[]): string {
  const parts: string[] = []
  appendObjectStructure(parts, objects)
  return parts.join('|')
}

function appendObjectStructure(parts: string[], objects: SceneObject[]) {
  for (const obj of objects) {
    parts.push(
      'o',
      obj.id,
      obj.space ?? 'map',
      obj.children?.length ? String(obj.children.length) : '0',
      obj.components?.length ? String(obj.components.length) : '0',
      obj.track?.length ? String(obj.track.length) : '0',
      obj.keyframes?.length ? String(obj.keyframes.length) : '0',
    )
    obj.components?.forEach((comp, index) => {
      parts.push('c', String(index), componentStructureSignature(comp))
    })
    obj.track?.forEach((track) => {
      parts.push(
        't',
        track.id,
        String(track.motion?.points?.length ?? 0),
        track.motion?.interpolation ?? '',
        track.motion?.motionType ?? '',
        track.motion?.showTrail ?? '',
      )
    })
    obj.keyframes?.forEach((kf) => {
      const path = kf.position?.incomingPath
      parts.push(
        'k',
        kf.id,
        String(path?.points?.length ?? 0),
        path?.interpolation ?? '',
        path?.showTrail ?? '',
      )
    })
    if (obj.children?.length) appendObjectStructure(parts, obj.children)
  }
}

function componentStructureSignature(comp: Component): string {
  switch (comp.type) {
    case 'rings':
      return `${comp.type}:${comp.radii.length}`
    case 'icon':
    case 'model':
      return `${comp.type}:${comp.assetId}`
    case 'effect':
      return `${comp.type}:${comp.effectType}`
    case 'railway':
      return `${comp.type}:${comp.railPattern ?? ''}:${comp.points?.length ?? 0}`
    case 'blockade':
      return `${comp.type}:${comp.blockadePattern ?? ''}:${comp.points?.length ?? 0}`
    case 'tactical':
      return `${comp.type}:${comp.style}:${comp.points?.length ?? 0}`
    default:
      return comp.type
  }
}

function applyPlaybackTileStrategy() {
  if (!viewer) return
  const globe = viewer.scene.globe
  if (props.isPlaying) {
    globe.maximumScreenSpaceError = Math.max(defaultGlobeSse, 4)
    globe.loadingDescendantLimit = 80
  } else {
    globe.maximumScreenSpaceError = defaultGlobeSse
    globe.loadingDescendantLimit = 50
  }
}

function applyExportRenderStrategy() {
  if (!viewer) return
  viewer.scene.fog.enabled = !props.exportMode
  viewer.scene.globe.showGroundAtmosphere = !props.exportMode
}

function applyCameraAtTime(v: Cesium.Viewer, track: CameraNode[], t: number) {
  if (!track.length) return

  // 找当前所在节点的索引
  let curIdx = -1
  for (let i = 0; i < track.length; i++) {
    if (t >= track[i].startTime && t < track[i].startTime + track[i].duration) {
      curIdx = i; break
    }
  }

  // 超出最后一个节点范围，停在最后
  if (curIdx < 0) {
    const last = track[track.length - 1]
    if (t >= last.startTime) setCameraImmediate(v, last)
    return
  }

  const cur = track[curIdx]
  const next = track[curIdx + 1]

  // 无下一节点：停在当前
  if (!next) {
    setCameraImmediate(v, cur)
    return
  }

  // 过渡配置挂在 next 节点上；由 _transitionTiming 决定是进入式还是从上一帧出发式。
  const incoming = next.transition
  if (!incoming || incoming.type === 'cut' || !incoming.duration) {
    setCameraImmediate(v, cur)
    return
  }

  // incoming: 运动在 next.startTime 时完成，从 (next.startTime - duration) 开始。
  // outgoing: 运动从 cur.startTime 开始，duration 秒后到达 next，并保持到 next.startTime。
  const transDuration = incoming.duration
  const timing = next._transitionTiming ?? 'incoming'
  const transStart = timing === 'outgoing' ? cur.startTime : next.startTime - transDuration
  const transEnd = timing === 'outgoing' ? Math.min(next.startTime, cur.startTime + transDuration) : next.startTime

  if (t < transStart) {
    setCameraImmediate(v, cur)
  } else if (t <= transEnd) {
    const rawT = transEnd > transStart ? (t - transStart) / (transEnd - transStart) : 1
    const result = interpolateCamera(
      { position: cur.position,  orientation: cur.orientation },
      { position: next.position, orientation: next.orientation },
      rawT,
      { flyMode: incoming.flyMode, easing: incoming.easing, orbitAngle: incoming.orbitAngle }
    )
    v.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(result.position.lon, result.position.lat, result.position.height),
      orientation: {
        heading: Cesium.Math.toRadians(result.orientation.heading),
        pitch:   Cesium.Math.toRadians(result.orientation.pitch),
        roll:    Cesium.Math.toRadians(result.orientation.roll),
      }
    })
  } else {
    setCameraImmediate(v, next)
  }
}

// 工具切换时重置绘制状态
watch(() => props.activeTool, () => {
  drawingPoints.value = []
  clearPreview()
})

// ─── 点击事件处理 ──────────────────────────────────────────

let lastClickTime = 0

function setupClickHandler() {
  if (!viewer) return
  clickHandler?.destroy()
  clickHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas)
  if (props.readonly) return

  // 左键单击：加点
  clickHandler.setInputAction((e: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
    if (!viewer) return

    // picker 单点模式
    if (picker.isActive.value && !picker.isMulti.value) {
      const pos = screenToLonLat(viewer, e.position)
      if (pos) picker.resolve(pos.lon, pos.lat)
      return
    }

    // picker 多点模式：左键加点
    if (picker.isActive.value && picker.isMulti.value) {
      const pos = screenToLonLat(viewer, e.position)
      if (!pos) return
      const now = Date.now()
      if (now - lastClickTime < 300) return  // 双击时跳过第二次单击
      lastClickTime = now
      picker.addPoint(pos.lon, pos.lat)
      updatePickerPreview()
      return
    }

    const tool = props.activeTool ?? 'select'

    if (tool === 'select') {
      const picked = viewer.scene.pick(e.position)
      if (Cesium.defined(picked) && picked.id) {
        const entityId: string = typeof picked.id === 'string' ? picked.id : picked.id?.id ?? ''
        // 控制点 entity 不触发对象选择
        if (entityId.startsWith(EDIT_PREFIX)) return
        const objectId = entityId.split(':')[0]
        if (objectId && !objectId.startsWith('__')) emit('pick-object', objectId)
      }
      return
    }

    const pos = screenToLonLat(viewer, e.position)
    if (!pos) return

    if (SINGLE_POINT_TOOLS.includes(tool)) {
      emit('place-single', pos.lon, pos.lat)
      return
    }

    if (MULTI_POINT_TOOLS.includes(tool)) {
      const now = Date.now()
      if (now - lastClickTime < 300) return
      lastClickTime = now
      drawingPoints.value.push(pos)
      updatePreview()
    }
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK)

  // 左键双击：完成绘制
  clickHandler.setInputAction((_e: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
    if (!viewer) return

    // picker 多点模式：双击完成
    if (picker.isActive.value && picker.isMulti.value) {
      clearPickerPreview()
      picker.finishMulti()
      return
    }

    const tool = props.activeTool ?? 'select'
    if (!MULTI_POINT_TOOLS.includes(tool)) return

    const pts = [...drawingPoints.value]
    const minPts = tool === 'polygon' ? 3 : tool === 'kf-path' ? 1 : 2
    if (pts.length < minPts) return

    clearPreview()
    drawingPoints.value = []
    emit('place-multi', pts)
  }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK)

  // 右键单击：撤销上一个点
  clickHandler.setInputAction((_e: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
    if (!viewer) return

    // picker 多点模式：右键撤销
    if (picker.isActive.value && picker.isMulti.value) {
      picker.undoPoint()
      updatePickerPreview()
      return
    }

    const tool = props.activeTool ?? 'select'
    if (!MULTI_POINT_TOOLS.includes(tool)) return
    if (!drawingPoints.value.length) return
    drawingPoints.value.pop()
    updatePreview()
  }, Cesium.ScreenSpaceEventType.RIGHT_CLICK)
}

function screenToLonLat(v: Cesium.Viewer, pos: Cesium.Cartesian2): { lon: number; lat: number } | null {
  const ray = v.camera.getPickRay(pos)
  if (!ray) return null
  const cart = v.scene.globe.pick(ray, v.scene)
  if (!cart) return null
  const carto = Cesium.Cartographic.fromCartesian(cart)
  return {
    lon: Cesium.Math.toDegrees(carto.longitude),
    lat: Cesium.Math.toDegrees(carto.latitude)
  }
}

// ─── 绘制预览 ─────────────────────────────────────────────

const PREVIEW_GHOST_ID = '__drawing_preview_ghost__'

function updatePreview() {
  if (!viewer) return
  clearPreview()

  const pts = drawingPoints.value
  if (pts.length === 0) return
  const isKfPath = (props.activeTool ?? 'select') === 'kf-path'

  if (pts.length === 1 && !isKfPath) {
    viewer.entities.add({
      id: PREVIEW_ID,
      position: Cesium.Cartesian3.fromDegrees(pts[0].lon, pts[0].lat),
      point: { pixelSize: 6, color: Cesium.Color.YELLOW, outlineColor: Cesium.Color.WHITE, outlineWidth: 1 }
    })
    return
  }

  if (pts.length >= 1) {
    const positions = Cesium.Cartesian3.fromDegreesArray(pts.flatMap(p => [p.lon, p.lat]))
    viewer.entities.add({
      id: PREVIEW_ID,
      polyline: { positions, width: 2, material: Cesium.Color.YELLOW, clampToGround: true }
    })
  }

  // kf-path 模式：虚线连接最后一个点到终点（下一关键帧位置）
  if (isKfPath && props.kfPathEndPoint) {
    const last = pts[pts.length - 1] ?? props.kfPathEndPoint
    const endPt = props.kfPathEndPoint
    viewer.entities.add({
      id: PREVIEW_GHOST_ID,
      polyline: {
        positions: Cesium.Cartesian3.fromDegreesArray([last.lon, last.lat, endPt.lon, endPt.lat]),
        width: 1.5,
        material: new Cesium.PolylineDashMaterialProperty({
          color: Cesium.Color.fromCssColorString('#4a9eff').withAlpha(0.6),
          dashLength: 12,
        }),
        clampToGround: true,
      }
    })
  }
}

function clearPreview() {
  viewer?.entities.removeById(PREVIEW_ID)
  viewer?.entities.removeById(PREVIEW_GHOST_ID)
}

// picker 多点模式预览（复用同一个 entity id）
const PICKER_PREVIEW_ID = '__picker_preview__'

function updatePickerPreview() {
  if (!viewer) return
  clearPickerPreview()
  const pts = picker.multiPoints.value
  if (pts.length < 2) return
  viewer.entities.add({
    id: PICKER_PREVIEW_ID,
    polyline: {
      positions: Cesium.Cartesian3.fromDegreesArray(pts.flatMap(p => [p.lon, p.lat])),
      width: 2,
      material: new Cesium.PolylineDashMaterialProperty({ color: Cesium.Color.CYAN }),
      clampToGround: true,
    }
  })
}

function clearPickerPreview() {
  viewer?.entities.removeById(PICKER_PREVIEW_ID)
}

// ─── Esc 取消 ─────────────────────────────────────────────

function onKeydown(e: KeyboardEvent) {
  if (props.readonly) return
  if (e.key === 'Escape') {
    if (props.editPoints) { emit('exit-edit'); return }
    if (picker.isActive.value) { picker.cancel(); return }
    drawingPoints.value = []
    clearPreview()
    emit('cancel-tool')
  }
}
onMounted(() => document.addEventListener('keydown', onKeydown))
onUnmounted(() => document.removeEventListener('keydown', onKeydown))

// ─── 地图控制接口 ──────────────────────────────────────────

let terrainProvider: Cesium.TerrainProvider | null = null
let flatProvider: Cesium.TerrainProvider | null = null

async function toggleTerrain(enable: boolean) {
  if (!viewer) return
  if (enable) {
    if (!terrainProvider) terrainProvider = await Cesium.createWorldTerrainAsync()
    viewer.terrainProvider = terrainProvider
  } else {
    if (!flatProvider) flatProvider = new Cesium.EllipsoidTerrainProvider()
    viewer.terrainProvider = flatProvider
  }
}

function toggleSceneMode(mode: '3D' | '2D') {
  if (!viewer) return
  mode === '2D' ? viewer.scene.morphTo2D(0.5) : viewer.scene.morphTo3D(0.5)
}

function resetView() {
  if (!viewer) return
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(121.47, 31.23, 1200000),
    orientation: { heading: 0, pitch: Cesium.Math.toRadians(-60), roll: 0 },
    duration: 1.5
  })
}

function applyImageryStyle(style: { brightness: number; saturation: number; contrast: number; hue: number; gamma: number }) {
  if (!viewer) return
  imageryStyleState = { ...style }
  for (let i = 0; i < viewer.imageryLayers.length; i++) {
    const layer = viewer.imageryLayers.get(i)
    layer.brightness = style.brightness
    layer.saturation = style.saturation
    layer.contrast = style.contrast
    layer.hue = style.hue
    layer.gamma = style.gamma
  }
  viewer.scene.requestRender()
}

function focusObject(obj: SceneObject) {
  if (!viewer) return
  // 收集对象所有坐标点
  const positions: Cesium.Cartesian3[] = []
  collectPositions(obj, positions)
  if (positions.length === 0) return

  if (positions.length === 1) {
    viewer.camera.flyToBoundingSphere(
      new Cesium.BoundingSphere(positions[0], 50000),
      { duration: 1.2, offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-45), 0) }
    )
  } else {
    const sphere = Cesium.BoundingSphere.fromPoints(positions)
    viewer.camera.flyToBoundingSphere(sphere, {
      duration: 1.2,
      offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-45), 0)
    })
  }
}

function collectPositions(obj: SceneObject, out: Cesium.Cartesian3[]) {
  // 从 transform 取对象中心点
  if (obj.transform?.lon !== undefined && obj.transform?.lat !== undefined) {
    out.push(Cesium.Cartesian3.fromDegrees(obj.transform.lon, obj.transform.lat, obj.transform.height ?? 0))
  }
  // 从 line/polygon 组件取点列表
  for (const comp of obj.components ?? []) {
    if ('points' in comp && Array.isArray(comp.points)) {
      for (const pt of comp.points as { lon: number; lat: number }[]) {
        out.push(Cesium.Cartesian3.fromDegrees(pt.lon, pt.lat, 0))
      }
    }
  }
  // 递归子对象
  for (const child of obj.children ?? []) {
    collectPositions(child, out)
  }
}

function getViewportCenter(): { lon: number; lat: number } | null {
  if (!viewer) return null
  const center = new Cesium.Cartesian2(
    viewer.canvas.clientWidth / 2,
    viewer.canvas.clientHeight / 2
  )
  return screenToLonLat(viewer, center)
}

async function waitForRenderIdle(options: { timeoutMs?: number; tileThreshold?: number; minWaitMs?: number } = {}) {
  if (!viewer) return getExportDebugStatus()
  const timeoutMs = options.timeoutMs ?? 600
  const tileThreshold = options.tileThreshold ?? 2
  const minWaitMs = options.minWaitMs ?? Math.min(500, timeoutMs)
  const start = performance.now()
  viewer.scene.requestRender()
  let sawTileLoading = pendingTileCount > tileThreshold
  let stableFrames = 0
  let postRenderCount = 0

  while (performance.now() - start < timeoutMs) {
    await waitForPostRender()
    postRenderCount++
    if (pendingTileCount > tileThreshold) {
      sawTileLoading = true
      stableFrames = 0
    } else {
      stableFrames++
    }
    const waitedEnough = performance.now() - start >= minWaitMs
    if (waitedEnough && stableFrames >= 2 && (sawTileLoading || pendingTileCount <= tileThreshold)) break
  }
  return {
    ...getExportDebugStatus(),
    waitedMs: Math.round(performance.now() - start),
    postRenderCount,
    tileThreshold,
  }
}

async function seekForExport(time: number, options: { timeoutMs?: number; tileThreshold?: number; minWaitMs?: number } = {}) {
  if (!viewer) return getExportDebugStatus()
  clearMotionPaths(viewer)
  updateScene(viewer, props.objects ?? [], time, false, props.showAllObjects ?? false)
  if (props.cameraTrack?.length) applyCameraAtTime(viewer, props.cameraTrack, time)
  viewer.resize()
  viewer.scene.requestRender()
  return await waitForRenderIdle(options)
}

function getExportDebugStatus() {
  if (!viewer) return { ready: false, pendingTileCount }
  const pos = viewer.camera.positionCartographic
  return {
    ready: true,
    pendingTileCount,
    entityCount: viewer.entities.values.length,
    canvasWidth: viewer.canvas.width,
    canvasHeight: viewer.canvas.height,
    lon: Cesium.Math.toDegrees(pos.longitude),
    lat: Cesium.Math.toDegrees(pos.latitude),
    height: pos.height,
    heading: Cesium.Math.toDegrees(viewer.camera.heading),
    pitch: Cesium.Math.toDegrees(viewer.camera.pitch),
    imageryLayerCount: viewer.imageryLayers.length,
  }
}

function waitForPostRender() {
  return new Promise<void>((resolve) => {
    if (!viewer) {
      resolve()
      return
    }
    const remove = viewer.scene.postRender.addEventListener(() => {
      remove()
      resolve()
    })
    viewer.scene.requestRender()
  })
}

// ─── 浏览器内视频导出 ─────────────────────────────────────────

let savedContainerStyle: string | null = null
let exportAllObjects: SceneObject[] | null = null  // 导出时全量对象缓存

async function startExportMode(width: number, height: number, allMapObjects: SceneObject[], startTime = 0) {
  if (!mapContainer.value || !viewer) return
  savedContainerStyle = mapContainer.value.style.cssText
  // clip-path：元素留在视口内（GPU 正常走全渲染管线，label/model 可正常渲染），
  // 视觉上裁掉，不影响用户交互。保持 useDefaultRenderLoop=true 让 Cesium RAF 正常跑。
  Object.assign(mapContainer.value.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: `${width}px`,
    height: `${height}px`,
    clipPath: 'inset(100%)',
    pointerEvents: 'none',
    zIndex: '99999',
  })
  // 等一帧让 DOM layout 生效，确保 viewer.resize() 读到正确的尺寸
  await new Promise(r => requestAnimationFrame(r))
  viewer.resize()
  exportAllObjects = allMapObjects
  rebuildScene(viewer, allMapObjects, startTime, false, false)
  // 等待 label glyph atlas + 3D model 首次 GPU 上传完成
  // 模型加载：fetch(cache) → parse → buffer upload → shader 编译，需要多帧
  await waitForStableRender(120, 8000)
}

async function stopExportMode() {
  if (!mapContainer.value || !viewer) return
  if (savedContainerStyle !== null) {
    mapContainer.value.style.cssText = savedContainerStyle
    savedContainerStyle = null
  }
  exportAllObjects = null
  await new Promise(r => requestAnimationFrame(r))
  viewer.resize()
  doRebuild()
}

// 等待 N 个 postRender 事件（RAF 驱动），确保 Cesium 完成当前帧渲染
function waitForStableRender(frames = 2, timeoutMs = 1000): Promise<void> {
  return new Promise<void>((resolve) => {
    if (!viewer) { resolve(); return }
    let count = 0
    const unsub = viewer.scene.postRender.addEventListener(() => {
      if (++count >= frames) { unsub(); resolve() }
    })
    setTimeout(() => { unsub(); resolve() }, timeoutMs)
  })
}

async function renderFrameAt(time: number): Promise<HTMLCanvasElement> {
  if (!viewer) throw new Error('Viewer not ready')

  const objects = exportAllObjects ?? props.objects ?? []
  updateScene(viewer, objects, time, false, false)
  if (props.cameraTrack?.length) applyCameraAtTime(viewer, props.cameraTrack, time)

  // 等 Cesium 的正常 RAF 循环渲染更新后的状态（含 label/model shader）
  // 分两阶段：
  //   1. 等瓦片稳定（pendingTileCount <= 2，最多 800ms）
  //   2. 再等 20 帧让新出现的 3D model 完成 GPU 上传
  const tileDeadline = performance.now() + 800
  await new Promise<void>((resolve) => {
    if (!viewer) { resolve(); return }
    let tileStable = 0
    const unsub = viewer.scene.postRender.addEventListener(() => {
      if (pendingTileCount <= 2) {
        tileStable++
        if (tileStable >= 2 || performance.now() > tileDeadline) { unsub(); resolve() }
      } else {
        tileStable = 0
      }
    })
    setTimeout(() => { unsub(); resolve() }, 1000)
  })
  // 额外等 20 帧确保 3D 模型着色器编译完成
  await waitForStableRender(20, 600)

  return viewer.scene.canvas
}

async function warmupPlayback(startTime: number, endTime: number, budgetMs = 3000): Promise<void> {
  if (!viewer || !props.cameraTrack?.length) return
  const start = Math.max(0, Number(startTime) || 0)
  const end = Math.max(start, Number(endTime) || start)
  const budget = Math.max(0, Number(budgetMs) || 0)
  const sampleCount = Math.max(2, Math.min(10, Math.floor(budget / 350) || 2))
  const startedAt = performance.now()

  for (let i = 0; i < sampleCount; i++) {
    if (budget > 0 && performance.now() - startedAt > budget) break
    const t = sampleCount <= 1 ? start : start + ((end - start) * i) / (sampleCount - 1)
    if (props.cameraTrack?.length) applyCameraAtTime(viewer, props.cameraTrack, t)
    viewer.scene.requestRender()
    await waitForRenderIdle({ timeoutMs: 260, minWaitMs: 80, tileThreshold: 8 })
  }
}

async function refreshAssetCalibrations() {
  const assets = await fetchAssets().catch(() => [])
  setAssetCalibrations(assets)
  doRebuild()
}

defineExpose({ getViewer: () => viewer, toggleTerrain, toggleSceneMode, resetView, focusObject, getViewportCenter, waitForRenderIdle, seekForExport, getExportDebugStatus, startExportMode, stopExportMode, renderFrameAt, warmupPlayback, applyImageryStyle, refreshAssetCalibrations })
</script>

<style scoped>
.map-area {
  width: 100%;
  height: 100%;
  background: #030912;
  position: relative;
}
:deep(.cesium-viewer) { width: 100%; height: 100%; }
:deep(.cesium-viewer-cesiumWidgetContainer) { width: 100%; height: 100%; }
:deep(.cesium-widget-credits) { display: none !important; }

/* ─── 指南针 ─────────────────────────────────────────────── */
.compass {
  position: absolute;
  top: 16px;
  right: 16px;
  width: 56px;
  height: 56px;
  z-index: 15;
  cursor: pointer;
  user-select: none;
}
.compass-ring {
  width: 100%;
  height: 100%;
  background: rgba(16, 20, 40, 0.85);
  border: 2px solid rgba(74, 158, 255, 0.4);
  border-radius: 50%;
  position: relative;
  transition: transform 0.15s ease-out;
  backdrop-filter: blur(4px);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
}
.compass:hover .compass-ring {
  border-color: rgba(74, 158, 255, 0.7);
  background: rgba(16, 20, 40, 0.95);
}
.compass-n {
  position: absolute;
  top: 4px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 14px;
  font-weight: 700;
  color: #e74c3c;
  text-shadow: 0 0 3px rgba(0, 0, 0, 0.8);
  pointer-events: none;
}
.compass-needle-n {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 0;
  height: 0;
  border-left: 5px solid transparent;
  border-right: 5px solid transparent;
  border-bottom: 18px solid #e74c3c;
  transform: translate(-50%, -100%);
  transform-origin: 50% 100%;
  pointer-events: none;
  filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.5));
}
.compass-needle-s {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 0;
  height: 0;
  border-left: 5px solid transparent;
  border-right: 5px solid transparent;
  border-top: 18px solid #95a5a6;
  transform: translate(-50%, 0);
  transform-origin: 50% 0;
  pointer-events: none;
  filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.5));
}

.map-mode-hint {
  position: absolute;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 20;
  background: rgba(16, 20, 40, 0.92);
  border: 1px solid rgba(255, 200, 0, 0.4);
  border-radius: 6px;
  padding: 7px 14px;
  font-size: 13px;
  color: #ffe066;
  display: flex;
  align-items: center;
  gap: 10px;
  white-space: nowrap;
  pointer-events: none;
  backdrop-filter: blur(4px);
}
.map-mode-hint--picker {
  border-color: rgba(74, 158, 255, 0.5);
  color: #4a9eff;
  pointer-events: auto;
}
.map-mode-hint--edit {
  border-color: rgba(80, 200, 120, 0.5);
  color: #50c878;
  pointer-events: auto;
}
.map-mode-hint kbd {
  background: rgba(255,255,255,0.12);
  border: 1px solid rgba(255,255,255,0.2);
  border-radius: 3px;
  padding: 1px 5px;
  font-size: 11px;
  font-family: inherit;
}
.hint-cancel {
  pointer-events: all;
  padding: 2px 8px;
  background: rgba(231,76,60,0.2);
  border: 1px solid rgba(231,76,60,0.4);
  border-radius: 4px;
  color: #e74c3c;
  font-size: 12px;
  cursor: pointer;
}
.hint-cancel:hover { background: rgba(231,76,60,0.35); }
</style>
