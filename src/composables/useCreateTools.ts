import { ref, computed, watch, type Ref } from 'vue'
import { useEditorStore } from '../stores/editor'
import type MapArea from '../components/MapArea.vue'
import type { Component, OutputRatio, SceneObject, ScreenLayout } from '../types/project'
import type { Asset } from '../api/assets'
import { createPrefab, fetchPrefab, updatePrefab, snapshotObject, collectAssetIds, instantiatePrefab, type Prefab } from '../api/prefabs'
import { useMapPicker } from './useMapPicker'
import { findObjectById } from '../utils/projectGraph'

export type Tool = 'select' | 'circle' | 'polygon' | 'rings' | 'line' | 'railway' | 'blockade' | 'label' | 'icon' | 'model' | 'image' | 'video' | 'tactical-trend' | 'trapezoid' | 'triangle' | 'rectangle' | 'kf-path'

// ─── 地图风格 ─────────────────────────────────────────────

export interface MapStyleSettings { brightness: number; saturation: number; contrast: number; hue: number; gamma: number }

export const MAP_STYLE_PRESETS: { id: string; label: string; style: MapStyleSettings }[] = [
  { id: 'default',  label: '默认', style: { brightness: 1.00, saturation: 1.00, contrast: 1.00, hue: 0.00, gamma: 1.00 } },
  { id: 'sandbox',  label: '沙盘', style: { brightness: 0.82, saturation: 0.18, contrast: 1.12, hue: 0.06, gamma: 1.05 } },
  { id: 'military', label: '军事', style: { brightness: 0.68, saturation: 0.22, contrast: 1.25, hue: 0.00, gamma: 0.92 } },
  { id: 'night',    label: '夜视', style: { brightness: 0.42, saturation: 0.00, contrast: 1.35, hue: 0.30, gamma: 0.85 } },
]

function loadMapStyle(): MapStyleSettings {
  try {
    const saved = JSON.parse(localStorage.getItem('editor_map_style') ?? 'null')
    if (saved && typeof saved.brightness === 'number') return saved
  } catch {}
  return { brightness: 1, saturation: 1, contrast: 1, hue: 0, gamma: 1 }
}

// ─────────────────────────────────────────────────────────

