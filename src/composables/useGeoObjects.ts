import { watch } from 'vue'
import { useEditorStore } from '../stores/editor'
import { useGeoPicker, type GeoFeatureCollection, type ImportedGeoItem } from './useGeoPicker'
import { simplifyGeoPoints, type LonLat } from '../utils/geoSimplify'
import { normalizeRailwayComponent, RAILWAY_STYLE_DEFAULTS } from '../utils/railwayStyle'
import type { Component, SceneObject } from '../types/project'

type GeoFeature = GeoFeatureCollection['features'][number]

export function useGeoObjects(getCurrentActInfo: () => { actSeq: number; startTime: number; duration: number }) {
  const store = useEditorStore()
  const { importedItems: geoImportedItems, GEO_BASE_URL } = useGeoPicker()
  const geoPendingNodeIds = new Set<string>()

  watch(
    geoImportedItems,
    (items) => {
      if (!store.project) return
      for (const item of items) {
        if (geoPendingNodeIds.has(item.nodeId)) continue
        const obj = geoItemToSceneObject(item)
        if (!obj) continue
        store.upsertObject(obj)
        store.select('object', obj.id)
        geoPendingNodeIds.add(item.nodeId)
      }
    },
    { deep: true }
  )

  function geoItemToSceneObject(item: ImportedGeoItem): SceneObject | null {
    const features = filterGeoFeaturesByCode(item.previewGeojson.features ?? [], item.featureCode)
    const { startTime, duration } = getCurrentActInfo()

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
      const components: Component[] = polygons.map((pts: LonLat[]) => {
        const sourcePoints = pts
        const points = simplifyGeoPoints(sourcePoints, density)
        return {
          type: 'polygon' as const,
          points,
          geoSourcePoints: sourcePoints,
          geoDensity: density,
          geoPreset: isWater ? 'river' : 'boundary',
          fillColor: color,
          fillOpacity: isWater ? 0.22 : 0.15,
          strokeColor: color,
          strokeWidth: 1.5,
        }
      })
      return {
        id: `geo-${item.nodeId}-${now}`,
        name: item.name,
        transform,
        style: { color, opacity: 1 },
        components,
        keyframes: [
          { id: `kf-appear-${now}`, time: startTime, visible: true, position: { lon: transform.lon ?? 0, lat: transform.lat ?? 0, height: transform.height } },
          { id: `kf-disappear-${now}`, time: startTime + duration, visible: false },
        ],
        meta: {
          _origin: 'human',
          semanticType: item.kind,
          purpose: 'geo',
          geo: {
            sourceName: item.name,
            category: item.category,
            kind: item.kind,
            subtype: item.subtype,
            nodeId: item.nodeId,
            fullRef: item.fullRef,
            featureCode: item.featureCode,
            originalPointCount: polygons.reduce((sum, pts) => sum + pts.length, 0),
            density,
            preset: isWater ? 'river' : 'boundary',
            lockedType: item.kind,
          },
        },
      }
    }

    const lines = features.flatMap((f: GeoFeature) => extractLines(f.geometry))
    if (!lines.length) return null
    const validLines = lines.filter((l: LonLat[]) => l.length >= 2)
    if (!validLines.length) return null

    const transform = item.bbox
      ? { lon: (item.bbox[0] + item.bbox[2]) / 2, lat: (item.bbox[1] + item.bbox[3]) / 2, height: 0 }
      : { lon: validLines[0][0].lon, lat: validLines[0][0].lat, height: 0 }
    const isRiver = isRiverGeoItem(item)
    const color = isRiver ? '#58b8ff' : isRail ? '#888888' : '#d7a11d'
    const compType: 'line' | 'railway' = isRail ? 'railway' : 'line'

    const components: Component[] = validLines.map((points: LonLat[]) => {
      const sourcePoints = points
      const simplified = simplifyGeoPoints(sourcePoints, density)
      const comp = {
        type: compType,
        points: simplified,
        geoSourcePoints: sourcePoints,
        geoDensity: density,
        geoPreset: isRail ? 'railway' : isRiver ? 'river' : 'road',
        width: isRail ? 4 : isRiver ? 2.5 : 3,
        color: isRail ? '#111111' : color,
        secondaryColor: isRail ? '#f5f5f5' : undefined,
        outlineColor: isRail ? '#111111' : undefined,
        outlineWidth: isRail ? 1.25 : undefined,
        dashLength: isRail ? 18 : undefined,
        railPattern: isRail ? 'alternating' : undefined,
        patternLength: isRail ? 18 : undefined,
        railGauge: isRail ? 18 : undefined,
        railAlternatingWidth: isRail ? 4.8 : undefined,
        railAlternatingLength: isRail ? 18 : undefined,
        sleeperColor: isRail ? '#111111' : undefined,
        sleeperWidth: isRail ? 2.2 : undefined,
        sleeperLength: isRail ? 18 : undefined,
      } as Component
      return isRail ? normalizeRailwayComponent({ ...comp, ...RAILWAY_STYLE_DEFAULTS } as Component) : comp
    })

    return {
      id: `geo-${item.nodeId}-${now}`,
      name: item.name,
      transform,
      style: { color, opacity: 1 },
      components,
      keyframes: [
        { id: `kf-appear-${now}`, time: startTime, visible: true, position: { lon: transform.lon ?? 0, lat: transform.lat ?? 0, height: transform.height } },
        { id: `kf-disappear-${now}`, time: startTime + duration, visible: false },
      ],
      meta: {
        _origin: 'human',
        semanticType: item.kind,
        purpose: 'geo',
        geo: {
          sourceName: item.name,
          category: item.category,
          kind: item.kind,
          subtype: item.subtype,
          nodeId: item.nodeId,
          fullRef: item.fullRef,
          featureCode: item.featureCode,
          originalPointCount: validLines.reduce((sum, pts) => sum + pts.length, 0),
          density,
          preset: isRail ? 'railway' : isRiver ? 'river' : 'road',
          lockedType: item.kind,
        },
      },
    }
  }

  async function hydrateSavedGeoObjects() {
    if (!store.project) return
    const geoObjects: SceneObject[] = []
    function collect(objects: SceneObject[]) {
      for (const obj of objects) {
        if (obj.meta.geo?.fullRef && !obj.components?.some((comp: any) => Array.isArray(comp.points) && comp.points.length > 0)) {
          geoObjects.push(obj)
        }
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
        const hydrated = geoItemToSceneObject({
          nodeId: geo.nodeId ?? obj.id,
          name: geo.sourceName ?? obj.name,
          category: geo.category ?? 'transport',
          kind: lockedKind,
          subtype: geo.subtype ?? geo.preset ?? lockedKind,
          featureCount: geo.originalPointCount ?? 0,
          previewGeojson,
          fullRef: geo.fullRef,
          featureCode: geo.featureCode,
        })
        if (!hydrated) continue
        const density = geo.density
        const components = hydrated.components?.map((comp: any) => {
          const existing = obj.components?.find((current: any) => current.type === comp.type || current.geoPreset === comp.geoPreset) as any
          const sourcePoints = comp.geoSourcePoints ?? comp.points ?? []
          const preset = geo.preset ?? comp.geoPreset
          const nextType = preset === 'railway' && comp.type !== 'polygon' ? 'railway' : comp.type
          const railwayFallback = preset === 'railway' ? RAILWAY_STYLE_DEFAULTS : {}
          return normalizeRailwayComponent({
            ...railwayFallback,
            ...comp,
            ...existing,
            type: nextType,
            points: simplifyGeoPoints(sourcePoints, density ?? comp.geoDensity ?? 0.5),
            geoDensity: density ?? comp.geoDensity,
            geoPreset: preset,
            geoSourcePoints: sourcePoints,
          } as Component)
        })
        store.upsertObject({
          ...obj,
          transform: obj.transform,
          style: obj.style ?? hydrated.style,
          components,
          meta: {
            ...obj.meta,
            geo: {
              ...hydrated.meta.geo,
              ...geo,
            },
          },
        })
      } catch (error) {
        console.warn('[geo] failed to hydrate geo object', obj.id, error)
      }
    }
    store.isDirty = false
  }

  return { hydrateSavedGeoObjects }
}

