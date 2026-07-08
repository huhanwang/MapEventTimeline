import type { Prefab, PrefabSnapshot, SceneObject, Component } from '../types/project'

const BASE = ''

export type { Prefab, PrefabSnapshot }

// ── API ───────────────────────────────────────────────────

export async function fetchPrefabs(group?: string): Promise<Prefab[]> {
  const url = group ? `${BASE}/api/prefabs?group=${encodeURIComponent(group)}` : `${BASE}/api/prefabs`
  const res = await fetch(url)
  if (!res.ok) throw new Error('Failed to fetch prefabs')
  return res.json()
}

export async function fetchPrefab(id: string): Promise<Prefab> {
  const res = await fetch(`${BASE}/api/prefabs/${id}`)
  if (!res.ok) throw new Error('Failed to fetch prefab')
  return res.json()
}

export async function createPrefab(data: Omit<Prefab, 'id' | 'createdAt' | 'updatedAt'>): Promise<Prefab> {
  const res = await fetch(`${BASE}/api/prefabs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!res.ok) throw new Error('Failed to create prefab')
  return res.json()
}

export async function updatePrefab(
  id: string,
  patch: Partial<Pick<Prefab, 'name' | 'group' | 'description' | 'thumbnail' | 'prefabType' | 'requiredAssets' | 'snapshot'>>
): Promise<Prefab> {
  const res = await fetch(`${BASE}/api/prefabs/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
  if (!res.ok) throw new Error('Failed to update prefab')
  return res.json()
}

export async function deletePrefab(id: string): Promise<void> {
  const res = await fetch(`${BASE}/api/prefabs/${id}`, { method: 'DELETE' })
  if (!res.ok) throw new Error('Failed to delete prefab')
}

// ── 快照工具 ──────────────────────────────────────────────

function snapshotNode(obj: SceneObject, type: 'static' | 'dynamic', rootLon: number, rootLat: number): PrefabSnapshot {
  const transform = type === 'dynamic'
    ? {
        ...obj.transform,
        lon: (obj.transform.lon ?? 0) - rootLon,
        lat: (obj.transform.lat ?? 0) - rootLat,
      }
    : { ...obj.transform }

  return {
    name: obj.name,
    transform,
    space: obj.space,
    screenLayout: obj.screenLayout ? { ...obj.screenLayout } : undefined,
    screenLayouts: obj.screenLayouts ? JSON.parse(JSON.stringify(obj.screenLayouts)) : undefined,
    style: obj.style ? { ...obj.style } : undefined,
    components: obj.components ? JSON.parse(JSON.stringify(obj.components)) : undefined,
    children: obj.children?.map(c => snapshotNode(c, type, rootLon, rootLat)),
    keyframes: obj.keyframes ? JSON.parse(JSON.stringify(obj.keyframes)) : undefined,
    track: obj.track ? JSON.parse(JSON.stringify(obj.track)) : undefined,
    follow: obj.follow ? { ...obj.follow } : undefined,
    alignToPath: obj.alignToPath,
    meta: cleanPrefabMeta(obj.meta),
  }
}

export function snapshotObject(obj: SceneObject, type: 'static' | 'dynamic'): PrefabSnapshot {
  const rootLon = obj.transform.lon ?? 0
  const rootLat = obj.transform.lat ?? 0
  return snapshotNode(obj, type, rootLon, rootLat)
}

export function collectAssetIds(obj: SceneObject): string[] {
  const ids = new Set<string>()
  function walk(o: SceneObject) {
    for (const c of o.components ?? []) {
      if ((c as any).assetId) ids.add((c as any).assetId)
    }
    for (const child of o.children ?? []) walk(child)
  }
  walk(obj)
  return Array.from(ids)
}

// ── 实例化 ────────────────────────────────────────────────

function instantiateNode(snap: PrefabSnapshot, type: 'static' | 'dynamic', placedLon: number, placedLat: number): SceneObject {
  const lon = type === 'dynamic'
    ? placedLon + (snap.transform.lon ?? 0)
    : (snap.transform.lon ?? 0)
  const lat = type === 'dynamic'
    ? placedLat + (snap.transform.lat ?? 0)
    : (snap.transform.lat ?? 0)

  const transform = { ...snap.transform, lon, lat }
  const id = `obj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

  return {
    id,
    name: snap.name,
    space: snap.space,
    screenLayout: snap.screenLayout ? { ...snap.screenLayout } : undefined,
    screenLayouts: snap.screenLayouts ? JSON.parse(JSON.stringify(snap.screenLayouts)) : undefined,
    transform,
    style: snap.style ? { ...snap.style } : undefined,
    components: snap.components ? JSON.parse(JSON.stringify(snap.components)) : [],
    children: snap.children?.map(c => instantiateNode(c, type, placedLon, placedLat)),
    follow: snap.follow ? { ...snap.follow } : undefined,
    alignToPath: snap.alignToPath,
    ...(snap.keyframes
      ? { keyframes: JSON.parse(JSON.stringify(snap.keyframes)) }
      : { track: snap.track ? JSON.parse(JSON.stringify(snap.track)) : [] }),
    meta: { ...snap.meta, _origin: 'human' as const },
  }
}

export function instantiatePrefab(prefab: Prefab, placedLon = 0, placedLat = 0): SceneObject {
  const obj = instantiateNode(prefab.snapshot, prefab.prefabType, placedLon, placedLat)
  stampPrefabSource(obj, prefab)
  return obj
}

function cleanPrefabMeta(meta: SceneObject['meta']): SceneObject['meta'] {
  const { prefabId, prefabName, prefabVersion, ...rest } = meta ?? {}
  return { ...rest }
}

function stampPrefabSource(obj: SceneObject, prefab: Prefab) {
  obj.meta = {
    ...obj.meta,
    prefabId: prefab.id,
    prefabName: prefab.name,
    prefabVersion: prefab.updatedAt,
    _origin: 'human',
  }
  for (const child of obj.children ?? []) stampPrefabSource(child, prefab)
}
