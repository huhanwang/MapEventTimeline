import type { CameraNode, CameraState, SceneObject, TrackNode } from '../types/project'

export const MAIN_CAMERA_ID = 'camera-main'

export function isCameraObject(obj?: SceneObject | null): boolean {
  return obj?.space === 'camera' || !!obj?.components?.some(c => c.type === 'camera')
}

export function ensureCameraObject(objects: SceneObject[]): SceneObject {
  const existing = findCameraObject(objects)
  if (existing) {
    ensureMainCameraTrack(existing)
    pinCameraObjectToTop(objects, existing.id)
    return existing
  }
  const obj = createDefaultCameraObject()
  objects.push(obj)
  pinCameraObjectToTop(objects, obj.id)
  return obj
}

export function ensureMainCameraTrack(obj: SceneObject): SceneObject {
  if (!isCameraObject(obj)) return obj
  const track = obj.track ?? []
  if (!track.length) {
    const duration = 60
    const baseState = normalizeCameraState()
    obj.track = [{
      id: 'camera-track-main',
      startTime: 0,
      duration: Math.max(1, duration),
      baseTransform: {
        lon: baseState.position.lon,
        lat: baseState.position.lat,
        height: baseState.position.height,
        rotation: baseState.orientation.heading,
      },
      keyframes: [
        { time: 0, cameraState: baseState, easing: 'linear' },
        { time: Math.max(1, duration), cameraState: baseState, easing: 'linear' },
      ],
      meta: { _origin: 'human' },
    }]
  }
  return obj
}

export function syncMainCameraTrackDuration(obj: SceneObject | undefined | null, duration: number): void {
  if (!isCameraObject(obj)) return
  const cameraObj = obj as SceneObject
  ensureMainCameraTrack(cameraObj)
  const track = cameraObj.track?.[0]
  if (!track) return
  const nextDuration = Math.max(1, duration)
  track.startTime = 0
  track.duration = nextDuration
  if (!track.keyframes?.length) {
    const state = normalizeCameraState()
    track.keyframes = [{ time: 0, cameraState: state, easing: 'linear' }]
  }
}

export function findCameraObject(objects: SceneObject[]): SceneObject | undefined {
  for (const obj of objects) {
    if (isCameraObject(obj)) return obj
    const child = obj.children ? findCameraObject(obj.children) : undefined
    if (child) return child
  }
}

export function pinCameraObjectToTop(objects: SceneObject[], cameraId = MAIN_CAMERA_ID): void {
  const found = removeObjectById(objects, cameraId)
  if (found) {
    objects.unshift(found)
    return
  }
  const camera = findCameraObject(objects)
  if (!camera) return
  const detached = removeObjectById(objects, camera.id)
  if (detached) objects.unshift(detached)
}

function removeObjectById(objects: SceneObject[], id: string): SceneObject | null {
  const idx = objects.findIndex(obj => obj.id === id)
  if (idx >= 0) {
    const [obj] = objects.splice(idx, 1)
    return obj
  }
  for (const obj of objects) {
    if (!obj.children) continue
    const found = removeObjectById(obj.children, id)
    if (found) return found
  }
  return null
}

export function createDefaultCameraObject(): SceneObject {
  const state = normalizeCameraState()
  return {
    id: MAIN_CAMERA_ID,
    name: '主相机',
    space: 'camera',
    transform: { ...state.position },
    components: [{ type: 'camera', label: '主相机' }],
    track: [{
      id: 'camera-track-main',
      startTime: 0,
      duration: 60,
      baseTransform: {
        lon: state.position.lon,
        lat: state.position.lat,
        height: state.position.height,
        rotation: state.orientation.heading,
      },
      keyframes: [
        { time: 0, cameraState: state, easing: 'linear' },
        { time: 60, cameraState: state, easing: 'linear' },
      ],
      meta: { _origin: 'human' },
    }],
    meta: { semanticType: 'camera', _origin: 'human' },
  }
}

export function cameraStateToNode(id: string, startTime: number, duration: number, state: CameraState, origin: 'ai' | 'human' = 'human'): CameraNode {
  return {
    id,
    startTime,
    duration,
    position: { ...state.position },
    orientation: { ...state.orientation },
    transition: state.transition ? { ...state.transition } : undefined,
    _origin: origin,
  }
}

export function cameraNodesFromObject(obj?: SceneObject | null): CameraNode[] {
  if (!isCameraObject(obj)) return []
  return (obj?.track ?? [])
    .flatMap(trackToCameraNodes)
    .sort((a, b) => a.startTime - b.startTime)
}

export function trackToCameraNodes(track: TrackNode): CameraNode[] {
  const kfs = [...(track.keyframes ?? [])]
    .filter(kf => !!kf.cameraState)
    .sort((a, b) => a.time - b.time)
  if (!kfs.length) return []
  const nodes: CameraNode[] = []
  for (let i = 0; i < kfs.length; i++) {
    const cur = kfs[i]
    const startTime = track.startTime + cur.time
    const endTime = i < kfs.length - 1 ? track.startTime + kfs[i + 1].time : track.startTime + track.duration
    const duration = Math.max(0.0001, endTime - startTime)
    const state = normalizeCameraState(cur.cameraState)
    const node = cameraStateToNode(`${track.id}:kf-${i}`, startTime, duration, state, track.meta?._origin ?? 'human')
    if (state.transition) {
      node.transition = { ...state.transition }
      node._transitionTiming = 'incoming'
    }
    nodes.push(node)
  }
  return nodes
}

export function cameraStateAtTrackTime(track: TrackNode, relTime: number): CameraState | null {
  const kfs = [...(track.keyframes ?? [])]
    .filter(kf => !!kf.cameraState)
    .sort((a, b) => a.time - b.time)
  if (!kfs.length) return null
  let current = kfs[0]
  for (const kf of kfs) {
    if (kf.time <= relTime) current = kf
    else break
  }
  const state = normalizeCameraState(current.cameraState)
  return state
}

export function normalizeCameraState(state?: Partial<CameraState>): CameraState {
  return {
    position: {
      lon: state?.position?.lon ?? 121.47,
      lat: state?.position?.lat ?? 31.23,
      height: state?.position?.height ?? 1200000,
    },
    orientation: {
      heading: state?.orientation?.heading ?? 0,
      pitch: state?.orientation?.pitch ?? -60,
      roll: state?.orientation?.roll ?? 0,
    },
    fov: state?.fov,
    targetObjectId: state?.targetObjectId,
    transition: state?.transition ? { ...state.transition } : undefined,
  }
}