function extractPolygons(geometry: any): LonLat[][] {
  if (!geometry) return []
  if (geometry.type === 'Polygon') {
    return [(geometry.coordinates[0] as number[][]).map(([lon, lat]) => ({ lon, lat }))]
  }
  if (geometry.type === 'MultiPolygon') {
    return (geometry.coordinates as number[][][][]).map(poly =>
      (poly[0] ?? []).map(([lon, lat]) => ({ lon, lat }))
    ).filter(r => r.length > 0)
  }
  return []
}

function extractLines(geometry: any): LonLat[][] {
  if (!geometry) return []
  if (geometry.type === 'LineString') {
    return [(geometry.coordinates as number[][]).map(([lon, lat]) => ({ lon, lat }))]
  }
  if (geometry.type === 'MultiLineString') {
    return (geometry.coordinates as number[][][]).map(line =>
      line.map(([lon, lat]) => ({ lon, lat }))
    ).filter(l => l.length >= 2)
  }
  return []
}

function isRailGeoItem(item: Pick<ImportedGeoItem, 'kind' | 'subtype' | 'category' | 'name'>): boolean {
  const haystack = `${item.kind} ${item.subtype} ${item.category} ${item.name}`.toLowerCase()
  return /rail|railway|hsr|conventional|铁路|高铁|普铁|铁路线/.test(haystack)
}

function isRiverGeoItem(item: Pick<ImportedGeoItem, 'kind' | 'subtype' | 'category' | 'name'>): boolean {
  const haystack = `${item.kind} ${item.subtype} ${item.category} ${item.name}`.toLowerCase()
  return /river|water|hydro|lake|河|江|水系|湖/.test(haystack)
}

function geoFeatureCode(feature: GeoFeature): string | undefined {
  const props = feature.properties ?? {}
  const code = props.code ?? props.adcode ?? props.ADM0_A3 ?? props.ISO_A3 ?? props.iso_a3
  return code === undefined || code === null ? undefined : String(code).toUpperCase()
}

function filterGeoFeaturesByCode(features: GeoFeature[], featureCode?: string | number): GeoFeature[] {
  if (featureCode === undefined || featureCode === null) return features
  const code = String(featureCode).toUpperCase()
  const filtered = features.filter((feature) => geoFeatureCode(feature) === code)
  return filtered.length > 0 ? filtered : features
}
