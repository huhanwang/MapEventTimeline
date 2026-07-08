import { ref, computed, type Ref } from 'vue'
import { useEditorStore } from '../stores/editor'
import { findObjectById, findParentAndIndex } from '../utils/projectGraph'
import { cameraNodesFromObject, findCameraObject, isCameraObject } from '../utils/cameraObject'
import type MapArea from '../components/MapArea.vue'
import type { CameraNode, ObjectKF, SceneObject } from '../types/project'

type PanelTab = 'props' | 'agent'

export function useSelectionBindings(
  mapAreaRef: Ref<InstanceType<typeof MapArea> | null>,
  activePanelTab: Ref<PanelTab>,
) {
  const store = useEditorStore()

  // ─── 幕 ──────────────────────────────────────────────────
  const selectedAct = computed(() => {
    if (store.selectedType !== 'act' || !store.project) return null
    return store.project.acts.find(a => `act-${a.seq}` === store.selectedId) ?? null
  })

  // ─── 对象 ─────────────────────────────────────────────────
  const selectedObject = computed<SceneObject | null>(() => {
    if (!store.project) return null
    if (store.selectedType === 'object') return findObjectById(store.project.objects, store.selectedId!) ?? null
    if ((store.selectedType === 'track' || store.selectedType === 'keyframe') && store.selectedId) {
      const [objectId] = store.selectedId.split(':')
      return findObjectById(store.project.objects, objectId) ?? null
    }
    return null
  })

  const selectedObjectHasParent = computed(() => {
    if (!store.project || !store.selectedId) return false
    const id = store.selectedType === 'object' ? store.selectedId : store.selectedId.split(':')[0]
    return findParentAndIndex(store.project.objects, id).parent !== null
  })

  // ─── 相机 ─────────────────────────────────────────────────
  const cameraObject = computed(() => store.project ? findCameraObject(store.project.objects) ?? null : null)
  const cameraTrack  = computed(() => cameraNodesFromObject(cameraObject.value))

  const activeCamera = computed(() => {
    const cams = cameraTrack.value
    if (!cams?.length) return null
    const t = store.currentTime
    let active: CameraNode | null = null
    for (const cam of cams) { if (cam.startTime <= t) active = cam; else break }
    return active
  })

  const timelineSelectedObject = computed(() => {
    if (!store.project) return null
    if (store.selectedType === 'act') return cameraObject.value ?? findObjectById(store.project.objects, 'camera-main') ?? null
    return selectedObject.value
  })

  const timelineRootObject = computed(() => {
    if (!store.project || !timelineSelectedObject.value) return null
    const selected = timelineSelectedObject.value
    const parent = findParentAndIndex(store.project.objects, selected.id).parent
    return parent ?? selected
  })

  // ─── 轨道 / 关键帧 ────────────────────────────────────────
  const selectedTrackInfo = computed(() => {
    if (store.selectedType !== 'track' || !store.selectedId || !store.project) return null
    const [objectId, trackId] = store.selectedId.split(':')
    const obj = findObjectById(store.project.objects, objectId)
    if (!obj) return null
    const track = obj.track?.find(n => n.id === trackId)
    return track ? { obj, track } : null
  })

  const selectedKeyframeInfo = computed(() => {
    if (store.selectedType !== 'keyframe' || !store.selectedId || !store.project) return null
    if (store.selectedId.includes('::')) return null
    const [objectId, trackId, indexStr] = store.selectedId.split(':')
    const obj = findObjectById(store.project.objects, objectId)
    if (!obj) return null
    const track = obj.track?.find(n => n.id === trackId)
    if (!track) return null
    const index = parseInt(indexStr)
    const kf = track.keyframes?.[index]
    return kf ? { obj, track, kf, index } : null
  })

  const selectedObjectKeyframeInfo = computed<{ obj: SceneObject; kf: ObjectKF } | null>(() => {
    if (store.selectedType !== 'keyframe' || !store.selectedId || !store.project) return null
    if (!store.selectedId.includes('::')) return null
    const [objectId, kfId] = store.selectedId.split('::')
    const obj = findObjectById(store.project.objects, objectId)
    if (!obj) return null
    const kf = obj.keyframes?.find(k => k.id === kfId)
    return kf ? { obj, kf } : null
  })

  const kfNextPosKf = computed(() => {
    const info = selectedObjectKeyframeInfo.value
    if (!info?.kf.position) return null
    const posKFs = (info.obj.keyframes ?? [])
      .filter(k => k.position !== undefined)
      .sort((a, b) => a.time - b.time)
    const idx = posKFs.findIndex(k => k.id === info.kf.id)
    return idx >= 0 && idx < posKFs.length - 1 ? posKFs[idx + 1] : null
  })

  const kfPathEndPoint = computed(() => {
    const next = kfNextPosKf.value
    return next?.position ? { lon: next.position.lon, lat: next.position.lat } : null
  })

  const kfOutgoingPathConfig = computed(() => {
    const next = kfNextPosKf.value
    return next?.position?.incomingPath ?? null
  })

  const maxTransitionDuration = computed(() => {
    if (store.selectedType !== 'keyframe' || !selectedKeyframeInfo.value) return undefined
    const { obj, track, kf } = selectedKeyframeInfo.value
    if (!isCameraObject(obj)) return undefined
    const kfs = [...(track.keyframes ?? [])].filter(k => !!k.cameraState).sort((a, b) => a.time - b.time)
    const idx = kfs.indexOf(kf)
    if (idx < 0 || idx >= kfs.length - 1) return undefined
    return +(kfs[idx + 1].time - kfs[idx].time).toFixed(1)
  })

  // ─── 事件处理 ─────────────────────────────────────────────
  function onHierarchySelect(id: string) { store.select('object', id) }

  function onHierarchyFocus(id: string) {
    store.select('object', id)
    const obj = store.project ? findObjectById(store.project.objects, id) : undefined
    if (obj) mapAreaRef.value?.focusObject(obj)
  }

  function onPickObject(objectId: string) {
    store.select('object', objectId)
    activePanelTab.value = 'props'
  }

  return {
    selectedAct, selectedObject, selectedObjectHasParent,
    cameraObject, cameraTrack, activeCamera, timelineSelectedObject, timelineRootObject,
    selectedTrackInfo, selectedKeyframeInfo, selectedObjectKeyframeInfo,
    kfNextPosKf, kfPathEndPoint, kfOutgoingPathConfig,
    maxTransitionDuration,
    onHierarchySelect, onHierarchyFocus, onPickObject,
  }
}
