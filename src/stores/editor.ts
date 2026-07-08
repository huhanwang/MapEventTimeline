import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { ProjectFile, Act, SceneObject, ObjectKF, Keyframe, TrackNode } from '../types/project'
import { cameraNodesFromObject, ensureCameraObject, findCameraObject, isCameraObject, pinCameraObjectToTop, syncMainCameraTrackDuration } from '../utils/cameraObject'
import { createTimelinePlayer } from '../utils/timelinePlayer'
import { getObjectStateAtTime } from '../utils/objectState'
import { normalizeRailwayStylesInObjects } from '../utils/railwayStyle'
import { assertValidProject, validateProject } from '../utils/projectValidation'

interface DirtyOptions {
  history?: boolean
}

function stripRuntimeGeoCacheFromObject(obj: SceneObject): SceneObject {
  const components = obj.components?.map((comp: any) => {
    if (!obj.meta.geo && !comp.geoSourcePoints) return comp
    const { geoSourcePoints, points, ...rest } = comp
    return rest
  })
  return {
    ...obj,
    components,
    children: obj.children?.map(stripRuntimeGeoCacheFromObject),
  }
}

function serializeProjectForSave(data: ProjectFile): ProjectFile {
  const { camera: _deprecatedCamera, ...rest } = data as ProjectFile & { camera?: unknown }
  return {
    ...rest,
    objects: normalizeRailwayStylesInObjects(data.objects).map(stripRuntimeGeoCacheFromObject),
  }
}

