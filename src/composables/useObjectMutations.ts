import { ref, watch, type Ref, type ComputedRef } from 'vue'
import * as Cesium from 'cesium'
import { useEditorStore } from '../stores/editor'
import { useGeoPicker, type ImportedGeoItem, type GeoFeatureCollection } from './useGeoPicker'
import { findObjectById, findParentAndIndex } from '../utils/projectGraph'
import { isCameraObject, cameraStateAtTrackTime, normalizeCameraState } from '../utils/cameraObject'
import { simplifyGeoPoints, type LonLat } from '../utils/geoSimplify'
import { normalizeRailwayComponent, RAILWAY_STYLE_DEFAULTS } from '../utils/railwayStyle'
import type MapArea from '../components/MapArea.vue'
import type { Act, SceneObject, TrackNode, Keyframe, Component, OutputRatio, ScreenLayout, CameraState, CameraNode } from '../types/project'
import type { useSelectionBindings } from './useSelectionBindings'

type PanelTab = 'props' | 'agent'
type GeoFeature = GeoFeatureCollection['features'][number]

export function useObjectMutations(
  mapAreaRef: Ref<InstanceType<typeof MapArea> | null>,
  activePanelTab: Ref<PanelTab>,
  selectedOutputRatio: Ref<OutputRatio | null>,
  selection: ReturnType<typeof useSelectionBindings>,
  getCurrentActInfo: () => { actSeq: number; startTime: number; duration: number },
) {
  const store = useEditorStore()
  const { importedItems: geoImportedItems, GEO_BASE_URL } = useGeoPicker()
  const geoPendingNodeIds = new Set<string>()

  const { selectedAct, selectedObject, selectedTrackInfo, selectedKeyframeInfo, selectedObjectHasParent, cameraObject, cameraTrack } = selection

  // ─── Geo 导入 ─────────────────────────────────────────────

  function extractPolygons(geometry: any): LonLat[][] {
    if (!geometry) return []
    if (geometry.type === 'Polygon') return [(geometry.coordinates[0] as number[][]).map(([lon, lat]) => ({ lon, lat }))]
    if (geometry.type === 'MultiPolygon') return (geometry.coordinates as number[][][][]).map(poly => (poly[0] ?? []).map(([lon, lat]) => ({ lon, lat }))).filter(r => r.length > 0)
    return []
  }

  function extractLines(geometry: any): LonLat[][] {
    if (!geometry) return []
    if (geometry.type === 'LineString') return [(geometry.coordinates as number[][]).map(([lon, lat]) => ({ lon, lat }))]
    if (geometry.type === 'MultiLineString') return (geometry.coordinates as number[][][]).map(line => line.map(([lon, lat]) => ({ lon, lat }))).filter(l => l.length >= 2)
    return []
  }

  function isRailGeoItem(item: Pick<ImportedGeoItem, 'kind' | 'subtype' | 'category' | 'name'>): boolean {
    return /rail|railway|hsr|conventional|铁路|高铁|普铁|铁路线/.test(`${item.kind} ${item.subtype} ${item.category} ${item.name}`.toLowerCase())
  }
  function isRiverGeoItem(item: Pick<ImportedGeoItem, 'kind' | 'subtype' | 'category' | 'name'>): boolean {
    return /river|water|hydro|lake|河|江|水系|湖/.test(`${item.kind} ${item.subtype} ${item.category} ${item.name}`.toLowerCase())
  }
  function geoFeatureCode(feature: GeoFeature): string | undefined {
    const props = feature.properties ?? {}
    const code = props.code ?? props.adcode ?? props.ADM0_A3 ?? props.ISO_A3 ?? props.iso_a3
    return code === undefined || code === null ? undefined : String(code).toUpperCase()
  }
  function filterGeoFeaturesByCode(features: GeoFeature[], featureCode?: string | number): GeoFeature[] {
    if (featureCode === undefined || featureCode === null) return features
    const code = String(featureCode).toUpperCase()
    const filtered = features.filter(f => geoFeatureCode(f) === code)
    return filtered.length > 0 ? filtered : features
  }

  function geoItemToSceneObject(item: ImportedGeoItem): SceneObject | null {
    const features = filterGeoFeaturesByCode(item.previewGeojson.features ?? [], item.featureCode)
    const { actSeq, startTime, duration } = getCurrentActInfo()
    const isPolygon = item.category === 'admin' || item.category === 'maritime' || item.kind === 'lake'
    const now = Date.now()
    const isRail = isRailGeoItem(item)
    const density = Math.max(0.05, Math.min(1, isRail ? 0.22 : item.featureCount > 20000 ? 0.3 : item.featureCount > 5000 ? 0.5 : 0.8))

    if (isPolygon) {
      const polygons = features.flatMap((f: GeoFeature) => extractPolygons(f.geometry))
      if (!polygons.length) return null
      const isWater = item.kind === 'lake' || item.category === 'maritime'
      const color = isWater ? '#58b8ff' : '#4488ff'
      const centerLon = polygons[0].reduce((s: number, p: LonLat) => s + p.lon, 0) / polygons[0].length
      const centerLat = polygons[0].reduce((s: number, p: LonLat) => s + p.lat, 0) / polygons[0].length
      const transform = { lon: centerLon, lat: centerLat, height: 0 }
      return {
        id: `geo-${item.nodeId}-${now}`, name: item.name, transform, style: { color, opacity: 1 },
        components: polygons.map((pts: LonLat[]) => ({ type: 'polygon' as const, points: simplifyGeoPoints(pts, density), geoSourcePoints: pts, geoDensity: density, geoPreset: isWater ? 'river' : 'boundary', fillColor: color, fillOpacity: isWater ? 0.22 : 0.15, strokeColor: color, strokeWidth: 1.5 })),
        track: [{ id: `track-${now}`, startTime, duration, baseTransform: transform, keyframes: [], meta: { actSeq } }],
        meta: { _origin: 'human', semanticType: item.kind, purpose: 'geo', geo: { sourceName: item.name, category: item.category, kind: item.kind, subtype: item.subtype, nodeId: item.nodeId, fullRef: item.fullRef, featureCode: item.featureCode, originalPointCount: polygons.reduce((s, pts) => s + pts.length, 0), density, preset: isWater ? 'river' : 'boundary', lockedType: item.kind } as any },
      }
    }

    const lines = features.flatMap((f: GeoFeature) => extractLines(f.geometry))
    const validLines = lines.filter((l: LonLat[]) => l.length >= 2)
    if (!validLines.length) return null
    const transform = item.bbox ? { lon: (item.bbox[0] + item.bbox[2]) / 2, lat: (item.bbox[1] + item.bbox[3]) / 2, height: 0 } : { lon: validLines[0][0].lon, lat: validLines[0][0].lat, height: 0 }
    const isRiver = isRiverGeoItem(item)
    const color = isRiver ? '#58b8ff' : isRail ? '#888888' : '#d7a11d'
    const compType: 'line' | 'railway' = isRail ? 'railway' : 'line'
    return {
      id: `geo-${item.nodeId}-${now}`, name: item.name, transform, style: { color, opacity: 1 },
      components: validLines.map((points: LonLat[]) => {
        const simplified = simplifyGeoPoints(points, density)
        return isRail
          ? normalizeRailwayComponent({ type: compType, points: simplified, geoSourcePoints: points, geoDensity: density, geoPreset: 'railway', ...RAILWAY_STYLE_DEFAULTS } as Component)
          : { type: compType, points: simplified, geoSourcePoints: points, geoDensity: density, geoPreset: isRiver ? 'river' : 'road', width: isRiver ? 2.5 : 3, color } as Component
      }),
      track: [{ id: `track-${now}`, startTime, duration, baseTransform: transform, keyframes: [], meta: { actSeq } }],
      meta: { _origin: 'human', semanticType: item.kind, purpose: 'geo', geo: { sourceName: item.name, category: item.category, kind: item.kind, subtype: item.subtype, nodeId: item.nodeId, fullRef: item.fullRef, featureCode: item.featureCode, originalPointCount: validLines.reduce((s, pts) => s + pts.length, 0), density, preset: isRail ? 'railway' : isRiver ? 'river' : 'road', lockedType: item.kind } as any },
    }
  }

  watch(geoImportedItems, (items) => {
    if (!store.project) return
    for (const item of items) {
      if (geoPendingNodeIds.has(item.nodeId)) continue
      const obj = geoItemToSceneObject(item)
      if (!obj) continue
      store.upsertObject(obj); store.select('object', obj.id); geoPendingNodeIds.add(item.nodeId)
    }
  }, { deep: true })

  async function hydrateSavedGeoObjects() {
    if (!store.project) return
    const geoObjects: SceneObject[] = []
    function collect(objects: SceneObject[]) {
      for (const obj of objects) {
        if (obj.meta.geo?.fullRef && !obj.components?.some((comp: any) => Array.isArray(comp.points) && comp.points.length > 0)) geoObjects.push(obj)
        if (obj.children) collect(obj.children)
      }
    }
    collect(store.project.objects)
    for (const obj of geoObjects) {
      const geo = obj.meta.geo
      if (!geo?.fullRef) continue
      try {
        const res = await fetch(`${GEO_BASE_URL}/geo/output/${geo.fullRef}`)
        if (!res.ok) continue
        const previewGeojson = await res.json()
        const lockedKind = (geo as any).lockedType ?? geo.kind ?? geo.preset ?? 'road'
        const hydrated = geoItemToSceneObject({ nodeId: geo.nodeId ?? obj.id, name: geo.sourceName ?? obj.name, category: geo.category ?? 'transport', kind: lockedKind, subtype: geo.subtype ?? geo.preset ?? lockedKind, featureCount: geo.originalPointCount ?? 0, previewGeojson, fullRef: geo.fullRef, featureCode: geo.featureCode })
        if (!hydrated) continue
        const components = hydrated.components?.map((comp: any) => {
          const existing = obj.components?.find((cur: any) => cur.type === comp.type || cur.geoPreset === comp.geoPreset) as any
          const sourcePoints = comp.geoSourcePoints ?? comp.points ?? []
          const preset = geo.preset; const nextType = preset === 'railway' && comp.type !== 'polygon' ? 'railway' : comp.type
          const railwayFallback = preset === 'railway' ? RAILWAY_STYLE_DEFAULTS : {}
          return normalizeRailwayComponent({ ...railwayFallback, ...comp, ...existing, type: nextType, points: simplifyGeoPoints(sourcePoints, geo.density ?? comp.geoDensity ?? 0.5), geoDensity: geo.density ?? comp.geoDensity, geoPreset: preset, geoSourcePoints: sourcePoints, railGauge: comp.railGauge ?? (existing as any)?.railGauge } as Component)
        })
        store.upsertObject({ ...obj, transform: obj.transform, style: obj.style ?? hydrated.style, components, meta: { ...obj.meta, geo: { ...hydrated.meta.geo, ...geo } } })
      } catch (error) { console.warn('[geo] failed to hydrate geo object', obj.id, error) }
    }
    store.isDirty = false
  }

  // ─── 幕 ───────────────────────────────────────────────────
  function handleUpdateAct(updates: Partial<Omit<Act, 'seq' | 'startTime'>>) {
    const act = selectedAct.value; if (act) store.updateAct(act.seq, updates)
  }
  function handleDeleteAct() {
    const act = selectedAct.value; if (!act) return
    if (!confirm(`确认删除「${act.title || `幕 ${act.seq}`}」？`)) return
    store.deleteAct(act.seq); store.clearSelection()
  }

  // ─── 相机 / 镜头 ──────────────────────────────────────────
  function getViewerCameraState(): CameraState | null {
    const viewer = mapAreaRef.value?.getViewer(); if (!viewer) return null
    const pos = viewer.camera.positionCartographic
    return { position: { lon: Cesium.Math.toDegrees(pos.longitude), lat: Cesium.Math.toDegrees(pos.latitude), height: pos.height }, orientation: { heading: Cesium.Math.toDegrees(viewer.camera.heading), pitch: Cesium.Math.toDegrees(viewer.camera.pitch), roll: Cesium.Math.toDegrees(viewer.camera.roll) } }
  }

  function handleCaptureKeyframeCamera() {
    const state = getViewerCameraState()
    if (!state || !selectedKeyframeInfo.value || !isCameraObject(selectedKeyframeInfo.value.obj)) return
    const { obj, track, index } = selectedKeyframeInfo.value
    store.updateKeyframe(obj.id, track.id, index, { cameraState: { ...normalizeCameraState(selectedKeyframeInfo.value.kf.cameraState), position: state.position, orientation: state.orientation } })
  }

  function handleFlyToCamera(id: string) {
    const viewer = mapAreaRef.value?.getViewer()
    const cam = cameraTrack.value.find((c: CameraNode) => c.id === id)
    if (!viewer || !cam) return
    viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(cam.position.lon, cam.position.lat, cam.position.height), orientation: { heading: Cesium.Math.toRadians(cam.orientation.heading), pitch: Cesium.Math.toRadians(cam.orientation.pitch), roll: Cesium.Math.toRadians(cam.orientation.roll) }, duration: 1.2 })
  }

  function resolveCameraKeyframeRef(id: string): { obj: SceneObject; track: TrackNode; index: number } | null {
    const obj = cameraObject.value
    const cam = cameraTrack.value.find((c: CameraNode) => c.id === id)
    if (!obj || !cam) return null
    const track = obj.track?.find(t => id === t.id || id.startsWith(`${t.id}:kf-`))
    if (!track?.keyframes?.length) return null
    const index = track.keyframes.findIndex(k => Math.abs(track.startTime + k.time - cam.startTime) < 0.001)
    return index >= 0 ? { obj, track, index } : null
  }

  function handleSelectCameraSegment(id: string) {
    const ref = resolveCameraKeyframeRef(id); if (!ref) return
    store.select('keyframe', `${ref.obj.id}:${ref.track.id}:${ref.index}`)
    activePanelTab.value = 'props'
  }

  function handleResizeCamera(payload: { id: string; duration: number; preview?: boolean }) {
    handleUpdateCameraNodeById(payload.id, { duration: payload.duration }, payload.preview)
  }
  function handleMoveCamera(payload: { id: string; startTime: number; preview?: boolean }) {
    handleUpdateCameraNodeById(payload.id, { startTime: payload.startTime }, payload.preview)
  }

  function handleUpdateCameraNodeById(id: string, updates: Partial<CameraNode>, preview = false) {
    const ref = resolveCameraKeyframeRef(id); if (!ref) return
    const { obj, track, index } = ref; const kf = track.keyframes?.[index]; if (!kf) return
    const dirtyOptions = preview ? { history: false } : undefined
    if (updates.startTime !== undefined) store.updateKeyframe(obj.id, track.id, index, { time: Math.max(0, Math.min(track.duration, updates.startTime - track.startTime)) }, dirtyOptions)
    if (updates.duration !== undefined) {
      const nextKf = track.keyframes?.[index + 1]
      if (nextKf) { store.updateKeyframe(obj.id, track.id, index + 1, { time: Math.max(kf.time + 0.1, Math.min(track.duration, kf.time + updates.duration)) }, dirtyOptions) }
      else { store.updateTrackNode(obj.id, track.id, { duration: updates.duration }, dirtyOptions); syncEndKeyframe(obj.id, track.id, updates.duration, preview) }
    }
  }

  // ─── 轨道 ─────────────────────────────────────────────────
  function syncEndKeyframe(objectId: string, trackId: string, newDuration: number, preview = false) {
    const obj = findObjectById(store.project?.objects ?? [], objectId)
    const track = obj?.track?.find(n => n.id === trackId)
    if (!track?.keyframes?.length) return
    const maxTime = Math.max(...track.keyframes.map(k => k.time))
    const endIdx  = track.keyframes.findIndex(k => k.time === maxTime)
    if (endIdx >= 0 && maxTime !== newDuration) store.updateKeyframe(objectId, trackId, endIdx, { time: newDuration }, preview ? { history: false } : undefined)
  }

  function handleResizeTrack(payload: { objectId: string; trackId: string; duration: number; preview?: boolean }) {
    const dirtyOptions = payload.preview ? { history: false } : undefined
    store.updateTrackNode(payload.objectId, payload.trackId, { duration: payload.duration }, dirtyOptions)
    syncEndKeyframe(payload.objectId, payload.trackId, payload.duration, payload.preview)
  }

  function handleMoveTrack(payload: { objectId: string; trackId: string; startTime: number; preview?: boolean }) {
    const obj   = findObjectById(store.project?.objects ?? [], payload.objectId)
    const track = obj?.track?.find(n => n.id === payload.trackId)
    const patch: Partial<TrackNode> = { startTime: payload.startTime }
    if (track?.extendToEnd) patch.duration = Math.max(0.1, store.totalDuration - payload.startTime)
    const dirtyOptions = payload.preview ? { history: false } : undefined
    store.updateTrackNode(payload.objectId, payload.trackId, patch, dirtyOptions)
    if (patch.duration !== undefined && track?.keyframes?.length) syncEndKeyframe(payload.objectId, payload.trackId, patch.duration, payload.preview)
  }

  function handleAddTrack(payload: { objectId: string; startTime: number }) {
    const obj = store.project ? findObjectById(store.project.objects, payload.objectId) : undefined; if (!obj) return
    const currentAct = store.project?.acts.find(a => payload.startTime >= a.startTime && payload.startTime < a.startTime + a.duration)
    const newTrack: TrackNode = { id: `track-${Date.now()}`, startTime: payload.startTime, duration: currentAct?.duration ?? 10, baseTransform: obj.transform ?? {}, baseStyle: obj.style ?? {}, keyframes: [], meta: { actSeq: currentAct?.seq } }
    store.updateObjectTrack(payload.objectId, [...(obj.track ?? []), newTrack])
  }

  function handleSelectTrack(payload: { objectId: string; trackId: string }) {
    store.select('track', `${payload.objectId}:${payload.trackId}`); activePanelTab.value = 'props'
  }
  function handleSelectKeyframe(payload: { objectId: string; trackId: string; index: number }) {
    store.select('keyframe', `${payload.objectId}:${payload.trackId}:${payload.index}`); activePanelTab.value = 'props'
  }

  function handleAddKeyframeAt(payload: { objectId: string; trackId: string; time: number }) {
    const obj   = findObjectById(store.project?.objects ?? [], payload.objectId)
    const track = obj?.track?.find(n => n.id === payload.trackId); if (!track) return
    const hasParent  = store.project ? findParentAndIndex(store.project.objects, payload.objectId).parent !== null : false
    const followPos  = hasParent && obj?.follow?.position !== false
    const cameraObj  = isCameraObject(obj)
    const hasMotion  = !!track.motion?.points?.length
    const hasExisting = (track.keyframes?.length ?? 0) > 0

    const _track = track  // narrow type for closure
    function makeKf(time: number, isFirst: boolean): Keyframe {
      const base = _track.baseTransform ?? obj?.transform ?? {}
      const relTime = isFirst ? Math.max(0, Math.min(time, _track.duration)) : time
      if (hasMotion) return { time: relTime, easing: 'linear' }
      if (followPos) return { time: relTime, offset: { lon: 0, lat: 0 }, easing: 'linear' }
      if (cameraObj) return { time: relTime, cameraState: cameraStateAtTrackTime(_track, relTime) ?? normalizeCameraState(), easing: 'linear' }
      if (isFirst)   return { time: relTime, transform: { ...base }, easing: 'linear' }
      return { time: relTime, easing: 'linear' }
    }

    store.addKeyframe(payload.objectId, payload.trackId, makeKf(payload.time, !hasExisting))
    const updatedTrack = findObjectById(store.project?.objects ?? [], payload.objectId)?.track?.find(n => n.id === payload.trackId)
    const t = makeKf(payload.time, !hasExisting).time
    const index = updatedTrack?.keyframes?.findIndex(k => k.time === t) ?? -1
    if (index >= 0) store.select('keyframe', `${payload.objectId}:${payload.trackId}:${index}`)
    activePanelTab.value = 'props'
  }

  function handleUpdateTrack(updates: Partial<TrackNode>) {
    if (!selectedTrackInfo.value) return
    const { obj, track } = selectedTrackInfo.value
    const hasParent = store.project ? findParentAndIndex(store.project.objects, obj.id).parent !== null : false
    const followPos = hasParent && obj.follow?.position !== false
    if (followPos && updates.motion?.points?.length) { alert('跟随父对象位置时不能设置运动路径。请先在对象属性中关闭「跟随位置」。'); return }
    const patch = { ...updates }
    if (patch.extendToEnd) patch.duration = Math.max(0.1, store.totalDuration - track.startTime)
    store.updateTrackNode(obj.id, track.id, patch)
    if (patch.duration !== undefined && track.keyframes?.length) syncEndKeyframe(obj.id, track.id, patch.duration)
  }

  function handleDeleteTrack() {
    if (!selectedTrackInfo.value) return
    const { obj, track } = selectedTrackInfo.value
    if (!confirm('确认删除轨道节点？')) return
    store.updateObjectTrack(obj.id, obj.track?.filter(n => n.id !== track.id) ?? [])
    store.clearSelection()
  }

  // ─── 关键帧 ───────────────────────────────────────────────
  function sanitizeKeyframePatch(obj: SceneObject, track: TrackNode, patch: Partial<Keyframe>): Partial<Keyframe> {
    const hasParent = store.project ? findParentAndIndex(store.project.objects, obj.id).parent !== null : false
    const followPos = hasParent && obj.follow?.position !== false
    const hasMotion = !!track.motion?.points?.length
    const next = { ...patch }
    if (hasMotion) {
      if (next.transform) next.transform = { ...next.transform, lon: undefined, lat: undefined, height: undefined }
      if (next.offset) next.offset = { ...next.offset, lon: undefined, lat: undefined }
      return next
    }
    if (followPos && next.transform) next.transform = { ...next.transform, lon: undefined, lat: undefined }
    if (!followPos && next.offset) next.offset = { ...next.offset, lon: undefined, lat: undefined }
    return next
  }

  function handleUpdateKeyframe(patch: Partial<Keyframe>) {
    if (!selectedKeyframeInfo.value) return
    const { obj, track, index } = selectedKeyframeInfo.value
    store.updateKeyframe(obj.id, track.id, index, sanitizeKeyframePatch(obj, track, patch))
  }

  function handleDeleteKeyframe() {
    if (!selectedKeyframeInfo.value) return
    const { obj, track, index } = selectedKeyframeInfo.value
    store.deleteKeyframe(obj.id, track.id, index)
    store.select('track', `${obj.id}:${track.id}`)
  }

  function handlePickKeyframeOffset(payload: { lon: number; lat: number }) {
    if (!selectedKeyframeInfo.value || !store.project) return
    const { obj, track, kf, index } = selectedKeyframeInfo.value
    const parent = findParentAndIndex(store.project.objects, obj.id).parent; if (!parent) return
    const parentPos = store.getObjectWorldPosition(parent.id, track.startTime + kf.time); if (!parentPos) return
    store.updateKeyframe(obj.id, track.id, index, { offset: { ...kf.offset, lon: payload.lon - parentPos.lon, lat: payload.lat - parentPos.lat }, transform: kf.transform ? { ...kf.transform, lon: undefined, lat: undefined } : undefined })
  }

  // ─── 对象 ─────────────────────────────────────────────────
  function handleUpdateObject(updates: Partial<SceneObject>) {
    const obj = selectedObject.value; if (!obj) return
    if (updates.transform && (updates.transform.lon !== obj.transform.lon || updates.transform.lat !== obj.transform.lat)) {
      store.moveObject(obj.id, updates.transform.lon ?? obj.transform.lon ?? 0, updates.transform.lat ?? obj.transform.lat ?? 0)
      const { transform: _t, ...rest } = updates
      if (Object.keys(rest).length) { const latest = findObjectById(store.project?.objects ?? [], obj.id) ?? obj; store.upsertObject({ ...latest, ...rest }) }
    } else {
      store.upsertObject({ ...obj, ...updates })
    }
  }

  function handleUpdateScreenLayout(payload: { id: string; layout: ScreenLayout; preview?: boolean }) {
    const obj = findObjectById(store.project?.objects ?? [], payload.id)
    const ratio = selectedOutputRatio.value; if (!obj || !ratio) return
    const defaultLayout: ScreenLayout = { x: 0.5, y: 0.5, width: 0.32, height: 0.24, zIndex: 20, fit: 'cover', rotation: 0 }
    const current = obj.screenLayouts?.[ratio] ?? (obj.screenLayouts && Object.keys(obj.screenLayouts).length > 0 ? defaultLayout : obj.screenLayout) ?? defaultLayout
    store.upsertObject({ ...obj, screenLayouts: { ...(obj.screenLayouts ?? {}), [ratio]: { ...current, ...payload.layout, zIndex: payload.layout.zIndex ?? current.zIndex ?? 20, fit: payload.layout.fit ?? current.fit ?? 'cover', rotation: payload.layout.rotation ?? current.rotation ?? 0 } } }, payload.preview ? { history: false } : undefined)
  }

  function handleDeleteObject() {
    const obj = selectedObject.value
    if (!obj || !confirm(`确认删除「${obj.name}」？`)) return
    store.deleteObject(obj.id); store.clearSelection()
  }

  // ─── Hierarchy 操作 ───────────────────────────────────────
  function onDeleteObject(id: string) { store.deleteObject(id); if (store.selectedId === id) store.clearSelection() }
  function onRenameObject(id: string, name: string) { const obj = findObjectById(store.project?.objects ?? [], id); if (obj) store.upsertObject({ ...obj, name }) }
  function onReparentObject(payload: { id: string; targetId: string; position: 'before' | 'after' | 'inside' }) {
    if (!store.project) return
    const { id, targetId, position } = payload
    if (position === 'inside') { store.reparentObject(id, targetId) }
    else {
      const { parent, index } = findParentAndIndex(store.project.objects, targetId)
      store.reparentObject(id, parent?.id ?? null, position === 'before' ? index : index + 1)
    }
  }

  function toggleHidden(id: string) {
    const obj = findObjectById(store.project?.objects ?? [], id); if (!obj) return
    obj.hidden = !obj.hidden; store.markDirty()
  }

  // ─── 几何编辑 ─────────────────────────────────────────────
  const editGeometry = ref<{ objectId: string; compIndex: number; points: { lon: number; lat: number }[] } | null>(null)

  function generateShapePoints(comp: any, anchor: { lon: number; lat: number }): { lon: number; lat: number }[] {
    const size = comp.size ?? 60000; const depth = comp.depth ?? 30000
    const topRatio = Math.max(0.05, Math.min(0.95, comp.topRatio ?? 0.5))
    const headingRad = (comp.heading ?? 0) * Math.PI / 180
    const rE = Math.cos(headingRad); const rN = -Math.sin(headingRad); const fE = Math.sin(headingRad); const fN = Math.cos(headingRad)
    const hw = size / 2; const latRad = anchor.lat * Math.PI / 180
    const mPerDegLat = 111320; const mPerDegLon = Math.max(111320 * Math.cos(latRad), 1e-6)
    const off = (eM: number, nM: number) => ({ lon: anchor.lon + eM / mPerDegLon, lat: anchor.lat + nM / mPerDegLat })
    if (comp.shape === 'trapezoid') {
      const topHW = hw * topRatio; const centroidFromFront = depth * (1 + 2 * topRatio) / (3 * (1 + topRatio))
      const front = off(fE * centroidFromFront, fN * centroidFromFront); const rear = off(-fE * (depth - centroidFromFront), -fN * (depth - centroidFromFront))
      return [{ lon: front.lon - rE * hw / mPerDegLon, lat: front.lat - rN * hw / mPerDegLat }, { lon: front.lon + rE * hw / mPerDegLon, lat: front.lat + rN * hw / mPerDegLat }, { lon: rear.lon + rE * topHW / mPerDegLon, lat: rear.lat + rN * topHW / mPerDegLat }, { lon: rear.lon - rE * topHW / mPerDegLon, lat: rear.lat - rN * topHW / mPerDegLat }]
    }
    if (comp.shape === 'triangle') {
      const front = off(fE * depth * 2 / 3, fN * depth * 2 / 3); const rear = off(-fE * depth / 3, -fN * depth / 3)
      return [{ lon: rear.lon - rE * hw / mPerDegLon, lat: rear.lat - rN * hw / mPerDegLat }, { lon: rear.lon + rE * hw / mPerDegLon, lat: rear.lat + rN * hw / mPerDegLat }, front]
    }
    if (comp.shape === 'rectangle') {
      const front = { lon: anchor.lon + fE * depth / 2 / mPerDegLon, lat: anchor.lat + fN * depth / 2 / mPerDegLat }; const rear = { lon: anchor.lon - fE * depth / 2 / mPerDegLon, lat: anchor.lat - fN * depth / 2 / mPerDegLat }
      return [{ lon: front.lon - rE * hw / mPerDegLon, lat: front.lat - rN * hw / mPerDegLat }, { lon: front.lon + rE * hw / mPerDegLon, lat: front.lat + rN * hw / mPerDegLat }, { lon: rear.lon + rE * hw / mPerDegLon, lat: rear.lat + rN * hw / mPerDegLat }, { lon: rear.lon - rE * hw / mPerDegLon, lat: rear.lat - rN * hw / mPerDegLat }]
    }
    return comp.points ?? []
  }

  function enterEditGeometry(objectId: string, compIndex: number) {
    const obj = findObjectById(store.project?.objects ?? [], objectId); if (!obj) return
    const comp = obj.components?.[compIndex]; if (!comp) return
    let pts: { lon: number; lat: number }[] = []
    if (comp.type === 'polygon') {
      if (comp.shape && comp.shape !== 'custom') {
        pts = generateShapePoints(comp, { lon: obj.transform.lon ?? 0, lat: obj.transform.lat ?? 0 })
        const components = [...(obj.components ?? [])]; components[compIndex] = { ...comp, shape: 'custom' as const, points: pts }
        store.upsertObject({ ...obj, components })
      } else { pts = [...(comp.points ?? [])] }
    } else if (comp.type === 'line' || comp.type === 'railway' || comp.type === 'blockade' || comp.type === 'tactical') {
      pts = [...(comp.points ?? [])]
    }
    if (pts.length === 0) return
    editGeometry.value = { objectId, compIndex, points: pts }
  }

  function exitEditGeometry() { editGeometry.value = null }

  function applyEditPoints(objectId: string, compIndex: number, pts: { lon: number; lat: number }[], forceRebuild = false) {
    const obj = findObjectById(store.project?.objects ?? [], objectId); if (!obj) return
    const comp = obj.components?.[compIndex]; if (!comp) return
    const components = [...(obj.components ?? [])]
    if (comp.type === 'polygon' || comp.type === 'line' || comp.type === 'railway' || comp.type === 'blockade') components[compIndex] = { ...comp, points: pts }
    else if (comp.type === 'tactical') { components[compIndex] = { ...comp, points: pts }; forceRebuild = true }
    store.upsertObject({ ...obj, components })
  }

  function onEditPointMove(payload: { objectId: string; compIndex: number; pointIndex: number; lon: number; lat: number }) {
    if (!editGeometry.value) return
    const pts = [...editGeometry.value.points]; pts[payload.pointIndex] = { lon: payload.lon, lat: payload.lat }
    editGeometry.value = { ...editGeometry.value, points: pts }; applyEditPoints(payload.objectId, payload.compIndex, pts)
  }

  function onEditPointCommit(payload: { objectId: string; compIndex: number; points: { lon: number; lat: number }[] }) {
    editGeometry.value = { ...editGeometry.value!, points: payload.points }; applyEditPoints(payload.objectId, payload.compIndex, payload.points, true)
  }

  return {
    // geo
    hydrateSavedGeoObjects,
    // 幕
    handleUpdateAct, handleDeleteAct,
    // 相机
    handleCaptureKeyframeCamera, handleFlyToCamera, handleSelectCameraSegment, handleResizeCamera, handleMoveCamera,
    // 轨道
    handleResizeTrack, handleMoveTrack, handleAddTrack, handleSelectTrack, handleAddKeyframeAt,
    handleUpdateTrack, handleDeleteTrack, syncEndKeyframe,
    // 关键帧
    handleSelectKeyframe, handleUpdateKeyframe, handleDeleteKeyframe, handlePickKeyframeOffset,
    // 对象
    handleUpdateObject, handleUpdateScreenLayout, handleDeleteObject,
    // hierarchy
    onDeleteObject, onRenameObject, onReparentObject, toggleHidden,
    // 几何编辑
    editGeometry, enterEditGeometry, exitEditGeometry, onEditPointMove, onEditPointCommit,
  }
}