export function useCreateTools(
  mapAreaRef: Ref<InstanceType<typeof MapArea> | null>,
  activeTool: Ref<Tool>,
  selectedOutputRatio: Ref<OutputRatio | null>,
  openGeoPicker: () => void,
  onKfPathComplete?: (points: { lon: number; lat: number }[]) => void,
) {
  const store  = useEditorStore()
  const picker = useMapPicker()

  // ─── 菜单 & 工具栏 ────────────────────────────────────────
  const createMenuOpen   = ref(false)
  const ratioMenuOpen    = ref(false)
  const mapStyleOpen     = ref(false)
  const createBtnRef     = ref<HTMLElement>()
  const ratioBtnRef      = ref<HTMLElement>()
  const mapStyleBtnRef   = ref<HTMLElement>()
  const dropdownPos      = ref({ top: 0, left: 0 })
  const mapStylePanelPos = ref({ top: 0, left: 0 })

  function openCreateMenu() {
    if (createBtnRef.value) {
      const r = createBtnRef.value.getBoundingClientRect()
      dropdownPos.value = { top: r.bottom + 4, left: r.left }
    }
    createMenuOpen.value = true
  }
  function closeCreateMenu() { createMenuOpen.value = false }

  watch(ratioMenuOpen, () => {
    if (ratioBtnRef.value) {
      const r = ratioBtnRef.value.getBoundingClientRect()
      dropdownPos.value = { top: r.bottom + 4, left: r.left }
    }
  })

  function toggleMapStylePanel() {
    if (!mapStyleOpen.value && mapStyleBtnRef.value) {
      const r = mapStyleBtnRef.value.getBoundingClientRect()
      mapStylePanelPos.value = { top: r.bottom + 4, left: Math.max(8, r.right - 286) }
    }
    mapStyleOpen.value = !mapStyleOpen.value
  }

  // ─── 地图风格 ─────────────────────────────────────────────
  const mapStyle = ref<MapStyleSettings>(loadMapStyle())

  const isMapStyleModified = computed(() =>
    mapStyle.value.brightness !== 1 || mapStyle.value.saturation !== 1 ||
    mapStyle.value.contrast !== 1   || mapStyle.value.hue !== 0 || mapStyle.value.gamma !== 1
  )
  const activePresetId = computed(() => {
    const s = mapStyle.value
    return MAP_STYLE_PRESETS.find(p =>
      Math.abs(p.style.brightness - s.brightness) < 0.005 &&
      Math.abs(p.style.saturation - s.saturation) < 0.005 &&
      Math.abs(p.style.contrast   - s.contrast)   < 0.005 &&
      Math.abs(p.style.hue        - s.hue)        < 0.005 &&
      Math.abs(p.style.gamma      - s.gamma)      < 0.005
    )?.id ?? null
  })

  function updateMapStyle(key: keyof MapStyleSettings, value: number) {
    mapStyle.value = { ...mapStyle.value, [key]: value }
    mapAreaRef.value?.applyImageryStyle(mapStyle.value)
    localStorage.setItem('editor_map_style', JSON.stringify(mapStyle.value))
  }
  function applyPreset(id: string) {
    const preset = MAP_STYLE_PRESETS.find(p => p.id === id)
    if (!preset) return
    mapStyle.value = { ...preset.style }
    mapAreaRef.value?.applyImageryStyle(mapStyle.value)
    localStorage.setItem('editor_map_style', JSON.stringify(mapStyle.value))
  }

  // ─── 视图 ─────────────────────────────────────────────────
  const showAllObjects  = ref(true)
  const sceneMode       = ref<'3D' | '2D'>('3D')
  const terrainEnabled  = ref(false)
  const ratioOptions: OutputRatio[] = ['16:9', '9:16', '4:3', '1:1']
  const ratioMap: Record<OutputRatio, number> = { '16:9': 16/9, '9:16': 9/16, '4:3': 4/3, '1:1': 1 }

  const outputRatioLabel  = computed(() => selectedOutputRatio.value ? `输出 ${selectedOutputRatio.value}` : '自由画布')
  const outputStageStyle  = computed(() => {
    if (!selectedOutputRatio.value) return {}
    return { aspectRatio: String(ratioMap[selectedOutputRatio.value]), '--ratio': String(ratioMap[selectedOutputRatio.value]) }
  })

  function toggleSceneMode() {
    sceneMode.value = sceneMode.value === '3D' ? '2D' : '3D'
    mapAreaRef.value?.toggleSceneMode(sceneMode.value)
  }
  function toggleTerrain() {
    terrainEnabled.value = !terrainEnabled.value
    mapAreaRef.value?.toggleTerrain(terrainEnabled.value)
  }
  function resetView() { mapAreaRef.value?.resetView() }

  function openGeoPickerFromToolbar() { openGeoPicker() }

  // ─── 资产库 ────────────────────────────────────────────────
  const assetBrowserOpen  = ref(false)
  const pendingPlaceTool  = ref<'icon' | 'model' | 'image' | 'video' | null>(null)
  const pendingAsset      = ref<Asset | null>(null)

  function cancelPendingAssetPlace() {
    if (!pendingPlaceTool.value) return
    pendingPlaceTool.value = null; pendingAsset.value = null; pendingChildParentId.value = null
  }

  function onAssetSelectedForPlace(item: Asset | Prefab) {
    const asset = item as Asset
    pendingAsset.value = asset
    pendingPlaceTool.value = null
    if (asset.type === 'image' || asset.type === 'video') { createScreenMediaObject(asset); return }
    activeTool.value = asset.type as Tool
  }

  // ─── 子对象 ────────────────────────────────────────────────
  const childTypePickerOpen    = ref(false)
  const pendingChildParentId   = ref<string | null>(null)

  function attachPendingChild(id: string) {
    const parentId = pendingChildParentId.value
    if (!parentId) return
    store.reparentObject(id, parentId)
    const obj = findObjectById(store.project?.objects ?? [], id)
    if (obj) store.upsertObject({ ...obj, follow: { ...obj.follow, position: false, rotation: false } })
    pendingChildParentId.value = null
  }

  function closeChildTypePicker() { childTypePickerOpen.value = false; pendingChildParentId.value = null }

  function createChildObject(type: Tool | 'empty') {
    const parentId = pendingChildParentId.value
    childTypePickerOpen.value = false
    if (!parentId) return
    if (type === 'empty') { createEmptyObject(parentId); pendingChildParentId.value = null; return }
    if (type === 'icon' || type === 'model') { pendingPlaceTool.value = type; pendingAsset.value = null }
    else { activeTool.value = type }
  }

  function startCreateTool(tool: Tool) {
    if (tool === 'icon' || tool === 'model' || tool === 'image' || tool === 'video') {
      pendingPlaceTool.value = tool; pendingAsset.value = null
    } else {
      activeTool.value = tool
    }
  }

  // ─── 对象构建辅助 ─────────────────────────────────────────

  function getCurrentActInfo() {
    const currentAct = store.project?.acts.find(a =>
      store.currentTime >= a.startTime && store.currentTime < a.startTime + a.duration
    )
    return {
      actSeq:    currentAct?.seq ?? 1,
      startTime: store.currentTime,
      duration:  currentAct ? Math.max(1, currentAct.startTime + currentAct.duration - store.currentTime) : 10,
    }
  }

  function getNextObjectName(prefix: string): string {
    if (!store.project) return `${prefix} 1`
    const allNames: string[] = []
    function collect(objs: SceneObject[]) {
      for (const o of objs) { allNames.push(o.name); if (o.children) collect(o.children) }
    }
    collect(store.project.objects)
    let n = 1
    while (allNames.includes(`${prefix} ${n}`)) n++
    return `${prefix} ${n}`
  }

  function buildNewObject(name: string, parentId?: string): SceneObject {
    let center = mapAreaRef.value?.getViewportCenter() ?? { lon: 121.47, lat: 31.23 }
    if (parentId && store.project) {
      const parent = findObjectById(store.project.objects, parentId)
      if (parent) center = { lon: parent.transform.lon ?? 0, lat: parent.transform.lat ?? 0 }
    }
    const currentAct = store.project?.acts.find(a =>
      store.currentTime >= a.startTime && store.currentTime < a.startTime + a.duration
    )
    const startTime = store.currentTime
    const duration  = currentAct ? (currentAct.startTime + currentAct.duration - store.currentTime) || currentAct.duration : 10
    const baseTransform = { lon: center.lon, lat: center.lat, height: 0 }
    const now = Date.now()
    return {
      id: `obj-${now}`, name, transform: baseTransform, components: [],
      keyframes: [
        { id: `kf-appear-${now}`,     time: startTime,                visible: true, position: { lon: baseTransform.lon, lat: baseTransform.lat, height: baseTransform.height } },
        { id: `kf-disappear-${now}`,  time: startTime + Math.max(1, duration), visible: false },
      ],
      follow: { position: true, rotation: true }, meta: { _origin: 'human' },
    }
  }

  function buildObjectWithComponents(
    id: string, name: string,
    transform: { lon: number; lat: number; height: number },
    components: Component[],
    style?: { color: string; opacity: number }
  ): SceneObject {
    const { startTime, duration } = getCurrentActInfo()
    const now = Date.now()
    return {
      id, name, space: 'map', transform, style, components,
      keyframes: [
        { id: `kf-appear-${now}`,    time: startTime,            visible: true,
          position: { lon: transform.lon, lat: transform.lat, height: transform.height } },
        { id: `kf-disappear-${now}`, time: startTime + duration, visible: false },
      ],
      meta: { _origin: 'human' },
    }
  }

  function buildScreenObject(
    id: string, name: string, component: Component,
    asset: { type: string },
    screenLayout: ScreenLayout,
  ): SceneObject {
    const { actSeq, startTime, duration } = getCurrentActInfo()
    const now = Date.now()
    const screenLayouts = selectedOutputRatio.value ? { [selectedOutputRatio.value]: screenLayout } : undefined
    return {
      id, name, space: 'screen', screenLayout, ...(screenLayouts ? { screenLayouts } : {}),
      transform: { height: 0 }, components: [component],
      track: [{
        id: `track-${now}`,
        startTime,
        duration,
        baseTransform: { height: 0 },
        baseScreenLayout: screenLayout,
        keyframes: [],
        meta: { actSeq },
      }],
      meta: { _origin: 'human', semanticType: asset.type },
    }
  }

  // ─── 对象创建 ─────────────────────────────────────────────

  function createEmptyObject(parentId?: string) {
    if (!store.project) return
    const obj = buildNewObject(getNextObjectName('新建对象'), parentId)
    store.upsertObject(obj)
    if (parentId) {
      store.reparentObject(obj.id, parentId)
      const latest = findObjectById(store.project.objects, obj.id)
      if (latest) store.upsertObject({ ...latest, follow: { position: false, rotation: false } })
    }
    store.select('object', obj.id)
  }

  function onCreateObject(parentId?: string) {
    if (parentId) { pendingChildParentId.value = parentId; childTypePickerOpen.value = true; return }
    if (!store.project) return
    createEmptyObject()
  }

  function createScreenMediaObject(asset: Asset) {
    const id = `media-${Date.now()}`
    const component: Component = asset.type === 'video'
      ? { type: 'media', mediaType: 'video', assetId: asset.id, fit: 'cover', muted: true, volume: 1, playbackRate: 1, trimIn: 0, trimOut: 0 }
      : { type: 'media', mediaType: 'image', assetId: asset.id, fit: 'cover' }
    const obj = buildScreenObject(id, asset.name, component, asset, { x: 0.5, y: 0.3, width: 0.32, height: 0.18, zIndex: 20, fit: 'cover' })
    store.upsertObject(obj); attachPendingChild(obj.id); store.select('object', id)
  }

  function createScreenLabelObject() {
    const id = `screen-label-${Date.now()}`; const name = getNextObjectName('屏幕文本')
    const component: Component = { type: 'screen-label', text: name, fontSize: 28, color: '#ffffff', background: true, backgroundColor: '#000000', fontWeight: 600, lineHeight: 1.35, textAlign: 'center', verticalAlign: 'middle', padding: 10 }
    const obj = buildScreenObject(id, name, component, { type: 'screen-label' }, { x: 0.5, y: 0.7, width: 0.64, height: 0.12, zIndex: 30, fit: 'contain' })
    obj.meta.semanticType = 'screen-label'
    store.upsertObject(obj); store.select('object', id)
  }

  // ─── 放置工具（地图点击回调） ──────────────────────────────

  function toolDefaultName(tool: Tool): string {
    const map: Record<string, string> = { circle: '圆形', rings: '同心圆', polygon: '多边形', trapezoid: '梯形', triangle: '三角形', rectangle: '矩形', line: '线条', railway: '铁路线', blockade: '封锁线', label: '标注', icon: '图标', model: '模型', 'tactical-trend': '趋势箭头' }
    return map[tool] ?? '新建对象'
  }

  function onPlaceSinglePoint(lon: number, lat: number) {
    const tool = activeTool.value; let name = getNextObjectName(toolDefaultName(tool))
    const id = `${tool}-${Date.now()}`; const transform = { lon, lat, height: 0 }
    let components: Component[] = []; let style: { color: string; opacity: number } | undefined

    if (tool === 'circle') {
      style = { color: '#e84040', opacity: 0.3 }
      components = [{ type: 'circle', radius: 50000 }, { type: 'label', text: name, fontSize: 14, offset: { x: 0, y: -30 } }]
    } else if (tool === 'rings') {
      style = { color: '#e84040', opacity: 0.8 }; components = [{ type: 'rings', radii: [30000, 60000, 90000] }]
    } else if (tool === 'label') {
      components = [{ type: 'label', text: name, fontSize: 16, offset: { x: 0, y: 0 } }]
    } else if (tool === 'icon') {
      const assetId = pendingAsset.value?.id ?? ''
      if (pendingAsset.value?.name) name = pendingAsset.value.name
      components = [{ type: 'icon', assetId, width: 32, height: 32 }, { type: 'label', text: name, fontSize: 12, offset: { x: 0, y: 20 } }]
      pendingAsset.value = null
    } else if (tool === 'model') {
      const assetId = pendingAsset.value?.id ?? ''
      if (pendingAsset.value?.name) name = pendingAsset.value.name
      const asset = pendingAsset.value as any
      components = [{ type: 'model', assetId, scale: asset?.scale ?? 1, rotationX: asset?.rotationX ?? 0, rotationY: asset?.rotationY ?? asset?.rotation ?? 0, rotationZ: asset?.rotationZ ?? 0, offsetX: asset?.offsetX ?? 0, offsetY: asset?.offsetY ?? 0, offsetZ: asset?.offsetZ ?? 0 }, { type: 'label', text: name, fontSize: 12, offset: { x: 0, y: 20 } }]
      pendingAsset.value = null
    } else if (tool === 'trapezoid') {
      style = { color: '#4488ff', opacity: 0.3 }; components = [{ type: 'polygon', points: [], shape: 'trapezoid', size: 60000, depth: 30000, topRatio: 0.5, heading: 0 }]
    } else if (tool === 'triangle') {
      style = { color: '#4488ff', opacity: 0.3 }; components = [{ type: 'polygon', points: [], shape: 'triangle', size: 60000, depth: 40000, heading: 0 }]
    } else if (tool === 'rectangle') {
      style = { color: '#4488ff', opacity: 0.3 }; components = [{ type: 'polygon', points: [], shape: 'rectangle', size: 60000, depth: 30000, heading: 0 }]
    }

    const obj = buildObjectWithComponents(id, name, transform, components, style)
    store.upsertObject(obj); attachPendingChild(id); store.select('object', id); activeTool.value = 'select'
  }

  function onPlaceMultiPoint(points: { lon: number; lat: number }[]) {
    const tool = activeTool.value; const name = getNextObjectName(toolDefaultName(tool))
    const id = `${tool}-${Date.now()}`
    let transform: { lon: number; lat: number; height: number }
    let components: Component[] = []; let style: { color: string; opacity: number } | undefined

    if (tool === 'polygon') {
      const centerLon = points.reduce((s, p) => s + p.lon, 0) / points.length
      const centerLat = points.reduce((s, p) => s + p.lat, 0) / points.length
      transform = { lon: centerLon, lat: centerLat, height: 0 }; style = { color: '#4488ff', opacity: 0.25 }
      components = [{ type: 'polygon', points }, { type: 'label', text: name, fontSize: 14, offset: { x: 0, y: 0 } }]
    } else if (tool === 'line') {
      transform = { lon: points[0].lon, lat: points[0].lat, height: 0 }; style = { color: '#ff8200', opacity: 1 }
      components = [{ type: 'line', points, width: 3 }, { type: 'label', text: name, fontSize: 14, offset: { x: 0, y: -20 } }]
    } else if (tool === 'railway') {
      transform = { lon: points[0].lon, lat: points[0].lat, height: 0 }; style = { color: '#888888', opacity: 1 }
      components = [{ type: 'railway', points, width: 3 }]
    } else if (tool === 'blockade') {
      transform = { lon: points[0].lon, lat: points[0].lat, height: 0 }; style = { color: '#e74c3c', opacity: 1 }
      components = [{ type: 'blockade', points, width: 2, blockadePattern: 'half-sleeper', blockadeSide: 'right', patternLength: 8, sleeperColor: '#111111', sleeperWidth: 2.2, sleeperLength: 12, outlineColor: '#111111' }]
    } else if (tool === 'tactical-trend') {
      transform = { lon: points[0].lon, lat: points[0].lat, height: 0 }; style = { color: '#e84040', opacity: 1 }
      components = [{ type: 'tactical', style: 'trend', color: '#e84040', points }]
    } else if (tool === 'kf-path') {
      onKfPathComplete?.(points)
      activeTool.value = 'select'
      return
    } else { return }

    const obj = buildObjectWithComponents(id, name, transform!, components, style)
    store.upsertObject(obj); attachPendingChild(id); store.select('object', id); activeTool.value = 'select'
  }

  // ─── 预制体 ────────────────────────────────────────────────
  const createPrefabTarget    = ref<SceneObject | null>(null)
  const createPrefabDialogOpen = ref(false)
  const prefabPickerOpen      = ref(false)
  const pendingPrefab         = ref<Prefab | null>(null)

  function attachDefaultTracks(obj: SceneObject, _hasParent: boolean) {
    if (obj.track?.length) {
      for (const child of obj.children ?? []) attachDefaultTracks(child, true)
      return
    }
    const currentAct = store.project?.acts.find(a => store.currentTime >= a.startTime && store.currentTime < a.startTime + a.duration)
    const startTime  = store.currentTime
    const duration   = currentAct ? Math.max(1, currentAct.startTime + currentAct.duration - store.currentTime) || currentAct.duration : 10
    obj.track = [{
      id: `track-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      startTime,
      duration,
      baseTransform: { ...obj.transform },
      keyframes: [],
      meta: { actSeq: currentAct?.seq },
    }]
    for (const child of obj.children ?? []) attachDefaultTracks(child, true)
  }

  function stampPrefabMeta(obj: SceneObject, prefab: Prefab) {
    obj.meta = { ...obj.meta, prefabId: prefab.id, prefabName: prefab.name, prefabVersion: prefab.updatedAt }
    for (const child of obj.children ?? []) stampPrefabMeta(child, prefab)
  }
  function detachPrefabMeta(obj: SceneObject) {
    const { prefabId: _a, prefabName: _b, prefabVersion: _c, ...meta } = obj.meta
    obj.meta = meta
    for (const child of obj.children ?? []) detachPrefabMeta(child)
  }

  function onHierarchyCreatePrefab(objectId: string) {
    const obj = findObjectById(store.project?.objects ?? [], objectId)
    if (!obj) return
    createPrefabTarget.value = obj; createPrefabDialogOpen.value = true
  }

  async function onCreatePrefabConfirm(payload: { name: string; prefabType: 'static' | 'dynamic'; group?: string; description?: string }) {
    const obj = createPrefabTarget.value; if (!obj) return
    createPrefabDialogOpen.value = false
    try {
      const created = await createPrefab({ name: payload.name, prefabType: payload.prefabType, group: payload.group, description: payload.description, requiredAssets: collectAssetIds(obj), snapshot: snapshotObject(obj, payload.prefabType) })
      stampPrefabMeta(obj, created); store.upsertObject({ ...obj }); alert(`预制体「${payload.name}」已创建`)
    } catch { alert('创建预制体失败') }
    createPrefabTarget.value = null
  }

  async function onHierarchyUpdatePrefab(objectId: string) {
    const obj = findObjectById(store.project?.objects ?? [], objectId)
    const prefabId = obj?.meta.prefabId
    if (!obj || !prefabId) return
    if (!confirm(`用当前对象「${obj.name}」覆盖来源预制体「${obj.meta.prefabName ?? prefabId}」？`)) return
    try {
      const source  = await fetchPrefab(prefabId)
      const updated = await updatePrefab(prefabId, { snapshot: snapshotObject(obj, source.prefabType), requiredAssets: collectAssetIds(obj), prefabType: source.prefabType, name: source.name, group: source.group, description: source.description, thumbnail: source.thumbnail })
      stampPrefabMeta(obj, updated); store.upsertObject({ ...obj }); alert(`预制体「${updated.name}」已更新`)
    } catch { alert('更新预制体失败') }
  }

  function onHierarchyDetachPrefab(objectId: string) {
    const obj = findObjectById(store.project?.objects ?? [], objectId)
    if (!obj) return
    if (!confirm(`清除「${obj.name}」及其子对象的预制体来源记录？`)) return
    detachPrefabMeta(obj); store.upsertObject({ ...obj })
  }

  function openPrefabPicker() { prefabPickerOpen.value = true; closeCreateMenu() }

  async function onPrefabSelected(item: Asset | Prefab) {
    const prefab = item as Prefab; prefabPickerOpen.value = false
    let full: Prefab
    try { full = await fetchPrefab(prefab.id) } catch { alert('加载预制体失败'); return }
    if (full.prefabType === 'static') {
      const obj = instantiatePrefab(full); attachDefaultTracks(obj, false); stampPrefabMeta(obj, full)
      store.upsertObject(obj); store.select('object', obj.id)
    } else {
      pendingPrefab.value = full
      picker.start((lon, lat) => {
        if (!pendingPrefab.value) return
        const obj = instantiatePrefab(pendingPrefab.value, lon, lat)
        attachDefaultTracks(obj, false); stampPrefabMeta(obj, pendingPrefab.value)
        store.upsertObject(obj); store.select('object', obj.id); pendingPrefab.value = null
      })
    }
  }

  return {
    // 工具栏 UI 状态
    createMenuOpen, ratioMenuOpen, mapStyleOpen, createBtnRef, ratioBtnRef, mapStyleBtnRef, dropdownPos, mapStylePanelPos,
    // 地图风格
    mapStyle, isMapStyleModified, activePresetId, MAP_STYLE_PRESETS,
    // 视图控制
    showAllObjects, sceneMode, terrainEnabled, selectedOutputRatio, ratioOptions, outputRatioLabel, outputStageStyle,
    // 资产 & 子对象
    assetBrowserOpen, pendingPlaceTool, pendingAsset, childTypePickerOpen, pendingChildParentId,
    // 预制体
    createPrefabTarget, createPrefabDialogOpen, prefabPickerOpen,
    // 操作函数
    openCreateMenu, closeCreateMenu, toggleMapStylePanel, updateMapStyle, applyPreset,
    startCreateTool, cancelPendingAssetPlace, onAssetSelectedForPlace,
    toggleSceneMode, toggleTerrain, resetView, openGeoPickerFromToolbar,
    onCreateObject, createEmptyObject, createChildObject, closeChildTypePicker,
    createScreenLabelObject, attachPendingChild,
    onPlaceSinglePoint, onPlaceMultiPoint,
    onHierarchyCreatePrefab, onCreatePrefabConfirm, onHierarchyUpdatePrefab, onHierarchyDetachPrefab,
    openPrefabPicker, onPrefabSelected,
    // 构建辅助（给 useObjectMutations 用）
    getCurrentActInfo, getNextObjectName, buildObjectWithComponents, buildScreenObject, buildNewObject,
  }
}
