import { computed, type Ref } from 'vue'
import { useEditorStore } from '../stores/editor'
import { findObjectById } from '../utils/projectGraph'
import type { SceneObject } from '../types/project'

export function useDisplayObjects(showAllObjects: Ref<boolean>) {
  const store = useEditorStore()

  const hiddenObjectIds = computed(() => {
    const ids = new Set<string>()
    collectHiddenObjectIds(store.project?.objects ?? [], ids)
    return ids
  })

  const pinnedTimelineObjects = computed(() => {
    const rows: SceneObject[] = []
    collectPinnedTimelineObjects(store.project?.objects ?? [], rows)
    return rows
  })

  const pinnedObjectIds = computed(() => new Set(pinnedTimelineObjects.value.map(obj => obj.id)))

  const displayObjects = computed(() => {
    if (!store.project) return undefined
    const base = showAllObjects.value ? store.project.objects : filterObjectsAtTime(store.project.objects, store.currentTime)
    return hiddenObjectIds.value.size > 0 ? filterHidden(base, hiddenObjectIds.value) : base
  })

  const displayMapObjects = computed(() => {
    if (!store.project) return undefined
    const filtered = hiddenObjectIds.value.size > 0 ? filterHidden(store.project.objects, hiddenObjectIds.value) : store.project.objects
    return filterMapObjects(filtered)
  })

  const displayScreenObjects = computed(() => filterScreenObjects(displayObjects.value ?? []))

  function toggleHidden(id: string) {
    const obj = findObjectById(store.project?.objects ?? [], id)
    if (!obj) return
    obj.hidden = !obj.hidden
    store.markDirty()
  }

  function togglePinnedTimeline(id: string) {
    const obj = findObjectById(store.project?.objects ?? [], id)
    if (!obj) return
    store.upsertObject({
      ...obj,
      meta: {
        ...obj.meta,
        pinnedToTimeline: !obj.meta?.pinnedToTimeline,
      },
    })
  }

  function handleUpdateGroup(payload: { id: string; group: string }) {
    const obj = findObjectById(store.project?.objects ?? [], payload.id)
    if (!obj) return
    store.upsertObject({
      ...obj,
      meta: {
        ...obj.meta,
        group: payload.group || undefined,
      },
    })
  }

  return {
    hiddenObjectIds,
    pinnedTimelineObjects,
    pinnedObjectIds,
    displayObjects,
    displayMapObjects,
    displayScreenObjects,
    toggleHidden,
    togglePinnedTimeline,
    handleUpdateGroup,
  }
}

function collectHiddenObjectIds(objects: SceneObject[], ids: Set<string>) {
  for (const obj of objects) {
    if (obj.hidden) ids.add(obj.id)
    if (obj.children?.length) collectHiddenObjectIds(obj.children, ids)
  }
}

function collectPinnedTimelineObjects(objects: SceneObject[], out: SceneObject[]) {
  for (const obj of objects) {
    if (obj.meta?.pinnedToTimeline) out.push(obj)
    if (obj.children?.length) collectPinnedTimelineObjects(obj.children, out)
  }
}

function filterHidden(objects: SceneObject[], hiddenObjectIds: Set<string>): SceneObject[] {
  return objects
    .filter(obj => !hiddenObjectIds.has(obj.id))
    .map(obj => obj.children?.length
      ? { ...obj, children: filterHidden(obj.children, hiddenObjectIds) }
      : obj
    )
}

function isObjectVisibleAtTime(obj: SceneObject, currentTime: number): boolean {
  if (obj.keyframes?.length) return true
  if (!obj.track?.length) return true
  return obj.track.some(n => currentTime >= n.startTime && currentTime < n.startTime + n.duration)
}

function filterObjectsAtTime(objects: SceneObject[], currentTime: number): SceneObject[] {
  return objects.flatMap((obj) => {
    const children = obj.children?.length ? filterObjectsAtTime(obj.children, currentTime) : undefined
    if (isObjectVisibleAtTime(obj, currentTime)) {
      return [{ ...obj, children }]
    }
    if (children?.length) {
      return [{ ...obj, components: [], children }]
    }
    return []
  })
}

function filterMapObjects(objects: SceneObject[]): SceneObject[] {
  return objects
    .filter(obj => obj.space !== 'screen' && obj.space !== 'camera')
    .map(obj => obj.children?.length
      ? { ...obj, children: filterMapObjects(obj.children) }
      : obj
    )
}

function filterScreenObjects(objects: SceneObject[]): SceneObject[] {
  return objects
    .filter(obj => obj.space === 'screen')
    .map(obj => obj.children?.length
      ? { ...obj, children: filterScreenObjects(obj.children) }
      : obj
    )
}