export const useEditorStore = defineStore('editor', () => {

  // ─── 状态 ────────────────────────────────────────────────
  const project = ref<ProjectFile | null>(null)
  const currentProjectId = ref<string | null>(null)
  const isDirty = ref(false)
  const isSaving = ref(false)
  const undoStack = ref<string[]>([])
  const redoStack = ref<string[]>([])

  // 播放
  const currentTime = ref(0)
  const isPlaying = ref(false)
  const timelinePlayer = createTimelinePlayer({
    getTime: () => currentTime.value,
    setTime: (time) => { currentTime.value = time },
    getDuration: () => totalDuration.value,
    getPlaying: () => isPlaying.value,
    setPlaying: (playing) => { isPlaying.value = playing },
  })

  function play(options?: { rate?: number; endTime?: number }) {
    timelinePlayer.play(options)
  }

  function pause() {
    timelinePlayer.pause()
  }

  function seek(time: number) {
    timelinePlayer.seek(time)
  }

  function getActsEnd() {
    return project.value?.acts.reduce((max, act) => Math.max(max, act.startTime + act.duration), 0) ?? 0
  }

  // 总时长：取最后一个相机节点的结束时间，或所有幕的结束时间，取较大值
  const totalDuration = computed(() => {
    if (!project.value) return 60
    const actEnd = getActsEnd()
    const cameraNodes = cameraNodesFromObject(findCameraObject(project.value.objects))
    const camEnd = cameraNodes.length
      ? cameraNodes[cameraNodes.length - 1].startTime
        + cameraNodes[cameraNodes.length - 1].duration
      : 0
    return Math.max(actEnd, camEnd, 10)
  })

  // 选中
  type SelectionType = 'act' | 'object' | 'track' | 'keyframe' | null
  const selectedType = ref<SelectionType>(null)
  const selectedId = ref<string | null>(null)

  function select(type: SelectionType, id: string | null) {
    selectedType.value = type
    selectedId.value = id
  }
  function clearSelection() {
    selectedType.value = null
    selectedId.value = null
  }

  // ─── 生命周期 ─────────────────────────────────────────────

  async function loadProject(projectId: string) {
    const res = await fetch(`/api/projects/${projectId}`)
    if (!res.ok) throw new Error('Failed to load project')
    const loaded: ProjectFile = await res.json()
    loaded.objects = normalizeRailwayStylesInObjects(loaded.objects)
    const camera = ensureCameraObject(loaded.objects)
    pinCameraObjectToTop(loaded.objects, camera.id)
    project.value = loaded
    normalizeActTimeline(true)
    resetHistory()
    currentProjectId.value = projectId
    isDirty.value = false
    currentTime.value = 0
  }

  async function saveProject() {
    if (!currentProjectId.value || !project.value) return
    normalizeActTimeline()
    const projectToSave = serializeProjectForSave(project.value)
    const validationIssues = validateProject(projectToSave)
    const validationWarnings = validationIssues.filter(issue => issue.severity === 'warning')
    if (validationWarnings.length > 0) {
      console.warn('[project validation] save warnings', validationWarnings)
    }
    assertValidProject(projectToSave)
    isSaving.value = true
    try {
      const res = await fetch(`/api/projects/${currentProjectId.value}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(projectToSave)
      })
      if (!res.ok) throw new Error('Failed to save project')
      isDirty.value = false
    } finally {
      isSaving.value = false
    }
  }

  function projectSnapshot(): string {
    return project.value ? JSON.stringify(project.value) : ''
  }

  function restoreProjectSnapshot(snapshot: string) {
    project.value = JSON.parse(snapshot)
    currentTime.value = Math.max(0, Math.min(currentTime.value, totalDuration.value))
  }

  function resetHistory() {
    undoStack.value = project.value ? [projectSnapshot()] : []
    redoStack.value = []
  }

  function commitHistory() {
    if (!project.value) return
    const snapshot = projectSnapshot()
    if (undoStack.value[undoStack.value.length - 1] === snapshot) return
    undoStack.value.push(snapshot)
    if (undoStack.value.length > 80) undoStack.value.shift()
    redoStack.value = []
  }

  function markDirty(options: DirtyOptions = {}) {
    if (options.history !== false) commitHistory()
    isDirty.value = true
  }

  function undo() {
    if (undoStack.value.length <= 1) return
    const current = undoStack.value.pop()
    if (current) redoStack.value.push(current)
    const previous = undoStack.value[undoStack.value.length - 1]
    if (previous) {
      restoreProjectSnapshot(previous)
      isDirty.value = true
    }
  }

  function redo() {
    const next = redoStack.value.pop()
    if (!next) return
    undoStack.value.push(next)
    restoreProjectSnapshot(next)
    isDirty.value = true
  }

  // ─── Act 操作 ─────────────────────────────────────────────

  // 规整幕时间：幕按数组顺序连续排列；拖动只改变顺序，不改时长。
  function normalizeActTimeline(sortByStart = false) {
    if (!project.value) return
    const acts = project.value.acts
    if (sortByStart) acts.sort((a, b) => a.startTime - b.startTime || a.seq - b.seq)
    let cursor = 0
    for (const act of acts) {
      act.duration = Math.max(1, act.duration)
      act.startTime = cursor
      cursor = act.startTime + act.duration
    }
    syncMainCameraTrackDuration(findCameraObject(project.value.objects), getActsEnd())
  }

  function updateActDuration(seq: number, duration: number) {
    if (!project.value) return
    const act = project.value.acts.find(a => a.seq === seq)
    if (!act) return
    act.duration = Math.max(1, duration)
    normalizeActTimeline()
    markDirty()
  }

  function updateAct(seq: number, patch: Partial<Omit<Act, 'seq' | 'startTime'>>) {
    if (!project.value) return
    const act = project.value.acts.find(a => a.seq === seq)
    if (!act) return
    Object.assign(act, patch)
    if (patch.duration !== undefined) normalizeActTimeline()
    markDirty()
  }

  function addAct(atTime?: number) {
    if (!project.value) return
    const seq = project.value.acts.reduce((max, act) => Math.max(max, act.seq), 0) + 1
    const insertionTime = Math.max(0, atTime ?? getActsEnd())
    const insertIndex = findActInsertIndex(insertionTime, project.value.acts)
    project.value.acts.splice(insertIndex, 0, {
      seq,
      title: `幕 ${seq}`,
      narration: '',
      goal: '',
      duration: 10,
      startTime: 0,
    })
    normalizeActTimeline()
    markDirty()
  }

  function moveAct(seq: number, targetTime: number) {
    if (!project.value) return
    const from = project.value.acts.findIndex(item => item.seq === seq)
    if (from < 0) return
    const [act] = project.value.acts.splice(from, 1)
    const insertIndex = findActInsertIndex(Math.max(0, targetTime), project.value.acts)
    project.value.acts.splice(insertIndex, 0, act)
    normalizeActTimeline()
    markDirty()
  }

  function deleteAct(seq: number) {
    if (!project.value) return
    const before = project.value.acts.length
    project.value.acts = project.value.acts.filter(act => act.seq !== seq)
    if (project.value.acts.length === before) return
    normalizeActTimeline()
    markDirty()
  }

  function findActInsertIndex(time: number, acts: Act[]): number {
    const idx = acts.findIndex(act => time < act.startTime + act.duration)
    if (idx < 0) return acts.length
    const act = acts[idx]
    return time <= act.startTime ? idx : idx + 1
  }

  // ─── Object 操作 ──────────────────────────────────────────

  function upsertObject(obj: SceneObject, options: DirtyOptions = {}) {
    if (!project.value) return
    // 先尝试顶层
    const idx = project.value.objects.findIndex(o => o.id === obj.id)
    if (idx >= 0) { project.value.objects[idx] = obj; markDirty(options); return }
    // 再尝试 children 里（递归替换）
    if (replaceInChildren(project.value.objects, obj)) { markDirty(options); return }
    // 找不到则追加到顶层
    project.value.objects.push(obj)
    markDirty(options)
  }

  function replaceInChildren(objects: SceneObject[], obj: SceneObject): boolean {
    for (const o of objects) {
      if (!o.children) continue
      const idx = o.children.findIndex(c => c.id === obj.id)
      if (idx >= 0) { o.children[idx] = obj; return true }
      if (replaceInChildren(o.children, obj)) return true
    }
    return false
  }

  function deleteObject(id: string) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, id)
    if (isCameraObject(obj)) return
    project.value.objects = project.value.objects.filter(o => o.id !== id)
    // 同时从所有 children 里删除
    removeFromChildren(project.value.objects, id)
    markDirty()
  }

  function removeFromChildren(objects: SceneObject[], id: string) {
    for (const obj of objects) {
      if (obj.children) {
        obj.children = obj.children.filter(c => c.id !== id)
        removeFromChildren(obj.children, id)
      }
    }
  }

  function reparentObject(id: string, newParentId: string | null, insertIndex?: number) {
    if (!project.value) return
    // 1. 找到对象
    const obj = findObjectById(project.value.objects, id)
    if (!obj) return
    if (newParentId === id || (newParentId && containsObjectId(obj, newParentId))) return
    if (newParentId && !findObjectById(project.value.objects, newParentId)) return
    const oldPosition = findParentAndIndex(project.value.objects, id)
    let nextInsertIndex = insertIndex
    const oldParentId = oldPosition.parent?.id ?? null
    if (
      nextInsertIndex !== undefined &&
      oldParentId === newParentId &&
      oldPosition.index >= 0 &&
      oldPosition.index < nextInsertIndex
    ) {
      nextInsertIndex -= 1
    }
    // 2. 从原位置移除
    project.value.objects = project.value.objects.filter(o => o.id !== id)
    removeFromChildren(project.value.objects, id)
    // 3. 插入到新位置
    if (newParentId === null) {
      // 移到顶层
      if (nextInsertIndex !== undefined && nextInsertIndex >= 0) {
        project.value.objects.splice(nextInsertIndex, 0, obj)
      } else {
        project.value.objects.push(obj)
      }
    } else {
      // 移到某个对象的 children
      const parent = findObjectById(project.value.objects, newParentId)
      if (!parent) return
      if (!parent.children) parent.children = []
      if (nextInsertIndex !== undefined && nextInsertIndex >= 0) {
        parent.children.splice(nextInsertIndex, 0, obj)
      } else {
        parent.children.push(obj)
      }
    }
    markDirty()
  }

  function containsObjectId(obj: SceneObject, id: string): boolean {
    return obj.children?.some(child => child.id === id || containsObjectId(child, id)) ?? false
  }

  function findParentAndIndex(objects: SceneObject[], id: string, parent: SceneObject | null = null): { parent: SceneObject | null; index: number } {
    for (let i = 0; i < objects.length; i++) {
      if (objects[i].id === id) return { parent, index: i }
      const found = findParentAndIndex(objects[i].children ?? [], id, objects[i])
      if (found.index >= 0) return found
    }
    return { parent: null, index: -1 }
  }

  function addObjectKeyframe(objectId: string, kf: ObjectKF) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, objectId)
    if (!obj) return
    const kfs = [...(obj.keyframes ?? [])]
    kfs.push(kf)
    kfs.sort((a, b) => a.time - b.time)
    obj.keyframes = kfs
    markDirty()
  }

  // 新增：更新一个关键帧
  function updateObjectKeyframe(objectId: string, kfId: string, patch: Partial<ObjectKF>, options: DirtyOptions = {}) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, objectId)
    if (!obj) return
    const kfs = (obj.keyframes ?? []).map(k => k.id === kfId ? { ...k, ...patch } : k)
    kfs.sort((a, b) => a.time - b.time)
    obj.keyframes = kfs
    markDirty(options)
  }

  // 新增：删除一个关键帧
  function deleteObjectKeyframe(objectId: string, kfId: string) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, objectId)
    if (!obj) return
    obj.keyframes = (obj.keyframes ?? []).filter(k => k.id !== kfId)
    markDirty()
  }

  function updateObjectTrack(objectId: string, track: TrackNode[], options: DirtyOptions = {}) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, objectId)
    if (!obj) return
    obj.track = track
    markDirty(options)
  }

  function updateTrackNode(objectId: string, trackId: string, patch: Partial<TrackNode>, options: DirtyOptions = {}) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, objectId)
    const track = obj?.track?.find(t => t.id === trackId)
    if (!track) return
    Object.assign(track, patch)
    if (track.keyframes?.length) {
      track.keyframes = [...track.keyframes].sort((a, b) => a.time - b.time)
    }
    markDirty(options)
  }

  function addKeyframe(objectId: string, trackId: string, keyframe: Keyframe, options: DirtyOptions = {}) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, objectId)
    const track = obj?.track?.find(t => t.id === trackId)
    if (!track) return
    track.keyframes = [...(track.keyframes ?? []), keyframe].sort((a, b) => a.time - b.time)
    markDirty(options)
  }

  function updateKeyframe(objectId: string, trackId: string, index: number, patch: Partial<Keyframe>, options: DirtyOptions = {}) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, objectId)
    const track = obj?.track?.find(t => t.id === trackId)
    const keyframe = track?.keyframes?.[index]
    if (!track || !keyframe) return
    track.keyframes![index] = { ...keyframe, ...patch }
    track.keyframes = [...track.keyframes!].sort((a, b) => a.time - b.time)
    markDirty(options)
  }

  function deleteKeyframe(objectId: string, trackId: string, index: number, options: DirtyOptions = {}) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, objectId)
    const track = obj?.track?.find(t => t.id === trackId)
    if (!track?.keyframes?.[index]) return
    track.keyframes = track.keyframes.filter((_, i) => i !== index)
    markDirty(options)
  }

  // 递归查找对象（支持 children）
  function findObjectById(objects: SceneObject[], id: string): SceneObject | undefined {
    for (const obj of objects) {
      if (obj.id === id) return obj
      if (obj.children) {
        const found = findObjectById(obj.children, id)
        if (found) return found
      }
    }
  }

  // 移动对象：更新自身坐标，并递归同步 followParent=true 的子孙
  // 无论对象本身是否有父对象，一律用绝对坐标处理；followParent 仅决定子对象是否跟随
  function moveObject(id: string, newLon: number, newLat: number) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, id)
    if (!obj) return
    const currentPos = currentWorldPosition(obj, currentTime.value)
    const dLon = newLon - currentPos.lon
    const dLat = newLat - currentPos.lat
    if (dLon === 0 && dLat === 0) return

    const hasPositionKf = hasPositionKeyframe(obj)
    if (!hasPositionKf) {
      const oldLon = obj.transform.lon ?? currentPos.lon
      const oldLat = obj.transform.lat ?? currentPos.lat
      const directDLon = newLon - oldLon
      const directDLat = newLat - oldLat
      obj.transform.lon = newLon
      obj.transform.lat = newLat
      translateKeyframeGeometry(obj, directDLon, directDLat)
      translateObjectGeometry(obj, directDLon, directDLat)
      translateFollowingChildren(obj.children ?? [], directDLon, directDLat)
      markDirty()
      return
    }

    obj.transform.lon = (obj.transform.lon ?? currentPos.lon) + dLon
    obj.transform.lat = (obj.transform.lat ?? currentPos.lat) + dLat
    translateObjectGeometry(obj, dLon, dLat)
    translateKeyframeGeometry(obj, dLon, dLat)
    translateFollowingChildren(obj.children ?? [], dLon, dLat)
    markDirty()
  }

  function getObjectWorldPosition(id: string, time = currentTime.value): { lon: number; lat: number } | null {
    if (!project.value) return null
    const obj = findObjectById(project.value.objects, id)
    return obj ? currentWorldPosition(obj, time) : null
  }

  function currentWorldPosition(obj: SceneObject, time: number): { lon: number; lat: number } {
    return currentObjectPosition(obj, time)
  }

  function currentObjectPosition(obj: SceneObject, time: number): { lon: number; lat: number } {
    const st = getObjectStateAtTime(obj, time)
    return { lon: st.transform.lon ?? obj.transform.lon ?? 0, lat: st.transform.lat ?? obj.transform.lat ?? 0 }
  }

  // 递归平移 followParent=true 的子对象（含其子孙）
  function translateFollowingChildren(children: SceneObject[], dLon: number, dLat: number) {
    for (const child of children) {
      const follows = child.followParent !== false && child.follow?.position !== false
      if (!follows) continue
      child.transform.lon = (child.transform.lon ?? 0) + dLon
      child.transform.lat = (child.transform.lat ?? 0) + dLat
      translateObjectGeometry(child, dLon, dLat)
      translateKeyframeGeometry(child, dLon, dLat)
      translateFollowingChildren(child.children ?? [], dLon, dLat)
    }
  }

  function translateObjectGeometry(obj: SceneObject, dLon: number, dLat: number) {
    if (obj.space === 'screen' || obj.space === 'camera') return
    for (const comp of obj.components ?? []) {
      if ((comp.type === 'line' || comp.type === 'railway' || comp.type === 'blockade' || comp.type === 'polygon' || comp.type === 'tactical') && comp.points?.length) {
        comp.points = comp.points.map(pt => ({ ...pt, lon: pt.lon + dLon, lat: pt.lat + dLat }))
      }
      if ((comp.type === 'line' || comp.type === 'railway' || comp.type === 'blockade' || comp.type === 'polygon') && comp.geoSourcePoints?.length) {
        comp.geoSourcePoints = comp.geoSourcePoints.map(pt => ({ ...pt, lon: pt.lon + dLon, lat: pt.lat + dLat }))
      }
    }
  }

  function translateKeyframeGeometry(obj: SceneObject, dLon: number, dLat: number) {
    for (const kf of obj.keyframes ?? []) {
      if (kf.position) {
        kf.position.lon += dLon
        kf.position.lat += dLat
        if (kf.position.incomingPath?.points?.length) {
          kf.position.incomingPath.points = kf.position.incomingPath.points.map(pt => ({ ...pt, lon: pt.lon + dLon, lat: pt.lat + dLat }))
        }
      }
      kf.components?.forEach(c => {
        if (c.props.points?.length) {
          c.props.points = c.props.points.map(pt => ({ ...pt, lon: pt.lon + dLon, lat: pt.lat + dLat }))
        }
      })
    }
  }

  function hasPositionKeyframe(obj: SceneObject): boolean {
    return (obj.keyframes ?? []).filter(k => k.position !== undefined).length > 1
  }

  // ─── 导出 ─────────────────────────────────────────────────

  return {
    project, currentProjectId, isDirty, isSaving,
    currentTime, isPlaying, totalDuration,
    selectedType, selectedId,
    select, clearSelection,
    play, pause, seek,
    loadProject, saveProject, markDirty,
    undo, redo,
    recalcActStartTimes: normalizeActTimeline,
    updateAct, updateActDuration, addAct, moveAct, deleteAct,
    upsertObject, deleteObject, reparentObject,
    addObjectKeyframe, updateObjectKeyframe, deleteObjectKeyframe,
    updateObjectTrack, updateTrackNode, addKeyframe, updateKeyframe, deleteKeyframe,
    findObjectById, moveObject, getObjectWorldPosition, hasPositionKeyframe,
  }
})
