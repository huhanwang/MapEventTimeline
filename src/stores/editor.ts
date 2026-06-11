import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { ProjectFile, Act, SceneObject, TrackNode, Keyframe } from '../types/project'
import { cameraNodesFromObject, ensureCameraObject, findCameraObject, isCameraObject, pinCameraObjectToTop, syncMainCameraTrackDuration } from '../utils/cameraObject'
import { createTimelinePlayer } from '../utils/timelinePlayer'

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
    objects: data.objects.map(stripRuntimeGeoCacheFromObject),
  }
}

function syncExtendToEndTracksInObject(obj: SceneObject, endTime: number) {
  if (obj.track?.length) {
    for (const track of obj.track) {
      if (!track.extendToEnd) continue
      const previousDuration = track.duration
      track.duration = Math.max(0.1, endTime - track.startTime)
      syncEndKeyframeForTrack(track, previousDuration)
    }
  }
  obj.children?.forEach(child => syncExtendToEndTracksInObject(child, endTime))
}

function syncEndKeyframeForTrack(track: TrackNode, previousDuration: number) {
  if (!track.keyframes?.length) return
  const maxTime = Math.max(...track.keyframes.map(k => k.time))
  if (Math.abs(maxTime - previousDuration) > 0.001) return
  const endIdx = track.keyframes.findIndex(k => k.time === maxTime)
  if (endIdx >= 0) track.keyframes[endIdx] = { ...track.keyframes[endIdx], time: track.duration }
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
    syncExtendToEndTracks()
    isSaving.value = true
    try {
      const res = await fetch(`/api/projects/${currentProjectId.value}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(serializeProjectForSave(project.value))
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
    syncExtendToEndTracks()
  }

  function syncExtendToEndTracks() {
    if (!project.value) return
    const endTime = getActsEnd()
    project.value.objects.forEach(obj => syncExtendToEndTracksInObject(obj, endTime))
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

  function updateObjectTrack(objectId: string, track: TrackNode[]) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, objectId)
    if (!obj) return
    obj.track = track
    markDirty()
  }

  function updateTrackNode(objectId: string, trackId: string, patch: Partial<TrackNode>, options: DirtyOptions = {}) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, objectId)
    if (!obj?.track) return
    const idx = obj.track.findIndex(n => n.id === trackId)
    if (idx < 0) return
    // 替换整个节点引用，确保 Vue deep watch 能检测到变化
    obj.track[idx] = { ...obj.track[idx], ...patch }
    markDirty(options)
  }

  function addKeyframe(objectId: string, trackId: string, kf: Keyframe) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, objectId)
    if (!obj?.track) return
    const node = obj.track.find(n => n.id === trackId)
    if (!node) return
    if (!node.keyframes) node.keyframes = []
    node.keyframes.push(kf)
    node.keyframes.sort((a, b) => a.time - b.time)
    markDirty()
  }

  function updateKeyframe(objectId: string, trackId: string, index: number, patch: Partial<Keyframe>, options: DirtyOptions = {}) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, objectId)
    if (!obj?.track) return
    const node = obj.track.find(n => n.id === trackId)
    if (!node?.keyframes?.[index]) return
    Object.assign(node.keyframes[index], patch)
    node.keyframes.sort((a, b) => a.time - b.time)
    markDirty(options)
  }

  function deleteKeyframe(objectId: string, trackId: string, index: number) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, objectId)
    if (!obj?.track) return
    const node = obj.track.find(n => n.id === trackId)
    if (!node?.keyframes) return
    node.keyframes.splice(index, 1)
    markDirty()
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

  // 移动对象：更新自身坐标，并递归同步 follow.position=true 且无位置关键帧的子孙
  function moveObject(id: string, newLon: number, newLat: number) {
    if (!project.value) return
    const obj = findObjectById(project.value.objects, id)
    if (!obj) return
    const parentInfo = findParentAndIndex(project.value.objects, id)
    const followsParent = !!parentInfo.parent && obj.follow?.position !== false
    const currentPos = currentWorldPosition(obj, currentTime.value)
    const dLon = newLon - currentPos.lon
    const dLat = newLat - currentPos.lat
    if (dLon === 0 && dLat === 0) return
    if (followsParent) {
      const parentPos = currentWorldPosition(parentInfo.parent!, currentTime.value)
      const currentOffsetPos = currentOffset(obj, currentTime.value)
      const nextOffset = {
        lon: newLon - parentPos.lon,
        lat: newLat - parentPos.lat,
      }
      const offsetDelta = {
        lon: nextOffset.lon - currentOffsetPos.lon,
        lat: nextOffset.lat - currentOffsetPos.lat,
      }
      if (offsetDelta.lon === 0 && offsetDelta.lat === 0) return
      translateFollowOffsets(obj, offsetDelta.lon, offsetDelta.lat)
      markDirty()
      return
    }

    const hasMotion = obj.track?.some(node => (node.motion?.points?.length ?? 0) > 0) ?? false
    const hasPositionKf = hasPositionKeyframe(obj)
    if (!hasMotion && !hasPositionKf) {
      const oldLon = obj.transform.lon ?? currentPos.lon
      const oldLat = obj.transform.lat ?? currentPos.lat
      const directDLon = newLon - oldLon
      const directDLat = newLat - oldLat
      obj.transform.lon = newLon
      obj.transform.lat = newLat
      if (obj.track) {
        for (const node of obj.track) {
          if (node.baseTransform) {
            if (node.baseTransform.lon !== undefined) node.baseTransform.lon = newLon
            if (node.baseTransform.lat !== undefined) node.baseTransform.lat = newLat
          }
        }
      }
      translateObjectGeometry(obj, directDLon, directDLat)
      translateDetachedDescendants(obj.children ?? [], directDLon, directDLat)
      markDirty()
      return
    }

    obj.transform.lon = (obj.transform.lon ?? currentPos.lon) + dLon
    obj.transform.lat = (obj.transform.lat ?? currentPos.lat) + dLat
    translateObjectGeometry(obj, dLon, dLat)
    // 同步 baseTransform
    if (obj.track) {
      for (const node of obj.track) {
        if (node.baseTransform) {
          if (node.baseTransform.lon !== undefined) node.baseTransform.lon += dLon
          if (node.baseTransform.lat !== undefined) node.baseTransform.lat += dLat
        }
        translateTrackGeometry(node, dLon, dLat)
      }
    }
    translateDetachedDescendants(obj.children ?? [], dLon, dLat)
    markDirty()
  }

  function getObjectWorldPosition(id: string, time = currentTime.value): { lon: number; lat: number } | null {
    if (!project.value) return null
    const obj = findObjectById(project.value.objects, id)
    return obj ? currentWorldPosition(obj, time) : null
  }

  function currentWorldPosition(obj: SceneObject, time: number): { lon: number; lat: number } {
    if (!project.value) return currentObjectPosition(obj, time)
    const parentInfo = findParentAndIndex(project.value.objects, obj.id)
    const parent = parentInfo.parent
    const followsParent = !!parent && obj.follow?.position !== false
    if (!parent || !followsParent) return currentObjectPosition(obj, time)
    const parentPos = currentWorldPosition(parent, time)
    const offset = currentOffset(obj, time)
    return {
      lon: parentPos.lon + offset.lon,
      lat: parentPos.lat + offset.lat,
    }
  }

  function currentObjectPosition(obj: SceneObject, time: number): { lon: number; lat: number } {
    const node = obj.track?.find(track => time >= track.startTime && time < track.startTime + track.duration)
    if (!node) return { lon: obj.transform.lon ?? 0, lat: obj.transform.lat ?? 0 }
    const rel = time - node.startTime
    const kfs = [...(node.keyframes ?? [])].filter(kf => kf.transform?.lon !== undefined || kf.transform?.lat !== undefined)
      .sort((a, b) => a.time - b.time)
    if (!kfs.length) {
      return {
        lon: node.baseTransform?.lon ?? obj.transform.lon ?? 0,
        lat: node.baseTransform?.lat ?? obj.transform.lat ?? 0,
      }
    }
    let prev = kfs[0]
    let next = kfs[kfs.length - 1]
    for (let i = 0; i < kfs.length; i++) {
      if (kfs[i].time <= rel) prev = kfs[i]
      if (kfs[i].time >= rel) {
        next = kfs[i]
        break
      }
    }
    const span = Math.max(0.0001, next.time - prev.time)
    const t = prev === next ? 0 : Math.max(0, Math.min(1, (rel - prev.time) / span))
    const lonA = prev.transform?.lon ?? node.baseTransform?.lon ?? obj.transform.lon ?? 0
    const latA = prev.transform?.lat ?? node.baseTransform?.lat ?? obj.transform.lat ?? 0
    const lonB = next.transform?.lon ?? lonA
    const latB = next.transform?.lat ?? latA
    return {
      lon: lonA + (lonB - lonA) * t,
      lat: latA + (latB - latA) * t,
    }
  }

  function currentOffset(obj: SceneObject, time: number): { lon: number; lat: number } {
    const node = currentTrackForTime(obj, time)
    if (!node?.keyframes?.length) return { lon: 0, lat: 0 }
    const rel = Math.max(0, Math.min(node.duration, time - node.startTime))
    const sorted = [...node.keyframes].sort((a, b) => a.time - b.time)
    let prev = sorted[0]
    let next = sorted[sorted.length - 1]
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i].time <= rel) prev = sorted[i]
      if (sorted[i].time >= rel) {
        next = sorted[i]
        break
      }
    }
    const prevLon = prev.offset?.lon ?? 0
    const prevLat = prev.offset?.lat ?? 0
    if (prev === next) return { lon: prevLon, lat: prevLat }
    const nextLon = next.offset?.lon ?? 0
    const nextLat = next.offset?.lat ?? 0
    const span = Math.max(0.0001, next.time - prev.time)
    const t = Math.max(0, Math.min(1, (rel - prev.time) / span))
    return {
      lon: prevLon + (nextLon - prevLon) * t,
      lat: prevLat + (nextLat - prevLat) * t,
    }
  }

  function currentTrackForTime(obj: SceneObject, time: number): TrackNode | undefined {
    const tracks = [...(obj.track ?? [])].sort((a, b) => a.startTime - b.startTime)
    if (!tracks.length) return undefined
    const active = tracks.find(track => time >= track.startTime && time < track.startTime + track.duration)
    if (active) return active
    let previous: TrackNode | undefined
    for (const track of tracks) {
      if (time < track.startTime) return previous ?? track
      previous = track
    }
    return previous
  }

  function translateFollowOffsets(obj: SceneObject, dLon: number, dLat: number) {
    if (!obj.track?.length) {
      obj.track = [{
        id: `track-${Date.now()}`,
        startTime: 0,
        duration: totalDuration.value,
        keyframes: [{ time: 0, offset: { lon: dLon, lat: dLat }, easing: 'linear' }],
      }]
      return
    }
    for (const node of obj.track) {
      if (!node.keyframes?.length) {
        node.keyframes = [{ time: 0, offset: { lon: dLon, lat: dLat }, easing: 'linear' }]
        continue
      }
      for (const kf of node.keyframes) {
        kf.offset = {
          ...kf.offset,
          lon: (kf.offset?.lon ?? 0) + dLon,
          lat: (kf.offset?.lat ?? 0) + dLat,
        }
      }
    }
  }

  // 父对象移动时，follow.position=true 的子对象由渲染层按父位置自然跟随；
  // 这里只平移不跟随父位置的子孙，避免跟随子对象被重复偏移。
  function translateDetachedDescendants(children: SceneObject[], dLon: number, dLat: number) {
    for (const child of children) {
      const followPos = child.follow?.position !== false  // 默认 true
      if (followPos) {
        translateDetachedDescendants(child.children ?? [], dLon, dLat)
        continue
      }
      child.transform.lon = (child.transform.lon ?? 0) + dLon
      child.transform.lat = (child.transform.lat ?? 0) + dLat
      translateObjectGeometry(child, dLon, dLat)
      if (child.track) {
        for (const node of child.track) {
          if (node.baseTransform) {
            if (node.baseTransform.lon !== undefined) node.baseTransform.lon += dLon
            if (node.baseTransform.lat !== undefined) node.baseTransform.lat += dLat
          }
          translateTrackGeometry(node, dLon, dLat)
        }
      }
      translateDetachedDescendants(child.children ?? [], dLon, dLat)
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

  function translateTrackGeometry(node: TrackNode, dLon: number, dLat: number) {
    if (node.motion?.points?.length) {
      node.motion.points = node.motion.points.map(pt => ({ ...pt, lon: pt.lon + dLon, lat: pt.lat + dLat }))
    }
    for (const kf of node.keyframes ?? []) {
      if (kf.transform?.lon !== undefined) kf.transform.lon += dLon
      if (kf.transform?.lat !== undefined) kf.transform.lat += dLat
      if (kf.componentProps?.points?.length) {
        kf.componentProps.points = kf.componentProps.points.map(pt => ({ ...pt, lon: pt.lon + dLon, lat: pt.lat + dLat }))
      }
    }
  }

  // 判断对象是否有位置关键帧（transform.lon 或 lat）
  function hasPositionKeyframe(obj: SceneObject): boolean {
    return obj.track?.some(node =>
      node.keyframes?.some(kf =>
        kf.transform?.lon !== undefined || kf.transform?.lat !== undefined
      )
    ) ?? false
  }

  // 判断对象是否有旋转关键帧
  function hasRotationKeyframe(obj: SceneObject): boolean {
    return obj.track?.some(node =>
      node.keyframes?.some(kf => kf.transform?.rotation !== undefined)
    ) ?? false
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
    upsertObject, deleteObject, reparentObject, updateObjectTrack, updateTrackNode,
    addKeyframe, updateKeyframe, deleteKeyframe,
    findObjectById, moveObject, getObjectWorldPosition, hasPositionKeyframe, hasRotationKeyframe,
  }
})
