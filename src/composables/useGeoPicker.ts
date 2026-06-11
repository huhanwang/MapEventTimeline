// Geo Picker integration for event_timeline（复件）
// Opens geo explorer picker window, listens for postMessage results

import { ref } from 'vue'

const GEO_BASE_URL = import.meta.env.VITE_GEO_BASE_URL ?? 'http://localhost:5173'
const GEO_ORIGIN = new URL(GEO_BASE_URL).origin

export interface GeoFeatureCollection {
  type: 'FeatureCollection'
  features: any[]
}

export interface ImportedGeoItem {
  nodeId: string
  name: string
  category: string
  kind: string
  subtype: string
  bbox?: [number, number, number, number]
  featureCount: number
  previewGeojson: GeoFeatureCollection
  fullRef: string
  featureCode?: string | number
}

// Module-level shared state — survives component unmounts
const importedItems = ref<ImportedGeoItem[]>([])
let pendingRequestId: string | null = null

function openPicker() {
  const requestId = crypto.randomUUID()
  const url = new URL('/geo-picker', GEO_BASE_URL)
  url.searchParams.set('mode', 'picker')
  url.searchParams.set('source', 'event_timeline')
  url.searchParams.set('request_id', requestId)
  url.searchParams.set('target_origin', window.location.origin)
  window.open(url.toString(), 'geo-picker', 'width=1400,height=860,noopener=0')
  pendingRequestId = requestId
}

function removeItem(nodeId: string) {
  importedItems.value = importedItems.value.filter(i => i.nodeId !== nodeId)
}

function clearAll() {
  importedItems.value = []
}

function decodePreviewGeojson(raw: any): GeoFeatureCollection {
  if (raw && raw.type === 'FeatureCollection' && Array.isArray(raw.features)) return raw
  if (raw instanceof ArrayBuffer) {
    try {
      return JSON.parse(new TextDecoder().decode(raw))
    } catch {
      return { type: 'FeatureCollection', features: [] }
    }
  }
  if (ArrayBuffer.isView(raw)) {
    try {
      return JSON.parse(new TextDecoder().decode(raw))
    } catch {
      return { type: 'FeatureCollection', features: [] }
    }
  }
  return { type: 'FeatureCollection', features: [] }
}

function handleMessage(event: MessageEvent) {
  if (event.origin !== GEO_ORIGIN) return
  const { type, requestId, payload } = event.data ?? {}

  if (type === 'geo-picker:ready') {
    console.debug('[geo-picker] ready', requestId)
    return
  }
  if (type === 'geo-picker:cancel') {
    if (requestId === pendingRequestId) pendingRequestId = null
    return
  }
  if (type === 'geo-picker:confirm-batch') {
    if (requestId !== pendingRequestId) return

    const items: ImportedGeoItem[] = (payload?.items ?? []).map((raw: any) => {
      return {
        nodeId: raw.nodeId,
        name: raw.name,
        category: raw.category,
        kind: raw.kind,
        subtype: raw.subtype,
        bbox: raw.bbox,
        featureCount: raw.featureCount,
        previewGeojson: decodePreviewGeojson(raw.previewGeojson),
        fullRef: raw.fullRef,
        featureCode: raw.featureCode,
      }
    })

    for (const item of items) {
      if (!importedItems.value.some(i => i.nodeId === item.nodeId)) {
        importedItems.value.push(item)
      }
    }
  }
}

window.addEventListener('message', handleMessage)

export function useGeoPicker() {
  return { importedItems, openPicker, removeItem, clearAll, GEO_BASE_URL }
}
