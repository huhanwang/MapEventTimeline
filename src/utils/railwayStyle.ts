import type { Component, LineComponent, SceneObject } from '../types/project'

export const RAILWAY_STYLE_DEFAULTS = {
  width: 4,
  color: '#111111',
  secondaryColor: '#f5f5f5',
  outlineColor: '#111111',
  outlineWidth: 1.25,
  dashLength: 18,
  railPattern: 'alternating',
  patternLength: 18,
  railGauge: 18,
  railAlternatingWidth: 4.8,
  railAlternatingLength: 18,
  sleeperColor: '#111111',
  sleeperWidth: 2.2,
  sleeperLength: 18,
} satisfies Partial<LineComponent>

function normalizeRailPattern(pattern: LineComponent['railPattern']): 'alternating' | 'double' {
  return pattern === 'double' ? 'double' : 'alternating'
}

export function normalizeRailwayComponent(comp: Component): Component {
  if (comp.type !== 'railway') return comp
  const railPattern = normalizeRailPattern(comp.railPattern)
  const railGauge = comp.railGauge ?? comp.sleeperLength ?? RAILWAY_STYLE_DEFAULTS.railGauge
  const patternLength = comp.patternLength ?? comp.dashLength ?? RAILWAY_STYLE_DEFAULTS.patternLength
  return {
    ...RAILWAY_STYLE_DEFAULTS,
    ...comp,
    width: comp.width ?? RAILWAY_STYLE_DEFAULTS.width,
    outlineWidth: comp.outlineWidth ?? RAILWAY_STYLE_DEFAULTS.outlineWidth,
    dashLength: comp.dashLength ?? RAILWAY_STYLE_DEFAULTS.dashLength,
    railPattern,
    patternLength,
    railGauge,
    railAlternatingWidth: comp.railAlternatingWidth ?? RAILWAY_STYLE_DEFAULTS.railAlternatingWidth,
    railAlternatingLength: comp.railAlternatingLength ?? RAILWAY_STYLE_DEFAULTS.railAlternatingLength,
    sleeperWidth: comp.sleeperWidth ?? RAILWAY_STYLE_DEFAULTS.sleeperWidth,
    sleeperLength: comp.sleeperLength ?? RAILWAY_STYLE_DEFAULTS.sleeperLength,
  }
}

export function normalizeRailwayStylesInObjects(objects: SceneObject[]): SceneObject[] {
  return objects.map(obj => ({
    ...obj,
    components: obj.components?.map(normalizeRailwayComponent),
    children: obj.children ? normalizeRailwayStylesInObjects(obj.children) : undefined,
  }))
}
