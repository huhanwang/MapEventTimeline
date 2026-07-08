const BASE = ''

export type AssetType = 'model' | 'icon' | 'image' | 'audio' | 'video'

export interface Asset {
  id: string
  name: string
  type: AssetType
  filename: string
  thumbnail?: string
  url: string
  size: number
  group?: string        // 一级分组（映射到后端 tags.primary）
  scale?: number
  rotation?: number
  offsetX?: number
  offsetY?: number
  offsetZ?: number
  rotationX?: number
  rotationY?: number
  rotationZ?: number
  uploadedAt: string
}

function toAsset(raw: any): Asset {
  return {
    id:          raw.id,
    name:        raw.name,
    type:        raw.type,
    filename:    raw.filename,
    thumbnail:   raw.thumbnail ? `${BASE}${raw.thumbnail}` : undefined,
    url:         `${BASE}${raw.url}`,
    size:        raw.size,
    group:       raw.tags?.primary || undefined,
    scale:       raw.scale,
    rotation:    raw.rotation,
    offsetX:     raw.offsetX,
    offsetY:     raw.offsetY,
    offsetZ:     raw.offsetZ,
    rotationX:   raw.rotationX,
    rotationY:   raw.rotationY,
    rotationZ:   raw.rotationZ,
    uploadedAt:  raw.uploadedAt,
  }
}

export async function fetchAssets(type?: AssetType): Promise<Asset[]> {
  const url = type ? `${BASE}/api/assets?type=${type}` : `${BASE}/api/assets`
  const res = await fetch(url)
  if (!res.ok) throw new Error('Failed to fetch assets')
  const list = await res.json()
  return list.filter((a: any) => ['model', 'icon', 'image', 'audio', 'video'].includes(a.type)).map(toAsset)
}

export async function uploadAsset(
  file: File,
  type: AssetType,
  opts: {
    name?: string
    group?: string
    thumbnail?: Blob
    scale?: number
    rotation?: number
    offsetX?: number
    offsetY?: number
    offsetZ?: number
    rotationX?: number
    rotationY?: number
    rotationZ?: number
  } = {}
): Promise<Asset> {
  const form = new FormData()
  form.append('file', file)
  if (opts.thumbnail) form.append('thumbnail', opts.thumbnail, 'thumb.png')
  form.append('meta', JSON.stringify({
    name:  opts.name || file.name.replace(/\.[^.]+$/, ''),
    type,
    tags:  { primary: opts.group ?? '' },
    scale: opts.scale ?? 1,
    rotation: opts.rotation ?? 0,
    offsetX: opts.offsetX ?? 0,
    offsetY: opts.offsetY ?? 0,
    offsetZ: opts.offsetZ ?? 0,
    rotationX: opts.rotationX ?? 0,
    rotationY: opts.rotationY ?? 0,
    rotationZ: opts.rotationZ ?? 0,
  }))
  const res = await fetch(`${BASE}/api/assets/upload`, { method: 'POST', body: form })
  if (!res.ok) throw new Error('Upload failed')
  return toAsset(await res.json())
}

export async function updateAsset(id: string, patch: {
  name?: string
  group?: string
  description?: string
  scale?: number
  rotationX?: number
  rotationY?: number
  rotationZ?: number
  offsetX?: number
  offsetY?: number
  offsetZ?: number
}): Promise<Asset> {
  const body: any = {}
  if (patch.name        !== undefined) body.name        = patch.name
  if (patch.group       !== undefined) body.tags        = { primary: patch.group }
  if (patch.description !== undefined) body.description = patch.description
  if (patch.scale       !== undefined) body.scale       = patch.scale
  if (patch.rotationX   !== undefined) body.rotationX   = patch.rotationX
  if (patch.rotationY   !== undefined) body.rotationY   = patch.rotationY
  if (patch.rotationZ   !== undefined) body.rotationZ   = patch.rotationZ
  if (patch.offsetX     !== undefined) body.offsetX     = patch.offsetX
  if (patch.offsetY     !== undefined) body.offsetY     = patch.offsetY
  if (patch.offsetZ     !== undefined) body.offsetZ     = patch.offsetZ
  const res = await fetch(`${BASE}/api/assets/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error('Update failed')
  return toAsset(await res.json())
}

export async function deleteAsset(id: string): Promise<void> {
  const res = await fetch(`${BASE}/api/assets/${id}`, { method: 'DELETE' })
  if (!res.ok) throw new Error('Delete failed')
}

export async function fetchGroups(type: AssetType): Promise<string[]> {
  const assets = await fetchAssets(type)
  const set = new Set<string>()
  for (const a of assets) if (a.group) set.add(a.group)
  return Array.from(set).sort()
}
