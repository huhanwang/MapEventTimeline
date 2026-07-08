// 渲染层 — 将 SceneObject 渲染到 Cesium Viewer
// 支持：circle, polygon, line, railway, blockade, label, rings, icon, model, geo

import * as Cesium from 'cesium'
import type {
  SceneObject, Component, Style, Transform,
  TrackNode, Keyframe, ComponentProps, ProjectMeta, EasingType, MotionPath, PathInterpolation, ObjectKF, PathConfig
} from '../types/project'
import { getObjectStateAtTime } from '../utils/objectState'

// ─── 缓动函数 ─────────────────────────────────────────────

function applyEasing(t: number, easing: EasingType = 'linear'): number {
  switch (easing) {
    case 'ease-in':      return t * t
    case 'ease-out':     return t * (2 - t)
    case 'ease-in-out':  return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t
    case 'step':         return t < 1 ? 0 : 1
    default:             return t
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function circlePositions(lon: number, lat: number, radiusMeters: number, segments = 64): Cesium.Cartesian3[] {
  const positions: Cesium.Cartesian3[] = []
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    const dx = Math.cos(angle) * radiusMeters
    const dy = Math.sin(angle) * radiusMeters
    const dLon = dx / (111320 * Math.cos((lat * Math.PI) / 180))
    const dLat = dy / 110540
    positions.push(Cesium.Cartesian3.fromDegrees(lon + dLon, lat + dLat, 0))
  }
  return positions
}

function registerEffectMaterials() {
  const cache = (Cesium.Material as any)._materialCache
  if (!cache.getMaterial('EventTimelinePulse')) {
    cache.addMaterial('EventTimelinePulse', {
      fabric: {
        type: 'EventTimelinePulse',
        uniforms: {
          color: Cesium.Color.CYAN,
          time: 0,
          intensity: 1,
          ringCount: 3,
        },
        source: `
          czm_material czm_getMaterial(czm_materialInput materialInput)
          {
            czm_material material = czm_getDefaultMaterial(materialInput);
            vec2 st = materialInput.st - vec2(0.5);
            float dist = length(st) * 2.0;
            float mask = 1.0 - smoothstep(0.98, 1.0, dist);
            float glow = smoothstep(1.0, 0.0, dist) * 0.18;
            float rings = 0.0;
            for (int i = 0; i < 6; i++) {
              if (float(i) >= ringCount) break;
              float phase = fract(time + float(i) / max(ringCount, 1.0));
              float radius = mix(0.14, 0.98, phase);
              float width = mix(0.035, 0.015, phase);
              rings += smoothstep(width, 0.0, abs(dist - radius)) * (1.0 - phase);
            }
            float alpha = clamp((rings * 0.85 + glow) * intensity * mask, 0.0, 0.85);
            material.diffuse = color.rgb;
            material.alpha = alpha * color.a;
            return material;
          }
        `,
      },
      translucent: () => true,
    })
  }
  if (!cache.getMaterial('EventTimelineRadar')) {
    cache.addMaterial('EventTimelineRadar', {
      fabric: {
        type: 'EventTimelineRadar',
        uniforms: {
          color: Cesium.Color.CYAN,
          time: 0,
          intensity: 1,
          ringCount: 4,
          sweepAngle: 70,
        },
        source: `
          const float PI = 3.141592653589793;
          const float TWO_PI = 6.283185307179586;
          czm_material czm_getMaterial(czm_materialInput materialInput)
          {
            czm_material material = czm_getDefaultMaterial(materialInput);
            vec2 st = materialInput.st - vec2(0.5);
            float dist = length(st) * 2.0;
            float mask = 1.0 - smoothstep(0.985, 1.0, dist);
            float angle = atan(st.y, st.x);
            if (angle < 0.0) angle += TWO_PI;
            float sweep = fract(time) * TWO_PI;
            float delta = mod(sweep - angle + TWO_PI, TWO_PI);
            float aperture = radians(clamp(sweepAngle, 8.0, 170.0));
            float wedge = 1.0 - smoothstep(0.0, aperture, delta);
            float beam = 1.0 - smoothstep(0.0, radians(4.0), delta);
            float rings = 0.0;
            for (int i = 1; i <= 6; i++) {
              if (float(i) > ringCount) break;
              float r = float(i) / max(ringCount, 1.0);
              rings += smoothstep(0.012, 0.0, abs(dist - r)) * 0.42;
            }
            float centerGlow = smoothstep(1.0, 0.0, dist) * 0.12;
            float alpha = (wedge * (1.0 - dist * 0.35) * 0.58 + beam * 0.62 + rings + centerGlow) * mask * intensity;
            material.diffuse = color.rgb;
            material.alpha = clamp(alpha, 0.0, 0.9) * color.a;
            return material;
          }
        `,
      },
      translucent: () => true,
    })
  }
  if (!cache.getMaterial('EventTimelineGrid')) {
    cache.addMaterial('EventTimelineGrid', {
      fabric: {
        type: 'EventTimelineGrid',
        uniforms: {
          color: Cesium.Color.CYAN,
          time: 0,
          intensity: 1,
          ringCount: 4,
        },
        source: `
          czm_material czm_getMaterial(czm_materialInput materialInput)
          {
            czm_material material = czm_getDefaultMaterial(materialInput);
            vec2 st = materialInput.st;
            vec2 centered = st - vec2(0.5);
            float dist = length(centered) * 2.0;
            float mask = 1.0 - smoothstep(0.96, 1.0, dist);
            float density = max(2.0, ringCount * 3.0);
            vec2 gridUv = st * density + vec2(time * 0.35, time * 0.18);
            vec2 cell = abs(fract(gridUv) - 0.5);
            float line = min(cell.x, cell.y);
            float grid = 1.0 - smoothstep(0.0, 0.035, line);
            float majorX = 1.0 - smoothstep(0.0, 0.012, abs(centered.x));
            float majorY = 1.0 - smoothstep(0.0, 0.012, abs(centered.y));
            float pulse = 0.5 + 0.5 * sin((dist * 7.0 - time * 6.28318530718));
            float alpha = (grid * 0.42 + max(majorX, majorY) * 0.3 + pulse * 0.12) * mask * intensity;
            material.diffuse = color.rgb;
            material.alpha = clamp(alpha, 0.0, 0.72) * color.a;
            return material;
          }
        `,
      },
      translucent: () => true,
    })
  }
}

function effectColor(color: string | undefined, resolvedStyle?: Style): Cesium.Color {
  const hex = color ?? resolvedStyle?.color ?? '#4a9eff'
  const opacity = resolvedStyle?.opacity ?? 1
  try {
    return Cesium.Color.fromCssColorString(hex).withAlpha(opacity)
  } catch {
    return Cesium.Color.fromCssColorString('#4a9eff').withAlpha(opacity)
  }
}

function effectMaterial(type: 'pulse' | 'radar' | 'grid', state: EffectState) {
  registerEffectMaterials()
  return {
    getType: () => type === 'pulse' ? 'EventTimelinePulse' : type === 'radar' ? 'EventTimelineRadar' : 'EventTimelineGrid',
    getValue: (_time: Cesium.JulianDate, result: any = {}) => {
      const elapsed = (performance.now() - state.startedAt) / 1000
      result.color = state.color
      result.time = (elapsed * state.speed) % 1
      result.intensity = state.intensity
      result.ringCount = state.ringCount
      result.sweepAngle = state.sweepAngle
      return result
    },
    isConstant: false,
    definitionChanged: new Cesium.Event(),
    equals: (other: unknown) => other === state,
  } as Cesium.MaterialProperty
}

function lineMaterialKey(comp: import('../types/project').LineComponent): string {
  if (comp.flow) return 'flow'
  if (comp.dashPattern && comp.dashPattern.length >= 2) return 'dash'
  if (comp.arrowHead && comp.arrowHead !== 'none') return 'arrow'
  if (comp.outline) return 'outline'
  return 'solid'
}

// 注册流动线自定义 GLSL 材质（只注册一次）
function registerFlowMaterial() {
  const cache = (Cesium.Material as any)._materialCache
  if (cache.getMaterial('FlowLine')) return
  cache.addMaterial('FlowLine', {
    fabric: {
      type: 'FlowLine',
      uniforms: { color: Cesium.Color.WHITE, speed: 0.4 },
      source: `
        czm_material czm_getMaterial(czm_materialInput materialInput) {
          czm_material m = czm_getDefaultMaterial(materialInput);
          float u = fract(materialInput.st.x - czm_frameNumber * speed * 0.006);
          float dash = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.48, 0.54, u));
          m.diffuse = color.rgb;
          m.alpha   = color.a * max(dash, 0.18);
          return m;
        }
      `,
    },
    translucent: () => true,
  })
}

function makeFlowMaterial(state: LineState, speed: number): Cesium.MaterialProperty {
  registerFlowMaterial()
  return {
    isConstant: false,
    definitionChanged: new Cesium.Event(),
    getType: () => 'FlowLine',
    getValue: (_t: Cesium.JulianDate, result: any) => {
      result = result ?? {}
      result.color = state.color
      result.speed = speed
      return result
    },
    equals: (other: unknown) => other === state,
  } as Cesium.MaterialProperty
}

function lineMaterial(comp: import('../types/project').LineComponent, state: LineState): Cesium.MaterialProperty | Cesium.Color {
  const key = lineMaterialKey(comp)
  if (key === 'flow') return makeFlowMaterial(state, comp.flowSpeed ?? 0.4)
  if (key === 'dash') {
    return new Cesium.PolylineDashMaterialProperty({
      color: new Cesium.CallbackProperty(() => state.color, false),
      dashLength: ((comp.dashPattern?.[0] ?? 8) + (comp.dashPattern?.[1] ?? 4)) * 2,
      dashPattern: 0xff00,
    })
  }
  if (key === 'arrow') {
    return new Cesium.PolylineArrowMaterialProperty(
      new Cesium.CallbackProperty(() => state.color, false)
    )
  }
  return new Cesium.ColorMaterialProperty(
    new Cesium.CallbackProperty(() => state.color, false)
  )
}

function createPulseEffect(viewer: Cesium.Viewer, prefix: string, state: EffectState) {
  registerEffectMaterials()
  viewer.entities.add({
    id: `${prefix}:effect:pulse`,
    position: new Cesium.CallbackPositionProperty(() =>
      Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.height), false),
    ellipse: {
      semiMajorAxis: new Cesium.CallbackProperty(() => state.radius, false),
      semiMinorAxis: new Cesium.CallbackProperty(() => state.radius, false),
      material: effectMaterial('pulse', state) as any,
      heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
    },
  })
}

function createRadarEffect(viewer: Cesium.Viewer, prefix: string, state: EffectState) {
  registerEffectMaterials()
  viewer.entities.add({
    id: `${prefix}:effect:radar`,
    position: new Cesium.CallbackPositionProperty(() =>
      Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.height), false),
    ellipse: {
      semiMajorAxis: new Cesium.CallbackProperty(() => state.radius, false),
      semiMinorAxis: new Cesium.CallbackProperty(() => state.radius, false),
      material: effectMaterial('radar', state) as any,
      heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
    },
  })
}

function createGridEffect(viewer: Cesium.Viewer, prefix: string, state: EffectState) {
  viewer.entities.add({
    id: `${prefix}:effect:grid`,
    position: new Cesium.CallbackPositionProperty(() =>
      Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.height), false),
    ellipse: {
      semiMajorAxis: new Cesium.CallbackProperty(() => state.radius, false),
      semiMinorAxis: new Cesium.CallbackProperty(() => state.radius, false),
      material: effectMaterial('grid', state) as any,
      outline: true,
      outlineColor: new Cesium.CallbackProperty(() => state.color.withAlpha(0.9), false),
      heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
    },
  })
}

// ─── 形状插值（按距离重采样） ─────────────────────────────

function pointDistance(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const dx = (b.lon - a.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180)
  const dy = (b.lat - a.lat) * 110540
  return Math.sqrt(dx * dx + dy * dy)
}

function pointAlongSegment(
  a: { lon: number; lat: number },
  b: { lon: number; lat: number },
  distanceMeters: number
): { lon: number; lat: number } {
  const total = pointDistance(a, b)
  if (!Number.isFinite(total) || total <= 0) return a
  const t = Math.max(0, Math.min(1, distanceMeters / total))
  return {
    lon: lerp(a.lon, b.lon, t),
    lat: lerp(a.lat, b.lat, t),
  }
}

function sampleOffsetPolyline(pts: { lon: number; lat: number }[], offsetRightMeters: number): { lon: number; lat: number }[] {
  if (pts.length < 2) return pts
  const total = pts.reduce((s, p, i) => i === 0 ? 0 : s + pointDistance(pts[i - 1], p), 0)
  if (total <= 0) return pts
  const step = Math.max(total / 150, 300)
  const result: { lon: number; lat: number }[] = []
  for (let d = 0; d <= total + step * 0.01; d += step) {
    const dist = Math.min(d, total)
    const pt = pointAtDistance(pts, dist)
    const headingDeg = tangentAtDistance(pts, dist)
    const perpRad = Cesium.Math.toRadians(headingDeg + 90)
    result.push(offsetMeters(pt, Math.sin(perpRad) * offsetRightMeters, Math.cos(perpRad) * offsetRightMeters))
  }
  return result
}

function samplePerpendicularMarks(
  segment: { lon: number; lat: number }[],
  spacingMeters: number,
  markLengthMeters: number,
  options?: { mode?: 'centered' | 'one-sided'; side?: 'left' | 'right' }
): { start: { lon: number; lat: number }; end: { lon: number; lat: number } }[] {
  if (segment.length < 2) return []
  const marks: { start: { lon: number; lat: number }; end: { lon: number; lat: number } }[] = []
  const spacing = Math.max(spacingMeters, 250)
  const halfLength = Math.max(markLengthMeters / 2, 120)
  let carry = spacing * 0.5
  for (let i = 1; i < segment.length; i++) {
    const prev = segment[i - 1]
    const next = segment[i]
    const segMeters = pointDistance(prev, next)
    if (!Number.isFinite(segMeters) || segMeters <= 0) continue
    let cursor = carry
    while (cursor < segMeters) {
      const center = pointAlongSegment(prev, next, cursor)
      const headingDeg = Cesium.Math.toDegrees(Math.atan2(next.lon - prev.lon, next.lat - prev.lat))
      const sideSign = options?.side === 'left' ? -1 : 1
      const perpRad = Cesium.Math.toRadians(headingDeg + 90 * sideSign)
      const east = Math.sin(perpRad)
      const north = Math.cos(perpRad)
      if (options?.mode === 'one-sided') {
        marks.push({
          start: center,
          end: offsetMeters(center, east * markLengthMeters, north * markLengthMeters),
        })
      } else {
        marks.push({
          start: offsetMeters(center, -east * halfLength, -north * halfLength),
          end: offsetMeters(center, east * halfLength, north * halfLength),
        })
      }
      cursor += spacing
    }
    carry = cursor - segMeters
  }
  return marks
}

function samplePolylineSegment(
  points: { lon: number; lat: number }[],
  startMeters: number,
  endMeters: number
): { lon: number; lat: number }[] {
  if (points.length < 2 || endMeters <= startMeters) return []
  const result: { lon: number; lat: number }[] = []
  let accumulated = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const segLen = pointDistance(a, b)
    if (!Number.isFinite(segLen) || segLen <= 0) continue
    const segStart = accumulated
    const segEnd = accumulated + segLen
    if (segEnd >= startMeters && segStart <= endMeters) {
      const localStart = Math.max(0, startMeters - segStart)
      const localEnd = Math.min(segLen, endMeters - segStart)
      const p0 = pointAlongSegment(a, b, localStart)
      const p1 = pointAlongSegment(a, b, localEnd)
      if (!result.length) result.push(p0)
      else {
        const last = result[result.length - 1]
        if (Math.abs(last.lon - p0.lon) > 1e-10 || Math.abs(last.lat - p0.lat) > 1e-10) result.push(p0)
      }
      result.push(p1)
    }
    accumulated = segEnd
    if (accumulated > endMeters) break
  }
  return result
}

function sampleAlternatingPolylineSegments(
  points: { lon: number; lat: number }[],
  segmentMeters: number,
  maxSegments = 700
): { lon: number; lat: number }[][] {
  const total = points.reduce((sum, p, i) => i === 0 ? 0 : sum + pointDistance(points[i - 1], p), 0)
  if (!Number.isFinite(total) || total <= 0) return []
  const step = Math.max(segmentMeters, total / maxSegments, 300)
  const out: { lon: number; lat: number }[][] = []
  for (let start = 0, index = 0; start < total && out.length < maxSegments; start += step, index++) {
    if (index % 2 !== 0) continue
    const segment = samplePolylineSegment(points, start, Math.min(start + step, total))
    if (segment.length >= 2) out.push(segment)
  }
  return out
}

function resamplePoints(
  points: { lon: number; lat: number }[],
  count: number
): { lon: number; lat: number }[] {
  if (points.length < 2 || count < 2) return points

  // 计算总长度
  const segments: number[] = []
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const d = pointDistance(points[i - 1], points[i])
    segments.push(d)
    total += d
  }

  // 按等距重采样
  const result: { lon: number; lat: number }[] = [points[0]]
  const step = total / (count - 1)
  let accumulated = 0
  let segIdx = 0

  for (let i = 1; i < count - 1; i++) {
    const target = i * step
    while (segIdx < segments.length - 1 && accumulated + segments[segIdx] < target) {
      accumulated += segments[segIdx]
      segIdx++
    }
    const t = (target - accumulated) / (segments[segIdx] || 1)
    result.push({
      lon: lerp(points[segIdx].lon, points[segIdx + 1].lon, t),
      lat: lerp(points[segIdx].lat, points[segIdx + 1].lat, t),
    })
  }

  result.push(points[points.length - 1])
  return result
}

function interpolatePoints(
  from: { lon: number; lat: number }[],
  to: { lon: number; lat: number }[],
  t: number
): { lon: number; lat: number }[] {
  const count = Math.max(from.length, to.length)
  const resampledFrom = resamplePoints(from, count)
  const resampledTo   = resamplePoints(to, count)
  return resampledFrom.map((p, i) => ({
    lon: lerp(p.lon, resampledTo[i].lon, t),
    lat: lerp(p.lat, resampledTo[i].lat, t),
  }))
}

// ─── 关键帧状态计算 ───────────────────────────────────────

interface ResolvedState {
  transform:      Transform
  style:          Style | undefined
  componentProps: ComponentProps
}

function resolveLoopRelativeTime(node: TrackNode, relativeTime: number): number {
  const loop = node.loop
  if (!loop?.enabled || loop.period <= 0) return relativeTime
  const delay = loop.delay ?? 0
  const count = loop.count
  const loopTime = Math.max(0, relativeTime - delay)
  if (loopTime <= 0) return relativeTime
  if (count !== undefined && count > 0) {
    const total = loop.period * count
    if (loopTime >= total) return loop.mode === 'pingpong' && count % 2 === 0 ? 0 : loop.period
  }
  const cycle = loopTime / loop.period
  const phase = cycle % 1
  if (loop.mode === 'repeat') {
    return phase * loop.period
  }
  const whole = Math.floor(cycle)
  const local = phase * loop.period
  return whole % 2 === 0 ? local : loop.period - local
}

// 将 base 作为 time=0 的隐式关键帧，构建完整的关键帧序列
function buildFullKeyframes(
  node: TrackNode,
  defaultTransform: Transform,
  defaultStyle: Style | undefined
): Keyframe[] {
  if (!node.keyframes || node.keyframes.length === 0) {
    // 无关键帧，只返回 base
    return [{
      time: 0,
      easing: 'linear',
      transform: node.baseTransform ?? defaultTransform,
      style: node.baseStyle ?? defaultStyle,
      componentProps: {}
    }]
  }

  // 检查是否已有 time=0 的关键帧
  const hasTimeZero = node.keyframes.some(kf => kf.time === 0)

  const baseKf: Keyframe = {
    time: 0,
    easing: 'linear',
    transform: node.baseTransform ?? defaultTransform,
    style: node.baseStyle ?? defaultStyle,
    componentProps: {}
  }

  // 如果用户显式写了 time=0，不插入 base，直接用用户的
  const kfs = hasTimeZero ? [...node.keyframes] : [baseKf, ...node.keyframes]

  // 按时间排序，并补全缺失的 transform/style/componentProps（继承前一帧）
  kfs.sort((a, b) => a.time - b.time)

  // 补全：每帧缺失的字段从前一帧继承
  for (let i = 1; i < kfs.length; i++) {
    const prev = kfs[i - 1]
    const curr = kfs[i]
    if (!curr.transform) curr.transform = { ...prev.transform }
    if (!curr.style) curr.style = { ...prev.style }
    if (!curr.componentProps) curr.componentProps = { ...prev.componentProps }
    // offset 不自动继承，只有显式设置才有效（避免意外跟随）
  }

  return kfs
}

function computeNodeState(
  node: TrackNode,
  defaultTransform: Transform,
  defaultStyle: Style | undefined,
  relativeTime: number
): ResolvedState {
  const loopedTime = resolveLoopRelativeTime(node, relativeTime)
  const fullKfs = buildFullKeyframes(node, defaultTransform, defaultStyle)

  // 找前后关键帧
  let prevIdx = 0
  for (let i = 0; i < fullKfs.length; i++) {
    if (fullKfs[i].time <= loopedTime) prevIdx = i
    else break
  }

  const prev = fullKfs[prevIdx]
  const next = fullKfs[prevIdx + 1]

  // 过了最后一帧，保持最后一帧的值
  if (!next) {
    const componentProps = { ...prev.componentProps }
    componentProps.drawProgress = normalizeDrawProgress(componentProps.drawProgress)
    return {
      transform: { ...(node.baseTransform ?? defaultTransform), ...prev.transform },
      style:     { ...(node.baseStyle ?? defaultStyle), ...prev.style },
      componentProps
    }
  }

  // 在两帧之间插值（buildFullKeyframes 已保证 prev/next 都有完整字段）
  const span = next.time - prev.time
  const raw  = span > 0 ? (loopedTime - prev.time) / span : 0
  const t    = applyEasing(Math.max(0, Math.min(1, raw)), prev.easing)

  const pt = prev.transform ?? {}
  const nt = next.transform ?? {}
  const transform: Transform = { ...(node.baseTransform ?? defaultTransform) }
  const keys: (keyof Transform)[] = ['lon', 'lat', 'height', 'scale', 'rotation']
  for (const key of keys) {
    const pv = pt[key]
    const nv = nt[key]
    if (pv !== undefined && nv !== undefined)
      transform[key] = lerp(pv as number, nv as number, t) as any
    else if (nv !== undefined)
      transform[key] = nv as any
    else if (pv !== undefined)
      transform[key] = pv as any
  }

  const ps = prev.style ?? {}
  const ns = next.style ?? {}
  const style: Style = { ...(node.baseStyle ?? defaultStyle) }
  if (ps.opacity !== undefined && ns.opacity !== undefined)
    style.opacity = lerp(ps.opacity, ns.opacity, t)
  else if (ns.opacity !== undefined) style.opacity = ns.opacity
  else if (ps.opacity !== undefined) style.opacity = ps.opacity
  if (ns.color) style.color = ns.color
  else if (ps.color) style.color = ps.color
  if ((ns as any).side) (style as any).side = (ns as any).side
  else if ((ps as any).side) (style as any).side = (ps as any).side

  const pp = prev.componentProps ?? {}
  const np = next.componentProps ?? {}
  const componentProps: ComponentProps = {}
  if (pp.radius !== undefined && np.radius !== undefined)
    componentProps.radius = lerp(pp.radius, np.radius, t)
  else if (np.radius !== undefined) componentProps.radius = np.radius
  else if (pp.radius !== undefined) componentProps.radius = pp.radius

  if (pp.width !== undefined && np.width !== undefined)
    componentProps.width = lerp(pp.width, np.width, t)
  else if (np.width !== undefined) componentProps.width = np.width
  else if (pp.width !== undefined) componentProps.width = pp.width

  if (pp.drawProgress !== undefined && np.drawProgress !== undefined)
    componentProps.drawProgress = lerp(pp.drawProgress, np.drawProgress, t)
  // drawProgress is a temporal reveal value. Do not apply a future keyframe's
  // value before reaching it, otherwise a lone end keyframe with 0 hides the
  // whole track.
  else if (np.drawProgress !== undefined) componentProps.drawProgress = pp.drawProgress
  else if (pp.drawProgress !== undefined) componentProps.drawProgress = pp.drawProgress
  componentProps.drawProgress = normalizeDrawProgress(componentProps.drawProgress)

  if (pp.points && np.points)
    componentProps.points = interpolatePoints(pp.points, np.points, t)
  else if (np.points) componentProps.points = np.points
  else if (pp.points) componentProps.points = pp.points

  if (pp.labelText !== undefined || np.labelText !== undefined)
    componentProps.labelText = t < 0.5 ? (pp.labelText ?? '') : (np.labelText ?? '')

  return { transform, style, componentProps }
}

// ─── 颜色解析 ─────────────────────────────────────────────

function resolveColor(
  style: Style | undefined,
  alpha = 1.0
): Cesium.Color {
  if (style?.color)
    return Cesium.Color.fromCssColorString(style.color).withAlpha(alpha)
  return Cesium.Color.fromCssColorString('#888888').withAlpha(alpha)
}

function mergeStyle(parent: Style | undefined, child: Style | undefined): Style | undefined {
  if (!parent && !child) return undefined
  return { ...parent, ...child }
}

// ─── 线条截取（drawProgress） ─────────────────────────────

function normalizeDrawProgress(progress: number | undefined): number | undefined {
  if (progress === undefined || !Number.isFinite(progress)) return undefined
  const normalized = progress > 1 ? progress / 100 : progress
  return Math.max(0, Math.min(1, normalized))
}

function getPointsUpToProgress(
  points: { lon: number; lat: number }[],
  progress: number
): { lon: number; lat: number }[] {
  if (!points.length) return []
  progress = normalizeDrawProgress(progress) ?? 1
  if (progress <= 0) return [points[0]]
  if (progress >= 1) return points

  const total = points.reduce((sum, p, i) =>
    i === 0 ? 0 : sum + pointDistance(points[i - 1], p), 0)
  const target = total * progress

  const result: { lon: number; lat: number }[] = [points[0]]
  let accumulated = 0

  for (let i = 1; i < points.length; i++) {
    const d = pointDistance(points[i - 1], points[i])
    if (accumulated + d >= target) {
      const t = (target - accumulated) / d
      result.push({
        lon: lerp(points[i - 1].lon, points[i].lon, t),
        lat: lerp(points[i - 1].lat, points[i].lat, t),
      })
      break
    }
    accumulated += d
    result.push(points[i])
  }

  return result
}

// ─── 路径插值（motion） ───────────────────────────────────

type Pt3 = { lon: number; lat: number; height: number }

function pt3(p: { lon: number; lat: number; height?: number }): Pt3 {
  return { lon: p.lon, lat: p.lat, height: p.height ?? 0 }
}

// Centripetal Catmull-Rom 样条插值（单段，支持三维）
function catmullRomSegment(
  p0: Pt3, p1: Pt3, p2: Pt3, p3: Pt3,
  t: number, alpha = 0.5, tension = 1.0
): Pt3 {
  function dist(a: Pt3, b: Pt3) {
    const dx = b.lon - a.lon, dy = b.lat - a.lat, dz = b.height - a.height
    return Math.sqrt(dx*dx + dy*dy + dz*dz) || 1e-10
  }
  const t01 = Math.pow(dist(p0, p1), alpha)
  const t12 = Math.pow(dist(p1, p2), alpha)
  const t23 = Math.pow(dist(p2, p3), alpha)
  function interp(v0: number, v1: number, v2: number, v3: number): number {
    const m1 = tension * (v2 - v1 + t12 * ((v1 - v0) / t01 - (v2 - v0) / (t01 + t12)))
    const m2 = tension * (v2 - v1 + t12 * ((v3 - v2) / t23 - (v3 - v1) / (t12 + t23)))
    const t2 = t*t, t3 = t2*t
    return (2*t3 - 3*t2 + 1)*v1 + (t3 - 2*t2 + t)*m1 + (-2*t3 + 3*t2)*v2 + (t3 - t2)*m2
  }
  return {
    lon:    interp(p0.lon,    p1.lon,    p2.lon,    p3.lon),
    lat:    interp(p0.lat,    p1.lat,    p2.lat,    p3.lat),
    height: interp(p0.height, p1.height, p2.height, p3.height),
  }
}

// 三次均匀 B 样条（夹紧，支持三维）
function bsplineSample(pts: Pt3[], sampleCount: number): Pt3[] {
  if (pts.length < 2) return pts
  const p0 = pts[0], pn = pts[pts.length - 1]
  const p = [p0, p0, p0, ...pts, pn, pn, pn]
  const n = p.length - 3
  const result: Pt3[] = []
  for (let s = 0; s <= sampleCount; s++) {
    const u = (s / sampleCount) * n
    const i = Math.min(Math.floor(u), n - 1)
    const t = u - i, t2 = t*t, t3 = t2*t
    const b0 = (1 - 3*t + 3*t2 - t3) / 6
    const b1 = (4 - 6*t2 + 3*t3) / 6
    const b2 = (1 + 3*t + 3*t2 - 3*t3) / 6
    const b3 = t3 / 6
    result.push({
      lon:    b0*p[i].lon    + b1*p[i+1].lon    + b2*p[i+2].lon    + b3*p[i+3].lon,
      lat:    b0*p[i].lat    + b1*p[i+1].lat    + b2*p[i+2].lat    + b3*p[i+3].lat,
      height: b0*p[i].height + b1*p[i+1].height + b2*p[i+2].height + b3*p[i+3].height,
    })
  }
  return result
}

// Chaikin 角点切割细分（支持三维）
function chaikinSubdivide(pts: Pt3[], iterations: number): Pt3[] {
  let result = pts
  for (let iter = 0; iter < iterations; iter++) {
    const next: Pt3[] = [result[0]]
    for (let i = 0; i < result.length - 1; i++) {
      const a = result[i], b = result[i + 1]
      next.push({
        lon: 0.75*a.lon + 0.25*b.lon, lat: 0.75*a.lat + 0.25*b.lat, height: 0.75*a.height + 0.25*b.height,
      })
      next.push({
        lon: 0.25*a.lon + 0.75*b.lon, lat: 0.25*a.lat + 0.75*b.lat, height: 0.25*a.height + 0.75*b.height,
      })
    }
    next.push(result[result.length - 1])
    result = next
  }
  return result
}

// 在路径上按进度插值位置（progress: 0~1），返回三维坐标
function interpolateOnPath(
  motion: MotionPath,
  progress: number
): { lon: number; lat: number; height: number; heading?: number; pitch?: number } {
  const rawPts = motion.points.map(pt3)
  if (rawPts.length === 0) return { lon: 0, lat: 0, height: 0 }
  if (rawPts.length === 1) return { ...rawPts[0] }

  progress = Math.max(0, Math.min(1, progress))

  // missile 模式：水平走路径，高度叠加正弦抛物线
  const isMissile = motion.motionType === 'missile'
  const peakHeight = motion.peakHeight ?? 50000

  // smooth 模式：Centripetal Catmull-Rom 直接插值
  if (motion.interpolation === 'smooth' && rawPts.length >= 2) {
    const tension = motion.tension ?? 1.0
    const ghost0: Pt3 = {
      lon: 2*rawPts[0].lon - rawPts[1].lon,
      lat: 2*rawPts[0].lat - rawPts[1].lat,
      height: 2*rawPts[0].height - rawPts[1].height,
    }
    const ghostN: Pt3 = {
      lon: 2*rawPts[rawPts.length-1].lon - rawPts[rawPts.length-2].lon,
      lat: 2*rawPts[rawPts.length-1].lat - rawPts[rawPts.length-2].lat,
      height: 2*rawPts[rawPts.length-1].height - rawPts[rawPts.length-2].height,
    }
    const pts = [ghost0, ...rawPts, ghostN]
    const segLengths = rawPts.slice(1).map((p, i) => pointDistance(rawPts[i], p))
    const total = segLengths.reduce((a, b) => a + b, 0)
    const target = total * progress
    let accumulated = 0
    for (let i = 0; i < rawPts.length - 1; i++) {
      const d = segLengths[i]
      if (accumulated + d >= target || i === rawPts.length - 2) {
        const t = d > 0 ? (target - accumulated) / d : 0
        const result = catmullRomSegment(pts[i], pts[i+1], pts[i+2], pts[i+3], t, 0.5, tension)
        if (isMissile) result.height += Math.sin(progress * Math.PI) * peakHeight
        let heading: number | undefined
        let pitch: number | undefined
        if (motion.followHeading) {
          const dx = rawPts[i+1].lon - rawPts[i].lon, dy = rawPts[i+1].lat - rawPts[i].lat
          heading = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360
          if (isMissile) {
            // pitch = atan(d(sin(p*π))/dp * peakHeight / horizontalDist_per_unit)
            // 简化：pitch 正比于 cos(progress*π)，在起点最大仰角，终点最大俯角
            const pitchRad = Math.atan2(Math.cos(progress * Math.PI) * peakHeight * Math.PI, total)
            pitch = pitchRad * 180 / Math.PI
          }
        }
        return { ...result, heading, pitch }
      }
      accumulated += d
    }
    const last = rawPts[rawPts.length - 1]
    return { ...last, ...(isMissile ? { height: last.height + Math.sin(progress * Math.PI) * peakHeight } : {}) }
  }

  // chaikin / bspline / linear：先生成密集点列，再线性插值
  const pts: Pt3[] = motion.interpolation === 'chaikin' && rawPts.length >= 2
    ? chaikinSubdivide(rawPts, Math.round(motion.iterations ?? 3))
    : motion.interpolation === 'bspline' && rawPts.length >= 2
      ? bsplineSample(rawPts, Math.max(64, rawPts.length * 20))
      : rawPts

  const segLengths = pts.slice(1).map((p, i) => pointDistance(pts[i], p))
  const total = segLengths.reduce((a, b) => a + b, 0)
  const target = total * progress
  let accumulated = 0
  for (let i = 1; i < pts.length; i++) {
    const d = segLengths[i - 1]
    if (accumulated + d >= target || i === pts.length - 1) {
      const t = d > 0 ? (target - accumulated) / d : 0
      const lon    = lerp(pts[i-1].lon,    pts[i].lon,    t)
      const lat    = lerp(pts[i-1].lat,    pts[i].lat,    t)
      const height = lerp(pts[i-1].height, pts[i].height, t)
      const finalHeight = isMissile ? height + Math.sin(progress * Math.PI) * peakHeight : height
      let heading: number | undefined
      let pitch: number | undefined
      if (motion.followHeading) {
        const dx = pts[i].lon - pts[i-1].lon, dy = pts[i].lat - pts[i-1].lat
        heading = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360
        if (isMissile) {
          const pitchRad = Math.atan2(Math.cos(progress * Math.PI) * peakHeight * Math.PI, total)
          pitch = pitchRad * 180 / Math.PI
        }
      }
      return { lon, lat, height: finalHeight, heading, pitch }
    }
    accumulated += d
  }
  const last = pts[pts.length - 1]
  return { ...last, ...(isMissile ? { height: last.height + Math.sin(progress * Math.PI) * peakHeight } : {}) }
}

function buildInterpolatedLinePoints(
  points: { lon: number; lat: number; height?: number }[],
  interpolation: PathInterpolation = 'linear',
  options?: { tension?: number; iterations?: number }
): { lon: number; lat: number }[] {
  const rawPts = points.map(pt3)
  if (rawPts.length < 2 || interpolation === 'linear') {
    return points.map(p => ({ lon: p.lon, lat: p.lat }))
  }
  if (interpolation === 'chaikin') {
    return chaikinSubdivide(rawPts, Math.round(options?.iterations ?? 3)).map(p => ({ lon: p.lon, lat: p.lat }))
  }
  if (interpolation === 'bspline') {
    return bsplineSample(rawPts, Math.max(64, rawPts.length * 20)).map(p => ({ lon: p.lon, lat: p.lat }))
  }

  const ghost0: Pt3 = {
    lon: 2 * rawPts[0].lon - rawPts[1].lon,
    lat: 2 * rawPts[0].lat - rawPts[1].lat,
    height: 2 * rawPts[0].height - rawPts[1].height,
  }
  const ghostN: Pt3 = {
    lon: 2 * rawPts[rawPts.length - 1].lon - rawPts[rawPts.length - 2].lon,
    lat: 2 * rawPts[rawPts.length - 1].lat - rawPts[rawPts.length - 2].lat,
    height: 2 * rawPts[rawPts.length - 1].height - rawPts[rawPts.length - 2].height,
  }
  const pts = [ghost0, ...rawPts, ghostN]
  const tension = options?.tension ?? 1.0
  const result: { lon: number; lat: number }[] = []
  for (let i = 0; i < rawPts.length - 1; i++) {
    const segLen = pointDistance(rawPts[i], rawPts[i + 1])
    const samples = Math.max(6, Math.min(28, Math.ceil(segLen / 8000)))
    for (let s = 0; s < samples; s++) {
      if (i > 0 && s === 0) continue
      const t = s / samples
      const p = catmullRomSegment(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], t, 0.5, tension)
      result.push({ lon: p.lon, lat: p.lat })
    }
  }
  const last = rawPts[rawPts.length - 1]
  result.push({ lon: last.lon, lat: last.lat })
  return result
}

// ─── 单个组件：创建 entity（用 CallbackProperty 绑定可变状态） ──

// 每个 entity 对应一个 state 对象，更新时直接改 state，不替换 property
interface CircleState    { lon: number; lat: number; radius: number; color: Cesium.Color; opacity: number }
interface RingState      { lon: number; lat: number; radius: number; color: Cesium.Color }
interface PolygonState   { pts: { lon: number; lat: number }[]; color: Cesium.Color; opacity: number }
interface LineState      { pts: { lon: number; lat: number }[]; width: number; color: Cesium.Color; outlineColor?: Cesium.Color; outlineWidth?: number; dashLength?: number; dashPattern?: number; materialKey?: string }
interface MarkState      { start: GeoPoint; end: GeoPoint; width: number; color: Cesium.Color }
interface RailState {
  pts: { lon: number; lat: number }[]
  width: number
  color: Cesium.Color
  secondaryColor: Cesium.Color
  outlineColor: Cesium.Color
  outlineWidth: number
  railPattern: 'alternating' | 'sleeper' | 'solid' | 'double'
  railAlternatingWidth: number
  railAlternatingLength: number
  sleeperColor: Cesium.Color
  sleeperWidth: number
  sleeperLength: number
  railGauge: number
  patternLength: number
}
interface LabelState {
  lon: number
  lat: number
  height: number
  text: string
  color: Cesium.Color
  outlineColor: Cesium.Color
  outlineWidth: number
  font: string
  visibilityMode: 'fixed' | 'scale' | 'fade' | 'hide'
  nearDistance: number
  farDistance: number
  farScale: number
  fadeOut: boolean
  pixelOffsetX: number
  pixelOffsetY: number
}
interface BillboardState { lon: number; lat: number; height: number; color: Cesium.Color }
interface ModelState     { lon: number; lat: number; height: number; scale: number; orientation: Cesium.Quaternion; color: Cesium.Color }
interface EffectState {
  lon: number
  lat: number
  height: number
  radius: number
  color: Cesium.Color
  speed: number
  intensity: number
  ringCount: number
  sweepAngle: number
  startedAt: number
}
interface TacticalTrendState {
  bands: TrendBand[]
  head: GeoPoint[]
  outline: GeoPoint[]
  mainColor: Cesium.Color
  outlineColor: Cesium.Color
  outlineWidth: number
  flow: boolean
  flowSpeed: number
}

// entityId → state，供 updateComponent 直接写入
const stateMap = new Map<string, CircleState | RingState | PolygonState | LineState | MarkState | RailState | LabelState | BillboardState | ModelState | EffectState | TacticalTrendState>()
const renderSignatureMap = new Map<string, string>()

// 资产校准缓存：assetId → 校准参数（资产库的 scale/rotation/offset）
interface AssetCalibration {
  scale: number
  rotationX: number; rotationY: number; rotationZ: number
  offsetX: number;   offsetY: number;   offsetZ: number
}
const assetCalibrationMap = new Map<string, AssetCalibration>()

export function setAssetCalibrations(
  assets: { id: string; scale?: number; rotationX?: number; rotationY?: number; rotationZ?: number; offsetX?: number; offsetY?: number; offsetZ?: number }[]
) {
  assetCalibrationMap.clear()
  for (const a of assets) {
    assetCalibrationMap.set(a.id, {
      scale:     a.scale     ?? 1,
      rotationX: a.rotationX ?? 0, rotationY: a.rotationY ?? 0, rotationZ: a.rotationZ ?? 0,
      offsetX:   a.offsetX   ?? 0, offsetY:   a.offsetY   ?? 0, offsetZ:   a.offsetZ   ?? 0,
    })
  }
}

// trail 动态时间引用，供 CallbackProperty 读取
const trailTimeRefs = new Map<string, { current: number }>()

// heading(度) + pitch(度) → Cesium 四元数（用于模型姿态）
function headingPitchToOrientation(lon: number, lat: number, height: number, headingDeg: number, pitchDeg: number): Cesium.Quaternion {
  const hpr = new Cesium.HeadingPitchRoll(
    Cesium.Math.toRadians(headingDeg),
    Cesium.Math.toRadians(pitchDeg),
    0
  )
  return Cesium.Transforms.headingPitchRollQuaternion(
    Cesium.Cartesian3.fromDegrees(lon, lat, height),
    hpr
  )
}

function resolveModelPlacement(
  lon: number,
  lat: number,
  height: number,
  transform: Transform,
  comp: import('../types/project').ModelComponent
): { lon: number; lat: number; height: number; orientation: Cesium.Quaternion } {
  const anchor = Cesium.Cartesian3.fromDegrees(lon, lat, height)
  // GLTF（Three.js 预览）→ Cesium ENU 旋转轴映射：
  //   rotationY（绕 GLTF Y=Up）   → Heading（绕 ENU Z=Up，同向）
  //   rotationX（绕 GLTF X=East） → -Pitch （绕 ENU X=East，符号相反：Three.js 右手与 Cesium Pitch 方向反）
  //   rotationZ（绕 GLTF Z=South）→ -Roll  （绕 ENU Y=North 反向轴，取反）
  const hpr = new Cesium.HeadingPitchRoll(
    Cesium.Math.toRadians((transform.rotation ?? 0) + (comp.rotationY ?? 0)),
    Cesium.Math.toRadians((transform as any).pitch ?? 0) - Cesium.Math.toRadians(comp.rotationX ?? 0),
    Cesium.Math.toRadians(-(comp.rotationZ ?? 0))
  )
  const localOffset = new Cesium.Cartesian3(comp.offsetX ?? 0, comp.offsetY ?? 0, comp.offsetZ ?? 0)
  const rotatedOffset = Cesium.Matrix3.multiplyByVector(
    Cesium.Matrix3.fromHeadingPitchRoll(hpr),
    localOffset,
    new Cesium.Cartesian3()
  )
  const enuFrame = Cesium.Transforms.eastNorthUpToFixedFrame(anchor)
  const worldOffset = Cesium.Matrix4.multiplyByPointAsVector(enuFrame, rotatedOffset, new Cesium.Cartesian3())
  const worldPosition = Cesium.Cartesian3.add(anchor, worldOffset, new Cesium.Cartesian3())
  const carto = Cesium.Cartographic.fromCartesian(worldPosition)
  return {
    lon: Cesium.Math.toDegrees(carto.longitude),
    lat: Cesium.Math.toDegrees(carto.latitude),
    height: carto.height,
    orientation: Cesium.Transforms.headingPitchRollQuaternion(worldPosition, hpr),
  }
}

// 图标颜色：comp.color 优先，否则用 resolvedStyle.color；无颜色时用白色（billboard.color 白色=不改变原色）
function iconColor(comp: import('../types/project').IconComponent, resolvedStyle: Style | undefined): Cesium.Color {
  const hex = comp.color ?? resolvedStyle?.color
  const opacity = comp.opacity ?? resolvedStyle?.opacity ?? 1
  if (!hex) return Cesium.Color.WHITE.withAlpha(opacity)
  try {
    return Cesium.Color.fromCssColorString(hex).withAlpha(opacity)
  } catch {
    return Cesium.Color.WHITE.withAlpha(opacity)
  }
}

// 模型颜色：仅使用 comp.color（不继承对象样式色），未设色则返回白色（highlight 模式白色=保留原贴图）
// brightness > 1 通过让 RGB > 1 提亮（Cesium HIGHLIGHT 模式乘法，>1 可超出原始亮度）
function modelColor(comp: import('../types/project').ModelComponent, resolvedStyle: Style | undefined): Cesium.Color {
  const hex = comp.color
  const opacity = comp.opacity ?? resolvedStyle?.opacity ?? 1
  const b = Math.max(0, comp.brightness ?? 1)
  let base: Cesium.Color
  if (!hex) {
    base = new Cesium.Color(b, b, b, opacity)   // 无叠加色：纯亮度控制
  } else {
    try {
      const c = Cesium.Color.fromCssColorString(hex)
      base = new Cesium.Color(c.red * b, c.green * b, c.blue * b, opacity)
    } catch {
      base = new Cesium.Color(b, b, b, opacity)
    }
  }
  return base
}

function cesiumColorBlendMode(mode?: string): Cesium.ColorBlendMode {
  if (mode === 'mix')     return Cesium.ColorBlendMode.MIX
  if (mode === 'replace') return Cesium.ColorBlendMode.REPLACE
  return Cesium.ColorBlendMode.HIGHLIGHT
}

// 组件级颜色覆盖：comp.color 优先，否则 fallback 到对象级 resolvedStyle
function compColor(
  compColorHex: string | undefined,
  resolvedStyle: Style | undefined,
  alpha = 1.0
): Cesium.Color {
  if (compColorHex)
    return Cesium.Color.fromCssColorString(compColorHex).withAlpha(alpha)
  return resolveColor(resolvedStyle, alpha)
}

function createComponent(
  viewer: Cesium.Viewer,
  comp: Component,
  transform: Transform,
  resolvedStyle: Style | undefined,
  componentProps: ComponentProps,
  entityIdPrefix: string
) {
  const lon = transform.lon ?? 0
  const lat = transform.lat ?? 0

  switch (comp.type) {

    case 'circle': {
      const id      = `${entityIdPrefix}:circle`
      const opacity = comp.opacity ?? resolvedStyle?.opacity ?? 1.0
      const color   = compColor(comp.color, resolvedStyle, opacity)
      const fillOp  = comp.fillOpacity ?? 0.35
      const state: CircleState = { lon, lat, radius: componentProps.radius ?? comp.radius, color, opacity: fillOp }
      stateMap.set(id, state)
      viewer.entities.add({
        id,
        position: new Cesium.CallbackPositionProperty(() =>
          Cesium.Cartesian3.fromDegrees(state.lon, state.lat), false),
        ellipse: {
          height: 0,
          semiMajorAxis: new Cesium.CallbackProperty(() => state.radius, false),
          semiMinorAxis: new Cesium.CallbackProperty(() => state.radius, false),
          material: new Cesium.ColorMaterialProperty(
            new Cesium.CallbackProperty(() => state.color.withAlpha(state.opacity), false)
          ),
          outline: true,
          outlineColor: new Cesium.CallbackProperty(() => state.color.withAlpha(1), false),
          outlineWidth: 2,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        }
      })
      break
    }

    case 'rings': {
      const color = compColor(comp.color, resolvedStyle)
      comp.radii.forEach((r, i) => {
        const id = `${entityIdPrefix}:ring:${i}`
        const state: RingState = { lon, lat, radius: r, color }
        stateMap.set(id, state)
        viewer.entities.add({
          id,
          position: new Cesium.CallbackPositionProperty(() =>
            Cesium.Cartesian3.fromDegrees(state.lon, state.lat), false),
          ellipse: {
            height: 0,
            semiMajorAxis: new Cesium.CallbackProperty(() => state.radius, false),
            semiMinorAxis: new Cesium.CallbackProperty(() => state.radius, false),
            material: Cesium.Color.TRANSPARENT,
            outline: true,
            outlineColor: new Cesium.CallbackProperty(() => state.color, false),
            outlineWidth: 2,
            heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          }
        })
      })
      break
    }

    case 'polygon': {
      const anchor = { lon, lat }
      const pts = (comp.shape && comp.shape !== 'custom')
        ? buildShapePoints(comp, anchor)
        : (componentProps.points ?? comp.points ?? [])
      if (pts.length < 3) break
      const id       = `${entityIdPrefix}:polygon`
      const fillColor   = comp.fillColor
        ? Cesium.Color.fromCssColorString(comp.fillColor)
        : resolveColor(resolvedStyle)
      const strokeColor = comp.strokeColor
        ? Cesium.Color.fromCssColorString(comp.strokeColor)
        : fillColor
      const fillOp   = comp.fillOpacity ?? 0.4
      const state: PolygonState = { pts: [...pts], color: fillColor, opacity: fillOp }
      ;(state as any).strokeColor = strokeColor
      stateMap.set(id, state)
      viewer.entities.add({
        id,
        polygon: {
          hierarchy: new Cesium.CallbackProperty(() =>
            new Cesium.PolygonHierarchy(
              Cesium.Cartesian3.fromDegreesArray(state.pts.flatMap(p => [p.lon, p.lat]))
            ), false),
          material: new Cesium.ColorMaterialProperty(
            new Cesium.CallbackProperty(() => state.color.withAlpha(state.opacity), false)
          ),
          outline: true,
          outlineColor: new Cesium.CallbackProperty(() => (state as any).strokeColor, false),
          outlineWidth: comp.strokeWidth ?? 1,
          clampToGround: true,
        } as any
      })
      break
    }

    case 'line': {
      const rawPts = componentProps.points ?? comp.points ?? []
      const progressPts = componentProps.drawProgress !== undefined
        ? getPointsUpToProgress(rawPts, componentProps.drawProgress)
        : rawPts
      const pts = buildInterpolatedLinePoints(progressPts, comp.interpolation ?? 'linear', {
        tension: comp.tension,
        iterations: comp.iterations,
      })
      if (pts.length < 2) break
      const id    = `${entityIdPrefix}:line`
      const color = compColor(comp.color, resolvedStyle)
      const matKey = lineMaterialKey(comp)
      const state: LineState = {
        pts: [...pts],
        width: componentProps.width ?? comp.width ?? 2,
        color,
        outlineColor:  matKey === 'outline' ? Cesium.Color.fromCssColorString(comp.outlineColor ?? '#000000') : undefined,
        outlineWidth:  matKey === 'outline' ? (comp.outlineWidth ?? 4) : undefined,
        materialKey: matKey,
      }
      stateMap.set(id, state)

      const posCallback = new Cesium.CallbackProperty(() =>
        Cesium.Cartesian3.fromDegreesArray(state.pts.flatMap(p => [p.lon, p.lat])), false)

      // glow / outline / flow 不支持 clampToGround，用 height=0 非贴地模式
      const nonClampPositions = new Cesium.CallbackProperty(() =>
        Cesium.Cartesian3.fromDegreesArrayHeights(state.pts.flatMap(p => [p.lon, p.lat, 0])), false)

      if (matKey === 'flow') {
        viewer.entities.add({
          id,
          polyline: {
            positions: nonClampPositions,
            width: new Cesium.CallbackProperty(() => state.width, false),
            material: lineMaterial(comp, state),
            clampToGround: false,
          }
        })
      } else if (matKey === 'outline') {
        viewer.entities.add({
          id,
          polyline: {
            positions: nonClampPositions,
            width: new Cesium.CallbackProperty(() => state.width, false),
            material: new Cesium.PolylineOutlineMaterialProperty({
              color: new Cesium.CallbackProperty(() => state.color, false),
              outlineColor: new Cesium.CallbackProperty(() => state.outlineColor ?? Cesium.Color.BLACK, false),
              outlineWidth: new Cesium.CallbackProperty(() => state.outlineWidth ?? 4, false),
            }),
            clampToGround: false,
          }
        })
      } else {
        viewer.entities.add({
          id,
          polyline: {
            positions: posCallback,
            width: new Cesium.CallbackProperty(() => state.width, false),
            material: lineMaterial(comp, state),
            clampToGround: true,
          }
        })
      }
      break
    }

    case 'label': {
      const id         = `${entityIdPrefix}:label`
      const symbolChar = comp.symbol
      const isSymbol   = !!symbolChar
      const labelColor = comp.color
        ? Cesium.Color.fromCssColorString(comp.color)
        : Cesium.Color.WHITE
      const outlineWidth = Math.max(comp.outlineWidth ?? (isSymbol ? 2 : 0), 0)
      const fontWeight   = comp.fontWeight ?? (isSymbol ? 700 : 400)
      const fontSize     = componentProps.fontSize ?? comp.fontSize ?? (isSymbol ? 30 : 14)
      const state: LabelState = {
        lon,
        lat,
        height: transform.height ?? 0,
        text: isSymbol ? symbolChar! : (componentProps.labelText ?? comp.text),
        color: labelColor,
        outlineColor: Cesium.Color.fromCssColorString(comp.outlineColor ?? '#111111'),
        outlineWidth,
        font: `${fontWeight} ${fontSize}px sans-serif`,
        visibilityMode: comp.visibilityMode ?? 'fixed',
        nearDistance: comp.nearDistance ?? 50000,
        farDistance:  comp.farDistance  ?? 650000,
        farScale:     comp.farScale     ?? 0.45,
        fadeOut:      comp.fadeOut      ?? false,
        pixelOffsetX: comp.offset?.x ?? 0,
        pixelOffsetY: comp.offset?.y ?? 0,
      }
      stateMap.set(id, state)
      viewer.entities.add({
        id,
        position: new Cesium.CallbackPositionProperty(() =>
          Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.height), false),
        label: {
          text: new Cesium.CallbackProperty(() => state.text, false),
          font: new Cesium.CallbackProperty(() => state.font, false),
          fillColor: new Cesium.CallbackProperty(() => state.color, false),
          outlineColor: new Cesium.CallbackProperty(() => state.outlineColor, false),
          outlineWidth: new Cesium.CallbackProperty(() => state.outlineWidth, false),
          style: new Cesium.CallbackProperty(() =>
            state.outlineWidth > 0 ? Cesium.LabelStyle.FILL_AND_OUTLINE : Cesium.LabelStyle.FILL, false) as any,
          pixelOffset: new Cesium.CallbackProperty(() => new Cesium.Cartesian2(state.pixelOffsetX, state.pixelOffsetY), false),
          verticalOrigin: Cesium.VerticalOrigin.CENTER,
          horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          showBackground: comp.background ?? false,
          backgroundColor: new Cesium.Color(0, 0, 0, 0.5),
          scaleByDistance: new Cesium.CallbackProperty(() => {
            if (state.visibilityMode === 'fixed' || state.visibilityMode === 'hide') return new Cesium.NearFarScalar(0, 1, 1e15, 1)
            return new Cesium.NearFarScalar(state.nearDistance, 1.0, state.farDistance, state.farScale)
          }, false) as any,
          translucencyByDistance: new Cesium.CallbackProperty(() => {
            if (state.visibilityMode === 'hide')  return new Cesium.NearFarScalar(state.nearDistance, 1.0, state.farDistance, 0.0)
            if (!state.fadeOut) return new Cesium.NearFarScalar(0, 1, 1e15, 1)
            return new Cesium.NearFarScalar(state.farDistance, 1.0, state.farDistance * 1.3, 0.0)
          }, false) as any,
        }
      })
      break
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    case 'symbol' as any: {
      // backward compat: legacy symbol component type in existing project data
      const c = comp as any
      const id = `${entityIdPrefix}:symbol`
      const labelColor = c.color ? Cesium.Color.fromCssColorString(c.color) : resolveColor(resolvedStyle)
      const outlineColor = c.outlineColor ? Cesium.Color.fromCssColorString(c.outlineColor) : Cesium.Color.BLACK
      const state: LabelState = {
        lon,
        lat,
        height: transform.height ?? 0,
        text: componentProps.text ?? c.symbol,
        color: labelColor,
        outlineColor,
        outlineWidth: c.outlineWidth ?? 2,
        font: `${c.fontWeight ?? 700} ${componentProps.fontSize ?? c.fontSize ?? 30}px sans-serif`,
        visibilityMode: c.visibilityMode ?? 'fixed',
        nearDistance: c.nearDistance ?? 50000,
        farDistance:  c.farDistance  ?? 650000,
        farScale:     c.farScale     ?? 0.45,
        fadeOut:      c.fadeOut      ?? false,
        pixelOffsetX: c.offset?.x   ?? 0,
        pixelOffsetY: c.offset?.y   ?? 0,
      }
      stateMap.set(id, state)
      viewer.entities.add({
        id,
        position: new Cesium.CallbackPositionProperty(() =>
          Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.height), false),
        label: {
          text: new Cesium.CallbackProperty(() => state.text, false),
          font: new Cesium.CallbackProperty(() => state.font, false),
          fillColor: new Cesium.CallbackProperty(() => state.color, false),
          outlineColor: new Cesium.CallbackProperty(() => state.outlineColor, false),
          outlineWidth: new Cesium.CallbackProperty(() => state.outlineWidth, false),
          style: new Cesium.CallbackProperty(() =>
            state.outlineWidth > 0 ? Cesium.LabelStyle.FILL_AND_OUTLINE : Cesium.LabelStyle.FILL, false) as any,
          pixelOffset: new Cesium.CallbackProperty(() => new Cesium.Cartesian2(state.pixelOffsetX, state.pixelOffsetY), false),
          verticalOrigin: Cesium.VerticalOrigin.CENTER,
          horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          showBackground: c.background ?? false,
          backgroundColor: c.backgroundColor
            ? Cesium.Color.fromCssColorString(c.backgroundColor).withAlpha(0.55)
            : new Cesium.Color(0, 0, 0, 0.5),
          scaleByDistance: new Cesium.CallbackProperty(() => {
            if (state.visibilityMode === 'fixed' || state.visibilityMode === 'hide') return new Cesium.NearFarScalar(0, 1, 1e15, 1)
            return new Cesium.NearFarScalar(state.nearDistance, 1.0, state.farDistance, state.farScale)
          }, false) as any,
          translucencyByDistance: new Cesium.CallbackProperty(() => {
            if (state.visibilityMode === 'hide')  return new Cesium.NearFarScalar(state.nearDistance, 1.0, state.farDistance, 0.0)
            if (!state.fadeOut) return new Cesium.NearFarScalar(0, 1, 1e15, 1)
            return new Cesium.NearFarScalar(state.farDistance, 1.0, state.farDistance * 1.3, 0.0)
          }, false) as any,
        }
      })
      break
    }

    case 'railway': {
      if (!comp.points?.length || comp.points.length < 2) break
      const pts = buildInterpolatedLinePoints(comp.points, comp.interpolation ?? 'linear', {
        tension: comp.tension,
        iterations: comp.iterations,
      })
      const id    = `${entityIdPrefix}:railway`
      const color = compColor(comp.color, resolvedStyle)
      const coreColor = Cesium.Color.fromCssColorString(comp.secondaryColor ?? '#f5f5f5')
      const outlineColor = Cesium.Color.fromCssColorString(comp.outlineColor ?? '#111111')
      const railPattern = (comp.railPattern ?? 'alternating') as RailState['railPattern']
      const railCoreWidth = Math.max(comp.width ?? 2.5, 2.25)
      const outlineStroke = Math.max(comp.outlineWidth ?? 1.25, 0)
      const outerWidth = Math.max(railCoreWidth + outlineStroke * 2, railCoreWidth)
      const patternWidth = Math.max(
        Math.min(comp.railAlternatingWidth ?? Math.max(railCoreWidth - 0.15, railCoreWidth * 0.96), railCoreWidth),
        1.25
      )
      const state: RailState = {
        pts,
        width: outerWidth,
        color: outlineColor,
        secondaryColor: coreColor,
        outlineColor,
        outlineWidth: outlineStroke,
        railPattern,
        railAlternatingWidth: patternWidth,
        railAlternatingLength: comp.railAlternatingLength ?? comp.dashLength ?? 18,
        sleeperColor: Cesium.Color.fromCssColorString(comp.sleeperColor ?? comp.color ?? '#111111'),
        sleeperWidth: comp.sleeperWidth ?? 2.2,
        sleeperLength: comp.sleeperLength ?? 18,
        railGauge: comp.railGauge ?? comp.sleeperLength ?? 18,
        patternLength: comp.patternLength ?? comp.dashLength ?? 18,
      }
      stateMap.set(id, state)
      if (state.railPattern !== 'double') {
        viewer.entities.add({
          id,
          polyline: {
            positions: new Cesium.CallbackProperty(() =>
              Cesium.Cartesian3.fromDegreesArray(state.pts.flatMap(p => [p.lon, p.lat])), false),
            width: new Cesium.CallbackProperty(() => state.width, false),
            material: new Cesium.ColorMaterialProperty(new Cesium.CallbackProperty(() => state.color, false)),
            clampToGround: true,
          }
        })
        viewer.entities.add({
          id: `${id}:core`,
          polyline: {
            positions: new Cesium.CallbackProperty(() =>
              Cesium.Cartesian3.fromDegreesArray(state.pts.flatMap(p => [p.lon, p.lat])), false),
            width: new Cesium.CallbackProperty(() => Math.max(state.width - state.outlineWidth * 2, 2.25), false),
            material: new Cesium.ColorMaterialProperty(new Cesium.CallbackProperty(() => state.secondaryColor, false)),
            clampToGround: true,
            zIndex: 1,
          }
        })
      }
      if (state.railPattern === 'alternating') {
        const blackSegments = sampleAlternatingPolylineSegments(state.pts, state.railAlternatingLength * 220)
        blackSegments.forEach((segment, segmentIndex) => {
          viewer.entities.add({
            id: `${id}:pattern:${segmentIndex}`,
            polyline: {
              positions: Cesium.Cartesian3.fromDegreesArray(segment.flatMap(p => [p.lon, p.lat])),
              width: new Cesium.CallbackProperty(() => state.railAlternatingWidth, false),
              material: new Cesium.ColorMaterialProperty(new Cesium.CallbackProperty(() => color, false)),
              clampToGround: true,
              zIndex: 2,
            }
          })
        })
      } else if (state.railPattern === 'solid') {
        viewer.entities.add({
          id: `${id}:pattern`,
          polyline: {
            positions: new Cesium.CallbackProperty(() =>
              Cesium.Cartesian3.fromDegreesArray(state.pts.flatMap(p => [p.lon, p.lat])), false),
            width: new Cesium.CallbackProperty(() => state.railAlternatingWidth, false),
            material: new Cesium.ColorMaterialProperty(color),
            clampToGround: true,
            zIndex: 2,
          }
        })
      } else if (state.railPattern === 'double') {
        // 双轨枕木：两条平行轨 + 枕木横条
        const gaugeMeters  = Math.max(250, state.railGauge * 180)
        const spacingMeters = Math.max(250, state.patternLength * 180)
        const sleeperLengthMeters = Math.max(gaugeMeters, state.sleeperLength * 180)
        const totalMeters  = state.pts.reduce((sum, p, i) => i === 0 ? 0 : sum + pointDistance(state.pts[i - 1], p), 0)
        const safeSpacing  = Math.max(spacingMeters, totalMeters / 500)
        viewer.entities.add({
          id: `${id}:double:left`,
          polyline: {
            positions: new Cesium.CallbackProperty(() => {
              const leftRail = sampleOffsetPolyline(state.pts, -Math.max(250, state.railGauge * 180) / 2)
              return Cesium.Cartesian3.fromDegreesArray(leftRail.flatMap(p => [p.lon, p.lat]))
            }, false),
            width: new Cesium.CallbackProperty(() => Math.max(state.width - state.outlineWidth * 2, 1.8), false),
            material: new Cesium.ColorMaterialProperty(new Cesium.CallbackProperty(() => state.color, false)),
            clampToGround: true,
            zIndex: 2,
          }
        })
        viewer.entities.add({
          id: `${id}:double:right`,
          polyline: {
            positions: new Cesium.CallbackProperty(() => {
              const rightRail = sampleOffsetPolyline(state.pts, Math.max(250, state.railGauge * 180) / 2)
              return Cesium.Cartesian3.fromDegreesArray(rightRail.flatMap(p => [p.lon, p.lat]))
            }, false),
            width: new Cesium.CallbackProperty(() => Math.max(state.width - state.outlineWidth * 2, 1.8), false),
            material: new Cesium.ColorMaterialProperty(new Cesium.CallbackProperty(() => state.color, false)),
            clampToGround: true,
            zIndex: 2,
          }
        })
        const sleepers = samplePerpendicularMarks(state.pts, safeSpacing, sleeperLengthMeters).slice(0, 500)
        sleepers.forEach((sleeper, sleeperIndex) => {
          viewer.entities.add({
            id: `${id}:double:sleeper:${sleeperIndex}`,
            polyline: {
              positions: Cesium.Cartesian3.fromDegreesArray([
                sleeper.start.lon, sleeper.start.lat,
                sleeper.end.lon, sleeper.end.lat,
              ]),
              width: new Cesium.CallbackProperty(() => Math.max(state.sleeperWidth, 0.2), false),
              material: new Cesium.ColorMaterialProperty(new Cesium.CallbackProperty(() => state.sleeperColor, false)),
              clampToGround: true,
              zIndex: 1,
            }
          })
        })
      } else {
        const sleeperSpacingMeters = Math.max(250, state.patternLength * 180)
        const sleeperLengthMeters = Math.max(250, state.sleeperLength * 180)
        const totalRailMeters = state.pts.reduce((sum, p, i) => i === 0 ? 0 : sum + pointDistance(state.pts[i - 1], p), 0)
        const safeSleeperSpacing = Math.max(sleeperSpacingMeters, totalRailMeters / 500)
        const sleepers = samplePerpendicularMarks(state.pts, safeSleeperSpacing, sleeperLengthMeters).slice(0, 500)
        sleepers.forEach((sleeper, sleeperIndex) => {
          viewer.entities.add({
            id: `${id}:sleeper:${sleeperIndex}`,
            polyline: {
              positions: Cesium.Cartesian3.fromDegreesArray([
                sleeper.start.lon, sleeper.start.lat,
                sleeper.end.lon, sleeper.end.lat,
              ]),
              width: new Cesium.CallbackProperty(() => Math.max(state.sleeperWidth, 0.2), false),
              material: new Cesium.ColorMaterialProperty(new Cesium.CallbackProperty(() => state.sleeperColor, false)),
              clampToGround: true,
              zIndex: 2,
            }
          })
        })
      }
      break
    }

    case 'blockade': {
      if (!comp.points?.length || comp.points.length < 2) break
      const pts = buildInterpolatedLinePoints(comp.points, comp.interpolation ?? 'linear', {
        tension: comp.tension,
        iterations: comp.iterations,
      })
      const id    = `${entityIdPrefix}:blockade`
      const color = compColor(comp.color, resolvedStyle)
      const state: LineState = { pts, width: comp.width ?? 2, color }
      stateMap.set(id, state)
      if ((comp.blockadePattern ?? 'half-sleeper') === 'dash') {
        viewer.entities.add({
          id,
          polyline: {
            positions: new Cesium.CallbackProperty(() =>
              Cesium.Cartesian3.fromDegreesArray(state.pts.flatMap(p => [p.lon, p.lat])), false),
            width: new Cesium.CallbackProperty(() => state.width, false),
            material: new Cesium.PolylineDashMaterialProperty({
              color: new Cesium.CallbackProperty(() => state.color, false),
              dashLength: 16,
              dashPattern: 0b1111000011110000,
            }),
            clampToGround: true,
          }
        })
        break
      }
      const outlineWidth = Math.max(comp.outlineWidth ?? 0, 0)
      if (outlineWidth > 0) {
        viewer.entities.add({
          id: `${id}:outline`,
          polyline: {
            positions: new Cesium.CallbackProperty(() =>
              Cesium.Cartesian3.fromDegreesArray(state.pts.flatMap(p => [p.lon, p.lat])), false),
            width: new Cesium.CallbackProperty(() => state.width + outlineWidth * 2, false),
            material: new Cesium.ColorMaterialProperty(Cesium.Color.fromCssColorString(comp.outlineColor ?? '#111111')),
            clampToGround: true,
          }
        })
      }
      viewer.entities.add({
        id,
        polyline: {
          positions: new Cesium.CallbackProperty(() =>
            Cesium.Cartesian3.fromDegreesArray(state.pts.flatMap(p => [p.lon, p.lat])), false),
          width: new Cesium.CallbackProperty(() => state.width, false),
          material: new Cesium.ColorMaterialProperty(new Cesium.CallbackProperty(() => state.color, false)),
          clampToGround: true,
        }
      })
      const markSpacingMeters = Math.max(120, (comp.patternLength ?? 8) * 120)
      const markLengthMeters = Math.max(180, (comp.sleeperLength ?? 12) * 180)
      const markColor = Cesium.Color.fromCssColorString(comp.sleeperColor ?? comp.color ?? resolvedStyle?.color ?? '#111111')
      const marks = samplePerpendicularMarks(state.pts, markSpacingMeters, markLengthMeters, {
        mode: 'one-sided',
        side: comp.blockadeSide ?? 'right',
      })
      marks.forEach((mark, markIndex) => {
        const markId = `${id}:mark:${markIndex}`
        const markState: MarkState = {
          start: mark.start,
          end: mark.end,
          width: comp.sleeperWidth ?? 2.2,
          color: markColor,
        }
        stateMap.set(markId, markState)
        viewer.entities.add({
          id: markId,
          polyline: {
            positions: new Cesium.CallbackProperty(() =>
              Cesium.Cartesian3.fromDegreesArray([
                markState.start.lon, markState.start.lat,
                markState.end.lon, markState.end.lat,
              ]), false),
            width: new Cesium.CallbackProperty(() => Math.max(markState.width, 0.2), false),
            material: new Cesium.ColorMaterialProperty(new Cesium.CallbackProperty(() => markState.color, false)),
            clampToGround: true,
            zIndex: 2,
          }
        })
      })
      break
    }

    case 'icon': {
      if (!comp.assetId) break
      const id = `${entityIdPrefix}:icon`
      const initColor = iconColor(comp, resolvedStyle)
      const state: BillboardState = { lon, lat, height: transform.height ?? 0, color: initColor }
      stateMap.set(id, state)
      viewer.entities.add({
        id,
        position: new Cesium.CallbackPositionProperty(() =>
          Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.height), false),
        billboard: {
          image: `/api/assets/${comp.assetId}/file`,
          width:  comp.width  ?? 32,
          height: comp.height ?? 32,
          color: new Cesium.CallbackProperty(() => state.color, false) as any,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          verticalOrigin: Cesium.VerticalOrigin.CENTER,
          horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
        }
      })
      break
    }

    case 'model': {
      if (!comp.assetId) break
      const id = `${entityIdPrefix}:model`

      // 叠加资产校准：asset 库的校准是"基准"，场景对象的设置是"追加"
      const cal = assetCalibrationMap.get(comp.assetId)
      const assetScale = cal?.scale ?? 1
      const initScale  = assetScale * (comp.scale ?? 1) * (transform.scale ?? 1)

      // 合并旋转（度数相加）和偏移
      // 注意：asset.offsetY 是 GLTF Y-up 方向（垂直），映射到 Cesium ENU 的 offsetZ（Up=Z）
      const blendedComp = cal ? {
        ...comp,
        rotationX: (comp.rotationX ?? 0) + cal.rotationX,
        rotationY: (comp.rotationY ?? 0) + cal.rotationY,
        rotationZ: (comp.rotationZ ?? 0) + cal.rotationZ,
        offsetX:   (comp.offsetX   ?? 0) + cal.offsetX,
        offsetY:   (comp.offsetY   ?? 0) + cal.offsetZ,   // ENU Y = North
        offsetZ:   (comp.offsetZ   ?? 0) + cal.offsetY,   // ENU Z = Up ← asset offsetY 垂直抬升
      } : comp

      const placed = resolveModelPlacement(lon, lat, transform.height ?? 0, transform, blendedComp)
      const initColor = modelColor(comp, resolvedStyle)
      const state: ModelState = {
        lon: placed.lon,
        lat: placed.lat,
        height: placed.height,
        scale: initScale,
        orientation: placed.orientation,
        color: initColor,
      }
      stateMap.set(id, state)
      const blendMode = cesiumColorBlendMode(comp.colorBlendMode)
      viewer.entities.add({
        id,
        position: new Cesium.CallbackPositionProperty(() =>
          Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.height), false),
        orientation: new Cesium.CallbackProperty(() => state.orientation, false),
        model: {
          uri: `/api/assets/${comp.assetId}/file`,
          scale: new Cesium.CallbackProperty(() => state.scale, false) as any,
          minimumPixelSize: 32,
          color: new Cesium.CallbackProperty(() => state.color, false) as any,
          colorBlendMode: blendMode,
          colorBlendAmount: comp.colorBlendAmount ?? 0.5,
        }
      })
      break
    }

    case 'tactical': {
      createTacticalComponent(viewer, comp, transform, resolvedStyle, componentProps, entityIdPrefix)
      break
    }

    case 'effect': {
      const state: EffectState = {
        lon,
        lat,
        height: transform.height ?? 0,
        radius: comp.radius ?? (comp.effectType === 'radar' ? 100000 : comp.effectType === 'grid' ? 40000 : 20000),
        color: effectColor(comp.color, resolvedStyle),
        speed: Math.max(0.05, comp.speed ?? (comp.effectType === 'radar' ? 0.24 : 0.36)),
        intensity: Math.max(0.05, Math.min(2, comp.intensity ?? 1)),
        ringCount: Math.max(1, Math.min(6, Math.round(comp.ringCount ?? (comp.effectType === 'pulse' ? 3 : 4)))),
        sweepAngle: Math.max(8, Math.min(170, comp.sweepAngle ?? 70)),
        startedAt: performance.now(),
      }
      stateMap.set(`${entityIdPrefix}:effect`, state)
      if (comp.effectType === 'pulse') {
        createPulseEffect(viewer, entityIdPrefix, state)
      } else if (comp.effectType === 'radar') {
        createRadarEffect(viewer, entityIdPrefix, state)
      } else if (comp.effectType === 'grid') {
        createGridEffect(viewer, entityIdPrefix, state)
      }
      break
    }

    case 'media': {
      // screen-space media is rendered by editor output overlay layers, not Cesium.
      break
    }

    case 'screen-label': {
      // screen-space text is rendered by editor output overlay layers, not Cesium.
      break
    }

    default: break
  }
}

type GeoPoint = { lon: number; lat: number }

function metersBetween(a: GeoPoint, b: GeoPoint): number {
  return Cesium.Cartesian3.distance(
    Cesium.Cartesian3.fromDegrees(a.lon, a.lat, 0),
    Cesium.Cartesian3.fromDegrees(b.lon, b.lat, 0)
  )
}

// 根据 PolygonComponent 的 shape 参数生成点集（以 anchor 为中心）
function buildShapePoints(
  comp: import('../types/project').PolygonComponent,
  anchor: GeoPoint
): GeoPoint[] {
  const shape    = comp.shape ?? 'custom'
  const size     = comp.size  ?? 60000
  const depth    = comp.depth ?? 30000
  const topRatio = Math.max(0.05, Math.min(0.95, comp.topRatio ?? 0.5))
  const headingRad = Cesium.Math.toRadians(comp.heading ?? 0)
  const rE =  Math.cos(headingRad)
  const rN = -Math.sin(headingRad)
  const fE =  Math.sin(headingRad)
  const fN =  Math.cos(headingRad)
  const hw = size / 2   // half width
  const origin = offsetMeters(
    anchor,
    rE * (comp.offsetX ?? 0) + fE * (comp.offsetY ?? 0),
    rN * (comp.offsetX ?? 0) + fN * (comp.offsetY ?? 0)
  )

  if (shape === 'trapezoid') {
    const topHW  = hw * topRatio
    const centroidFromFront = depth * (1 + 2 * topRatio) / (3 * (1 + topRatio))
    const front = offsetMeters(origin, fE * centroidFromFront, fN * centroidFromFront)
    const rear = offsetMeters(origin, -fE * (depth - centroidFromFront), -fN * (depth - centroidFromFront))
    return [
      offsetMeters(front, -rE * hw,    -rN * hw),
      offsetMeters(front,  rE * hw,     rN * hw),
      offsetMeters(rear,   rE * topHW,  rN * topHW),
      offsetMeters(rear,  -rE * topHW, -rN * topHW),
    ]
  }
  if (shape === 'triangle') {
    const front = offsetMeters(origin, fE * depth * 2 / 3, fN * depth * 2 / 3)
    const rear = offsetMeters(origin, -fE * depth / 3, -fN * depth / 3)
    return [
      offsetMeters(rear, -rE * hw, -rN * hw),
      offsetMeters(rear,  rE * hw,  rN * hw),
      front,
    ]
  }
  if (shape === 'rectangle') {
    const front = offsetMeters(origin,  fE * depth / 2,  fN * depth / 2)
    const rear  = offsetMeters(origin, -fE * depth / 2, -fN * depth / 2)
    return [
      offsetMeters(front, -rE * hw, -rN * hw),
      offsetMeters(front,  rE * hw,  rN * hw),
      offsetMeters(rear,   rE * hw,  rN * hw),
      offsetMeters(rear,  -rE * hw, -rN * hw),
    ]
  }
  return comp.points  // custom
}

function offsetMeters(origin: GeoPoint, eastMeters: number, northMeters: number): GeoPoint {
  const latRad = Cesium.Math.toRadians(origin.lat)
  const dLat = northMeters / 111320
  const dLon = eastMeters / Math.max(111320 * Math.cos(latRad), 1e-6)
  return { lon: origin.lon + dLon, lat: origin.lat + dLat }
}

function headingBetween(a: GeoPoint, b: GeoPoint): number {
  return Cesium.Math.toDegrees(Math.atan2(b.lon - a.lon, b.lat - a.lat))
}

function offsetByHeading(origin: GeoPoint, headingDeg: number, rightMeters: number, forwardMeters = 0): GeoPoint {
  const h = Cesium.Math.toRadians(headingDeg)
  const east  =  Math.cos(h) * rightMeters   + Math.sin(h) * forwardMeters
  const north = -Math.sin(h) * rightMeters   + Math.cos(h) * forwardMeters
  return offsetMeters(origin, east, north)
}

function totalPolylineLength(pts: GeoPoint[]): number {
  let total = 0
  for (let i = 1; i < pts.length; i++) total += metersBetween(pts[i - 1], pts[i])
  return total
}

function pointAtDistance(pts: GeoPoint[], distance: number): GeoPoint {
  let remaining = Math.max(0, distance)
  for (let i = 1; i < pts.length; i++) {
    const segLen = metersBetween(pts[i - 1], pts[i])
    if (remaining <= segLen || i === pts.length - 1) {
      const t = segLen <= 1e-6 ? 0 : Math.min(1, remaining / segLen)
      return { lon: pts[i-1].lon + (pts[i].lon - pts[i-1].lon) * t, lat: pts[i-1].lat + (pts[i].lat - pts[i-1].lat) * t }
    }
    remaining -= segLen
  }
  return pts[pts.length - 1]
}

function tangentAtDistance(pts: GeoPoint[], distance: number): number {
  let remaining = Math.max(0, distance)
  for (let i = 1; i < pts.length; i++) {
    const segLen = metersBetween(pts[i - 1], pts[i])
    if (remaining <= segLen || i === pts.length - 1) return headingBetween(pts[i - 1], pts[i])
    remaining -= segLen
  }
  return headingBetween(pts[pts.length - 2], pts[pts.length - 1])
}

// Catmull-Rom 平滑（简化版，用于趋势箭头路径）
function smoothPoints(pts: GeoPoint[], samples = 18): GeoPoint[] {
  if (pts.length < 3) return pts
  const result: GeoPoint[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(pts.length - 1, i + 2)]
    for (let s = 0; s < samples; s++) {
      const t = s / samples
      const t2 = t * t, t3 = t2 * t
      const lon = 0.5 * ((2*p1.lon) + (-p0.lon+p2.lon)*t + (2*p0.lon-5*p1.lon+4*p2.lon-p3.lon)*t2 + (-p0.lon+3*p1.lon-3*p2.lon+p3.lon)*t3)
      const lat = 0.5 * ((2*p1.lat) + (-p0.lat+p2.lat)*t + (2*p0.lat-5*p1.lat+4*p2.lat-p3.lat)*t2 + (-p0.lat+3*p1.lat-3*p2.lat+p3.lat)*t3)
      result.push({ lon, lat })
    }
  }
  result.push(pts[pts.length - 1])
  return result
}

function trendWidthAt(t: number, tailWidth: number, neckWidth: number): number {
  const eased = 1 - Math.pow(Math.max(0, Math.min(1, t)), 0.72)
  return neckWidth + (tailWidth - neckWidth) * eased
}

type TrendBand = { polygon: GeoPoint[]; alpha: number }

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function smoothstep(t: number): number {
  const x = clampNumber(t, 0, 1)
  return x * x * (3 - 2 * x)
}

function buildTrendArrowGeometry(
  pts: GeoPoint[],
  overrides?: { sizeScale?: number; tailWidth?: number; headWidth?: number; headLength?: number }
) {
  const smooth = smoothPoints(pts)
  if (smooth.length < 2) return null
  const total = totalPolylineLength(smooth)
  if (total <= 1) return null

  const scale = clampNumber(overrides?.sizeScale ?? 1, 0.2, 4)
  const minWidth = Math.min(8000, total * 0.035)
  const autoTailWidth = clampNumber(total * 0.12 * scale, minWidth, total * 0.34)
  const autoHeadLength = clampNumber(total * 0.20 * scale, total * 0.08, total * 0.42)
  const autoHeadHalfW = clampNumber(autoTailWidth * 0.88, autoTailWidth * 0.55, total * 0.28)

  const tailWidth = clampNumber(overrides?.tailWidth ?? autoTailWidth, minWidth, total * 0.38)
  const headLength = clampNumber(overrides?.headLength ?? autoHeadLength, total * 0.06, total * 0.45)
  const headHalfW = clampNumber(overrides?.headWidth ?? autoHeadHalfW, tailWidth * 0.42, total * 0.32)
  const neckWidth = clampNumber(tailWidth * 0.28, minWidth * 0.6, headHalfW * 0.72)
  const bodyLength = total - headLength

  const headBase = pointAtDistance(smooth, bodyLength)
  const tip      = smooth[smooth.length - 1]
  const heading  = headingBetween(headBase, tip)

  const SECTIONS = 24
  const sections = Array.from({ length: SECTIONS + 1 }, (_, i) => {
    const t = i / SECTIONS
    const d = bodyLength * t
    const w = trendWidthAt(t, tailWidth, neckWidth)
    const center  = pointAtDistance(smooth, d)
    const h       = tangentAtDistance(smooth, d)
    return {
      center,
      left:  offsetByHeading(center, h, -w / 2),
      right: offsetByHeading(center, h,  w / 2),
    }
  })

  const bodyBands: TrendBand[] = []
  for (let i = 0; i < sections.length - 1; i++) {
    const cur  = sections[i]
    const next = sections[i + 1]
    const tMid = (i + 0.5) / (sections.length - 1)
    const alpha = 0.10 + smoothstep(tMid) * 0.55
    bodyBands.push({
      alpha,
      polygon: [cur.left, next.left, next.right, cur.right],
    })
  }

  const neckLeft  = offsetByHeading(headBase, heading, -neckWidth / 2)
  const neckRight = offsetByHeading(headBase, heading,  neckWidth / 2)
  const headLeft  = offsetByHeading(headBase, heading, -headHalfW)
  const headRight = offsetByHeading(headBase, heading,  headHalfW)
  const leftBoundary  = sections.map(s => s.left)
  const rightBoundary = sections.map(s => s.right)

  return {
    bodyBands,
    head:      [neckLeft, headLeft, tip, headRight, neckRight],
    outline:   [...leftBoundary, headLeft, tip, headRight, ...rightBoundary.slice().reverse()],
    center:    pointAtDistance(smooth, total * 0.55),
  }
}

function buildFormationGeometry(anchor: GeoPoint, headingDeg: number, frontWidth: number, depth: number) {
  const h = Cesium.Math.toRadians(headingDeg)
  const rE =  Math.cos(h), rN = -Math.sin(h)   // right vector
  const fE =  Math.sin(h), fN =  Math.cos(h)   // forward vector

  const frontHalfW = frontWidth * 0.38
  const rearHalfW  = frontWidth * 0.62
  const rearCenter = offsetMeters(anchor, -fE * depth, -fN * depth)

  return {
    polygon: [
      offsetMeters(anchor,    -rE * frontHalfW, -rN * frontHalfW),
      offsetMeters(anchor,     rE * frontHalfW,  rN * frontHalfW),
      offsetMeters(rearCenter, rE * rearHalfW,   rN * rearHalfW),
      offsetMeters(rearCenter,-rE * rearHalfW,  -rN * rearHalfW),
    ],
    frontLine: [
      offsetMeters(anchor, -rE * frontHalfW, -rN * frontHalfW),
      offsetMeters(anchor,  rE * frontHalfW,  rN * frontHalfW),
    ],
    labelAnchor: offsetMeters(anchor, -fE * depth * 0.45, -fN * depth * 0.45),
  }
}

// 渲染战术组件（trend / formation）
function createTacticalComponent(
  viewer: Cesium.Viewer,
  comp: import('../types/project').TacticalComponent,
  transform: Transform,
  resolvedStyle: Style | undefined,
  componentProps: ComponentProps,
  prefix: string,
) {
  const colorHex = comp.color ?? resolvedStyle?.color ?? '#e84040'
  const mainColor = (() => { try { return Cesium.Color.fromCssColorString(colorHex) } catch { return Cesium.Color.fromCssColorString('#e84040') } })()
  const outlineColor = (() => { try { return Cesium.Color.fromCssColorString(comp.outlineColor ?? colorHex) } catch { return mainColor } })()
  const outlineWidth = comp.outlineWidth ?? 2

  if (comp.style === 'trend') {
    const pts = componentProps.drawProgress !== undefined
      ? getPointsUpToProgress(comp.points ?? [], componentProps.drawProgress)
      : comp.points
    if (!pts || pts.length < 2) return
    const geo = buildTrendArrowGeometry(pts, {
      sizeScale:  comp.sizeScale,
      tailWidth:  comp.tailWidth,
      headWidth:  comp.headWidth,
      headLength: comp.headLength,
    })
    if (!geo) return

    const nBands = geo.bodyBands.length
    const state: TacticalTrendState = {
      bands: geo.bodyBands,
      head: geo.head,
      outline: geo.outline,
      mainColor,
      outlineColor,
      outlineWidth,
      flow:      componentProps.flow      !== undefined ? !!componentProps.flow      : (comp.flow ?? false),
      flowSpeed: componentProps.flowSpeed !== undefined ? componentProps.flowSpeed    : (comp.flowSpeed ?? 0.6),
    }
    stateMap.set(`${prefix}:trend`, state)

    geo.bodyBands.forEach((band, i) => {
      // tMid: 0 = 尾部，1 = 箭头颈部
      const tMid = (i + 0.5) / nBands
      viewer.entities.add({
        id: `${prefix}:band:${i}`,
        polygon: {
          hierarchy: new Cesium.CallbackProperty(() =>
            new Cesium.PolygonHierarchy(
              Cesium.Cartesian3.fromDegreesArray((state.bands[i]?.polygon ?? band.polygon).flatMap(p => [p.lon, p.lat]))
            ), false),
          material: new Cesium.ColorMaterialProperty(
            new Cesium.CallbackProperty(() => {
              const base = state.bands[i]?.alpha ?? band.alpha
              if (!state.flow) return state.mainColor.withAlpha(base)
              // 单个高斯脉冲从尾向头流动，叠加在暗底上
              const t = performance.now() * 0.001 * state.flowSpeed
              const cyclePos = t % 1.0
              const dist = tMid - cyclePos
              const wrapped = dist - Math.round(dist)
              const pulse = Math.exp(-wrapped * wrapped / 0.04)
              return state.mainColor.withAlpha(Math.min(0.92, base * 0.4 + 0.06 + pulse * 0.80))
            }, false)
          ),
          outline: false,
        }
      })
    })
    viewer.entities.add({
      id: `${prefix}:head`,
      polygon: {
        hierarchy: new Cesium.CallbackProperty(() =>
          new Cesium.PolygonHierarchy(
            Cesium.Cartesian3.fromDegreesArray(state.head.flatMap(p => [p.lon, p.lat]))
          ), false),
        material: new Cesium.ColorMaterialProperty(new Cesium.CallbackProperty(() => {
          if (!state.flow) return state.mainColor.withAlpha(0.86)
          // 头部 tMid=1.05，与身体最后一段 Gaussian 脉冲连续
          const t = performance.now() * 0.001 * state.flowSpeed
          const cyclePos = t % 1.0
          const dist = 1.05 - cyclePos
          const wrapped = dist - Math.round(dist)
          const pulse = Math.exp(-wrapped * wrapped / 0.04)
          return state.mainColor.withAlpha(Math.min(0.96, 0.32 + pulse * 0.80))
        }, false)),
        outline: false,
      }
    })
    viewer.entities.add({
      id: `${prefix}:outline`,
      polyline: {
        positions: new Cesium.CallbackProperty(() =>
          Cesium.Cartesian3.fromDegreesArray(state.outline.flatMap(p => [p.lon, p.lat])), false),
        width: new Cesium.CallbackProperty(() => Math.max(state.outlineWidth * 2.2, 2.8), false),
        material: new Cesium.ColorMaterialProperty(new Cesium.CallbackProperty(() => state.outlineColor, false)),
        clampToGround: true,
      }
    })
  }
}

function removeTacticalEntities(viewer: Cesium.Viewer, prefix: string) {
  viewer.entities.values
    .filter(e => typeof e.id === 'string' && (e.id as string).startsWith(prefix + ':'))
    .map(e => e.id as string)
    .forEach(id => viewer.entities.removeById(id))
}

function removeComponentEntities(viewer: Cesium.Viewer, prefix: string) {
  viewer.entities.values
    .filter(e => typeof e.id === 'string' && (e.id as string).startsWith(prefix + ':'))
    .map(e => e.id as string)
    .forEach(id => viewer.entities.removeById(id))
  for (const key of Array.from(stateMap.keys())) {
    if (key.startsWith(prefix + ':')) stateMap.delete(key)
  }
  renderSignatureMap.delete(prefix)
}

// ─── 单个组件：原地更新（只改 state 对象，不碰 Cesium property） ──

function updateComponent(
  viewer: Cesium.Viewer,
  comp: Component,
  transform: Transform,
  resolvedStyle: Style | undefined,
  componentProps: ComponentProps,
  entityIdPrefix: string
) {
  const lon = transform.lon ?? 0
  const lat = transform.lat ?? 0

  switch (comp.type) {

    case 'circle': {
      const state = stateMap.get(`${entityIdPrefix}:circle`) as CircleState | undefined
      if (!state) return
      const opacity = comp.opacity ?? resolvedStyle?.opacity ?? 1.0
      state.lon     = lon
      state.lat     = lat
      state.radius  = componentProps.radius ?? comp.radius
      state.color   = compColor(comp.color, resolvedStyle, opacity)
      state.opacity = comp.fillOpacity ?? 0.35
      break
    }

    case 'rings': {
      const color = compColor(comp.color, resolvedStyle)
      comp.radii.forEach((r, i) => {
        const state = stateMap.get(`${entityIdPrefix}:ring:${i}`) as RingState | undefined
        if (!state) return
        state.lon    = lon
        state.lat    = lat
        state.radius = r
        state.color  = color
      })
      break
    }

    case 'polygon': {
      const state = stateMap.get(`${entityIdPrefix}:polygon`) as PolygonState | undefined
      if (!state) return
      const anchor = { lon, lat }
      const fillColor = comp.fillColor
        ? Cesium.Color.fromCssColorString(comp.fillColor)
        : resolveColor(resolvedStyle)
      const strokeColor = comp.strokeColor
        ? Cesium.Color.fromCssColorString(comp.strokeColor)
        : fillColor
      state.pts = (comp.shape && comp.shape !== 'custom')
        ? buildShapePoints(comp, anchor)
        : (componentProps.points ?? comp.points ?? [])
      state.color   = fillColor
      state.opacity = comp.fillOpacity ?? 0.4
      ;(state as any).strokeColor = strokeColor
      break
    }

    case 'line': {
      const state = stateMap.get(`${entityIdPrefix}:line`) as LineState | undefined
      if (!state) return
      const rawPts = componentProps.points ?? comp.points ?? []
      const progressPts = componentProps.drawProgress !== undefined
        ? getPointsUpToProgress(rawPts, componentProps.drawProgress)
        : rawPts
      state.pts = buildInterpolatedLinePoints(progressPts, comp.interpolation ?? 'linear', {
        tension: comp.tension,
        iterations: comp.iterations,
      })
      state.width = componentProps.width ?? comp.width ?? 2
      state.color = compColor(comp.color, resolvedStyle)
      if (state.outlineColor !== undefined) {
        state.outlineColor = Cesium.Color.fromCssColorString(comp.outlineColor ?? '#000000')
      }
      if (state.outlineWidth !== undefined) {
        state.outlineWidth = comp.outlineWidth ?? 4
      }
      const nextKey = lineMaterialKey(comp)
      if (state.materialKey !== nextKey) {
        removeComponentEntities(viewer, entityIdPrefix)
        createComponent(viewer, comp, transform, resolvedStyle, componentProps, entityIdPrefix)
        return
      }
      break
    }

    case 'label': {
      const state = stateMap.get(`${entityIdPrefix}:label`) as LabelState | undefined
      if (!state) return
      const symbolChar = comp.symbol
      const isSymbol   = !!symbolChar
      const fontWeight = comp.fontWeight ?? (isSymbol ? 700 : 400)
      const fontSize   = componentProps.fontSize ?? comp.fontSize ?? (isSymbol ? 30 : 14)
      state.lon    = lon
      state.lat    = lat
      state.height = transform.height ?? 0
      state.text   = isSymbol ? symbolChar! : (componentProps.labelText ?? comp.text)
      state.color  = comp.color ? Cesium.Color.fromCssColorString(comp.color) : Cesium.Color.WHITE
      state.outlineColor = Cesium.Color.fromCssColorString(comp.outlineColor ?? '#111111')
      state.outlineWidth = Math.max(comp.outlineWidth ?? (isSymbol ? 2 : 0), 0)
      state.font = `${fontWeight} ${fontSize}px sans-serif`
      state.visibilityMode = comp.visibilityMode ?? 'fixed'
      state.nearDistance   = comp.nearDistance ?? 50000
      state.farDistance    = comp.farDistance  ?? 650000
      state.farScale       = comp.farScale     ?? 0.45
      state.fadeOut        = comp.fadeOut      ?? false
      state.pixelOffsetX   = comp.offset?.x    ?? 0
      state.pixelOffsetY   = comp.offset?.y    ?? 0
      break
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    case 'symbol' as any: {
      // backward compat: legacy symbol component type in existing project data
      const c = comp as any
      const state = stateMap.get(`${entityIdPrefix}:symbol`) as LabelState | undefined
      if (!state) return
      state.lon    = lon
      state.lat    = lat
      state.height = transform.height ?? 0
      state.text   = componentProps.text ?? c.symbol
      state.color  = c.color ? Cesium.Color.fromCssColorString(c.color) : resolveColor(resolvedStyle)
      state.outlineColor = c.outlineColor ? Cesium.Color.fromCssColorString(c.outlineColor) : Cesium.Color.BLACK
      state.outlineWidth = Math.max(c.outlineWidth ?? 2, 0)
      state.font = `${c.fontWeight ?? 700} ${componentProps.fontSize ?? c.fontSize ?? 30}px sans-serif`
      state.visibilityMode = c.visibilityMode ?? 'fixed'
      state.nearDistance   = c.nearDistance   ?? 50000
      state.farDistance    = c.farDistance    ?? 650000
      state.farScale       = c.farScale       ?? 0.45
      state.fadeOut        = c.fadeOut        ?? false
      state.pixelOffsetX   = c.offset?.x     ?? 0
      state.pixelOffsetY   = c.offset?.y     ?? 0
      break
    }

    case 'railway': {
      const state = stateMap.get(`${entityIdPrefix}:railway`) as RailState | undefined
      if (!state) return
      if (!comp.points?.length || comp.points.length < 2) return
      // Pattern segments (alternating) and sleepers (double) are static entities created once;
      // they cannot be patched in place. Always recreate so path/length/color changes take effect.
      removeComponentEntities(viewer, entityIdPrefix)
      createComponent(viewer, comp, transform, resolvedStyle, componentProps, entityIdPrefix)
      renderSignatureMap.set(entityIdPrefix, componentRenderSignature(comp, transform, resolvedStyle, componentProps))
      break
    }

    case 'blockade': {
      const state = stateMap.get(`${entityIdPrefix}:blockade`) as LineState | undefined
      if (!state) return
      if (!comp.points?.length || comp.points.length < 2) return
      state.pts = buildInterpolatedLinePoints(comp.points, comp.interpolation ?? 'linear', {
        tension: comp.tension,
        iterations: comp.iterations,
      })
      state.color = compColor(comp.color, resolvedStyle)
      state.width = comp.width ?? 2

      if ((comp.blockadePattern ?? 'half-sleeper') !== 'dash') {
        const markSpacingMeters = Math.max(120, (comp.patternLength ?? 8) * 120)
        const markLengthMeters = Math.max(180, (comp.sleeperLength ?? 12) * 180)
        const marks = samplePerpendicularMarks(state.pts, markSpacingMeters, markLengthMeters, {
          mode: 'one-sided',
          side: comp.blockadeSide ?? 'right',
        })
        const existingMarkCount = Array.from(stateMap.keys())
          .filter(key => key.startsWith(`${entityIdPrefix}:blockade:mark:`)).length
        if (marks.length > existingMarkCount) {
          removeComponentEntities(viewer, entityIdPrefix)
          createComponent(viewer, comp, transform, resolvedStyle, componentProps, entityIdPrefix)
          return
        }
        const markColor = Cesium.Color.fromCssColorString(comp.sleeperColor ?? comp.color ?? resolvedStyle?.color ?? '#111111')
        for (let i = 0; i < marks.length; i++) {
          const markState = stateMap.get(`${entityIdPrefix}:blockade:mark:${i}`) as MarkState | undefined
          if (!markState) {
            removeComponentEntities(viewer, entityIdPrefix)
            createComponent(viewer, comp, transform, resolvedStyle, componentProps, entityIdPrefix)
            return
          }
          markState.start = marks[i].start
          markState.end = marks[i].end
          markState.width = comp.sleeperWidth ?? 2.2
          markState.color = markColor
          const entity = viewer.entities.getById(`${entityIdPrefix}:blockade:mark:${i}`)
          if (entity) entity.show = true
        }
        for (let i = marks.length; i < 200; i++) {
          const entity = viewer.entities.getById(`${entityIdPrefix}:blockade:mark:${i}`)
          if (entity) entity.show = false
        }
      }
      break
    }

    case 'icon': {
      const state = stateMap.get(`${entityIdPrefix}:icon`) as BillboardState | undefined
      if (!state) return
      state.lon    = lon
      state.lat    = lat
      state.height = transform.height ?? 0
      state.color  = iconColor(comp, resolvedStyle)
      break
    }

    case 'model': {
      const state = stateMap.get(`${entityIdPrefix}:model`) as ModelState | undefined
      if (!state) return
      const calU = assetCalibrationMap.get(comp.assetId)
      const blendedCompU = calU ? {
        ...comp,
        rotationX: (comp.rotationX ?? 0) + calU.rotationX,
        rotationY: (comp.rotationY ?? 0) + calU.rotationY,
        rotationZ: (comp.rotationZ ?? 0) + calU.rotationZ,
        offsetX:   (comp.offsetX   ?? 0) + calU.offsetX,
        offsetY:   (comp.offsetY   ?? 0) + calU.offsetZ,
        offsetZ:   (comp.offsetZ   ?? 0) + calU.offsetY,
      } : comp
      const placed = resolveModelPlacement(lon, lat, transform.height ?? 0, transform, blendedCompU)
      state.lon    = placed.lon
      state.lat    = placed.lat
      state.height = placed.height
      state.scale  = (calU?.scale ?? 1) * (comp.scale ?? 1) * (transform.scale ?? 1)
      state.orientation = placed.orientation
      state.color = modelColor(comp, resolvedStyle)
      break
    }

    case 'tactical': {
      if (comp.style === 'trend') {
        const state = stateMap.get(`${entityIdPrefix}:trend`) as TacticalTrendState | undefined
        const rawPts = componentProps.points ?? comp.points ?? []
        const pts = componentProps.drawProgress !== undefined
          ? getPointsUpToProgress(rawPts, componentProps.drawProgress)
          : rawPts
        if (!pts || pts.length < 2) {
          setEntitiesByPrefix(viewer, entityIdPrefix, false)
          return
        }
        const geo = buildTrendArrowGeometry(pts, {
          sizeScale:  comp.sizeScale,
          tailWidth:  comp.tailWidth,
          headWidth:  comp.headWidth,
          headLength: comp.headLength,
        })
        if (!geo) {
          setEntitiesByPrefix(viewer, entityIdPrefix, false)
          return
        }
        const colorHex = comp.color ?? resolvedStyle?.color ?? '#e84040'
        const mainColor = (() => { try { return Cesium.Color.fromCssColorString(colorHex) } catch { return Cesium.Color.fromCssColorString('#e84040') } })()
        const outlineColor = (() => { try { return Cesium.Color.fromCssColorString(comp.outlineColor ?? colorHex) } catch { return mainColor } })()
        if (!state || geo.bodyBands.length !== state.bands.length) {
          removeComponentEntities(viewer, entityIdPrefix)
          createComponent(viewer, comp, transform, resolvedStyle, componentProps, entityIdPrefix)
          return
        }
        state.bands = geo.bodyBands
        state.head = geo.head
        state.outline = geo.outline
        state.mainColor = mainColor
        state.outlineColor = outlineColor
        state.outlineWidth = comp.outlineWidth ?? 2
        // componentProps.flow 来自关键帧，优先级高于 comp.flow（属性面板）
        state.flow      = componentProps.flow      !== undefined ? !!componentProps.flow      : (comp.flow ?? false)
        state.flowSpeed = componentProps.flowSpeed !== undefined ? componentProps.flowSpeed    : (comp.flowSpeed ?? 0.6)
        setEntitiesByPrefix(viewer, entityIdPrefix, true)
      }
      break
    }

    case 'effect': {
      const state = stateMap.get(`${entityIdPrefix}:effect`) as EffectState | undefined
      if (!state) return
      state.lon = lon
      state.lat = lat
      state.height = transform.height ?? 0
      state.radius = comp.radius ?? (comp.effectType === 'radar' ? 100000 : comp.effectType === 'grid' ? 40000 : 20000)
      state.color = effectColor(comp.color, resolvedStyle)
      state.speed = Math.max(0.05, comp.speed ?? (comp.effectType === 'radar' ? 0.24 : 0.36))
      state.intensity = Math.max(0.05, Math.min(2, comp.intensity ?? 1))
      state.ringCount = Math.max(1, Math.min(6, Math.round(comp.ringCount ?? (comp.effectType === 'pulse' ? 3 : 4))))
      state.sweepAngle = Math.max(8, Math.min(170, comp.sweepAngle ?? 70))
      break
    }

    case 'media': {
      break
    }

    case 'screen-label': {
      break
    }

    default: break
  }
}

// ─── 渲染单个对象（递归） ─────────────────────────────────
// followParent=true 的子对象在渲染时叠加父对象相对于其静态基准（transform.lon/lat）的移动增量，
// 实现关键帧路径运动时编队整体跟随父对象。

function renderObject(
  viewer: Cesium.Viewer,
  obj: SceneObject,
  currentTime: number,
  parentStyle: Style | undefined,
  mode: 'create' | 'update',
  visibleIds: Set<string>,
  showAllObjects = false,
  parentDelta?: { dLon: number; dLat: number }
) {
  if (obj.space === 'screen') {
    // screen 空间对象无世界坐标，不向子对象传递增量
    obj.children?.forEach(child => {
      renderObject(viewer, child, currentTime, parentStyle, mode, visibleIds, showAllObjects)
    })
    return
  }

  const hasKfs = !!(obj.keyframes?.length) || !!(obj.track?.length)

  // 收集所有 entity id（用于 update 模式的 show 控制）
  const entityIds = collectEntityIds(obj)

  const state = getObjectStateAtTime(obj, currentTime)

  // 若 followParent，将父对象的移动增量叠加到当前对象的渲染坐标
  const { transform: stateTransform, style } = state
  const followsParent = !!parentDelta
    && obj.followParent !== false
    && obj.follow?.position !== false
    && obj.space !== 'camera'
  // followParent=true 时位置严格由 obj.transform（用户设定的静态基准）+ parentDelta 决定，
  // 完全忽略子对象自身的位置关键帧，避免双重叠加。
  const transform: Transform = followsParent
    ? { ...stateTransform, lon: (obj.transform.lon ?? 0) + parentDelta!.dLon, lat: (obj.transform.lat ?? 0) + parentDelta!.dLat }
    : stateTransform

  // 计算传递给子对象的增量：当前有效位置相对于静态基准的偏移
  const baseLon = obj.transform?.lon ?? 0
  const baseLat = obj.transform?.lat ?? 0
  const curLon = transform.lon ?? baseLon
  const curLat = transform.lat ?? baseLat
  const childDelta = (curLon !== baseLon || curLat !== baseLat)
    ? { dLon: curLon - baseLon, dLat: curLat - baseLat }
    : undefined

  if (!state.visible && !showAllObjects) {
    if (mode === 'update') {
      hideOwnEntities(viewer, obj)
    }
    obj.children?.forEach(child => {
      renderObject(viewer, child, currentTime, parentStyle, mode, visibleIds, showAllObjects, childDelta)
    })
    return
  }

  for (const id of entityIds) visibleIds.add(id)

  const flatComponentProps: ComponentProps = {}
  for (const [, props] of state.componentProps) {
    Object.assign(flatComponentProps, props)
  }
  const componentProps: ComponentProps = showAllObjects && hasKfs
    ? { ...flatComponentProps, drawProgress: undefined }
    : flatComponentProps

  const resolvedStyle = mergeStyle(parentStyle, style)

  obj.components?.forEach((comp, i) => {
    const prefix = `${obj.id}:${i}`
    if (mode === 'create') {
      createComponent(viewer, comp, transform, resolvedStyle, componentProps, prefix)
      if (isComplexStaticComponent(comp.type)) {
        renderSignatureMap.set(prefix, componentRenderSignature(comp, transform, resolvedStyle, componentProps))
      }
    } else {
      const entity = viewer.entities.getById(getMainEntityId(comp, prefix))
      if (entity) {
        if (comp.type === 'rings') {
          comp.radii.forEach((_, ri) => {
            const e = viewer.entities.getById(`${prefix}:ring:${ri}`)
            if (e) e.show = true
          })
        } else if (comp.type === 'tactical' || comp.type === 'railway' || comp.type === 'blockade') {
          setEntitiesByPrefix(viewer, prefix, true)
        } else {
          entity.show = true
        }
        if (isComplexStaticComponent(comp.type)) {
          const signature = componentRenderSignature(comp, transform, resolvedStyle, componentProps)
          if (renderSignatureMap.get(prefix) === signature) return
          renderSignatureMap.set(prefix, signature)
        }
        updateComponent(viewer, comp, transform, resolvedStyle, componentProps, prefix)
      } else {
        removeComponentEntities(viewer, prefix)
        createComponent(viewer, comp, transform, resolvedStyle, componentProps, prefix)
        if (isComplexStaticComponent(comp.type)) {
          renderSignatureMap.set(prefix, componentRenderSignature(comp, transform, resolvedStyle, componentProps))
        }
      }
    }
  })

  // update 模式：恢复 trail entity 可见性
  if (mode === 'update') {
    const motionIds: string[] = []
    obj.track?.forEach(node => motionIds.push(node.id))
    obj.keyframes?.forEach(kf => { if (kf.position?.incomingPath) motionIds.push(kf.id) })
    for (const nid of motionIds) {
      const base = `__motion__${obj.id}:${nid}`
      for (const tid of [base, `${base}:trail`, `${base}:trail:history`, `${base}:start`, `${base}:end`]) {
        const e = viewer.entities.getById(tid)
        if (e) e.show = true
      }
    }
  }

  obj.children?.forEach(child => {
    renderObject(viewer, child, currentTime, resolvedStyle, mode, visibleIds, showAllObjects, childDelta)
  })
}

function isComplexStaticComponent(type: Component['type']): boolean {
  return type === 'blockade' || type === 'railway' || type === 'tactical'
}

function componentRenderSignature(
  comp: Component,
  transform: Transform,
  style: Style | undefined,
  componentProps: ComponentProps,
): string {
  return JSON.stringify({ comp, transform, style, componentProps })
}

function setEntitiesByPrefix(viewer: Cesium.Viewer, prefix: string, show: boolean) {
  viewer.entities.values
    .filter(e => typeof e.id === 'string' && (e.id as string).startsWith(prefix + ':'))
    .forEach(e => { e.show = show })
}

function hideOwnEntities(viewer: Cesium.Viewer, obj: SceneObject) {
  obj.components?.forEach((_, i) => setEntitiesByPrefix(viewer, `${obj.id}:${i}`, false))
  const motionIds: string[] = []
  obj.track?.forEach(node => motionIds.push(node.id))
  obj.keyframes?.forEach(kf => { if (kf.position?.incomingPath) motionIds.push(kf.id) })
  for (const nid of motionIds) {
    const base = `__motion__${obj.id}:${nid}`
    for (const id of [base, `${base}:trail`, `${base}:trail:history`, `${base}:start`, `${base}:end`]) {
      const e = viewer.entities.getById(id)
      if (e) e.show = false
    }
  }
}

// 获取组件对应的主 entity id（用于判断是否已存在）
function getMainEntityId(comp: Component, prefix: string): string {
  switch (comp.type) {
    case 'circle':   return `${prefix}:circle`
    case 'polygon':  return `${prefix}:polygon`
    case 'line':     return `${prefix}:line`
    case 'railway':  return comp.railPattern === 'double' ? `${prefix}:railway:double:left` : `${prefix}:railway`
    case 'blockade': return `${prefix}:blockade`
    case 'label':    return `${prefix}:label`
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    case 'symbol' as any: return `${prefix}:symbol`
    case 'icon':     return `${prefix}:icon`
    case 'model':    return `${prefix}:model`
    case 'rings':    return `${prefix}:ring:0`
    case 'tactical': return `${prefix}:outline`   // 用 outline 作为主 entity（show/hide 控制）
    case 'effect':   return `${prefix}:effect:${(comp as any).effectType ?? 'pulse'}`
    default:         return `${prefix}:unknown`
  }
}

// 收集对象自身（不含 children）的所有 entity id（用于 show/hide 控制）
function collectEntityIds(obj: SceneObject): string[] {
  const ids: string[] = []
  obj.components?.forEach((comp, i) => {
    const prefix = `${obj.id}:${i}`
    switch (comp.type) {
      case 'circle':   ids.push(`${prefix}:circle`); break
      case 'polygon':  ids.push(`${prefix}:polygon`); break
      case 'line':     ids.push(`${prefix}:line`); break
      case 'railway': {
        ids.push(`${prefix}:railway`, `${prefix}:railway:core`, `${prefix}:railway:pattern`, `${prefix}:railway:double:left`, `${prefix}:railway:double:right`)
        for (const entity of stateMap.keys()) {
          if (entity.startsWith(`${prefix}:railway:sleeper:`)) ids.push(entity)
        }
        for (let i = 0; i < 900; i++) ids.push(`${prefix}:railway:pattern:${i}`)
        for (let i = 0; i < 700; i++) ids.push(`${prefix}:railway:sleeper:${i}`)
        for (let i = 0; i < 700; i++) ids.push(`${prefix}:railway:double:sleeper:${i}`)
        break
      }
      case 'blockade': {
        ids.push(`${prefix}:blockade`, `${prefix}:blockade:outline`)
        for (const key of stateMap.keys()) {
          if (key.startsWith(`${prefix}:blockade:`)) ids.push(key)
        }
        for (let i = 0; i < 200; i++) ids.push(`${prefix}:blockade:mark:${i}`)
        break
      }
      case 'label':    ids.push(`${prefix}:label`); break
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      case 'symbol' as any: ids.push(`${prefix}:symbol`); break
      case 'icon':     ids.push(`${prefix}:icon`); break
      case 'model':    ids.push(`${prefix}:model`); break
      case 'rings':    comp.radii.forEach((_, ri) => ids.push(`${prefix}:ring:${ri}`)); break
      case 'tactical': {
        // tactical 用动态数量的 entity，通过 stateMap key 前缀收集
        for (const key of stateMap.keys()) {
          if (key.startsWith(prefix + ':')) ids.push(key)
        }
        // 也收集未进 stateMap 的 polygon/polyline entity（band/head/outline/tail/poly/front/core）
        const suffixes = ['outline', 'tail', 'head', 'poly', 'front', 'core']
        suffixes.forEach(s => ids.push(`${prefix}:${s}`))
        for (let i = 0; i < 200; i++) {
          ids.push(`${prefix}:tri:${i}`)
          ids.push(`${prefix}:band:${i}`)
        }
        break
      }
      case 'effect': {
        ids.push(`${prefix}:effect:radar`, `${prefix}:effect:pulse`, `${prefix}:effect:grid`)
        break
      }
    }
  })
  // trail entity
  obj.track?.forEach(node => {
    const base = `__motion__${obj.id}:${node.id}`
    ids.push(base, `${base}:trail`, `${base}:trail:history`, `${base}:start`, `${base}:end`)
  })
  return ids
}

// 递归隐藏所有子孙对象的 entity
function hideDescendants(viewer: Cesium.Viewer, obj: SceneObject) {
  obj.children?.forEach(child => {
    collectEntityIds(child).forEach(id => {
      const e = viewer.entities.getById(id)
      if (e) e.show = false
    })
    hideDescendants(viewer, child)
  })
}

// ─── 世界坐标计算 ─────────────────────────────────────────

// ─── 路径预览线 & Trail ────────────────────────────────────

// 根据插值模式生成完整平滑点列（含高度），missile 模式叠加抛物线
function buildDisplayPts(motion: MotionPath): Pt3[] {
  const rawPts = motion.points.map(pt3)
  if (rawPts.length < 2) return rawPts

  let pts: Pt3[]
  if (motion.interpolation === 'smooth') {
    const ghost0: Pt3 = {
      lon: 2*rawPts[0].lon - rawPts[1].lon,
      lat: 2*rawPts[0].lat - rawPts[1].lat,
      height: 2*rawPts[0].height - rawPts[1].height,
    }
    const ghostN: Pt3 = {
      lon: 2*rawPts[rawPts.length-1].lon - rawPts[rawPts.length-2].lon,
      lat: 2*rawPts[rawPts.length-1].lat - rawPts[rawPts.length-2].lat,
      height: 2*rawPts[rawPts.length-1].height - rawPts[rawPts.length-2].height,
    }
    const extended = [ghost0, ...rawPts, ghostN]
    const tension = motion.tension ?? 1.0
    const result: Pt3[] = []
    for (let seg = 0; seg < rawPts.length - 1; seg++) {
      for (let s = 0; s < 40; s++) {
        result.push(catmullRomSegment(extended[seg], extended[seg+1], extended[seg+2], extended[seg+3], s/40, 0.5, tension))
      }
    }
    result.push(rawPts[rawPts.length - 1])
    pts = result
  } else if (motion.interpolation === 'chaikin') {
    pts = chaikinSubdivide(rawPts, Math.round(motion.iterations ?? 3))
  } else if (motion.interpolation === 'bspline') {
    pts = bsplineSample(rawPts, Math.max(64, rawPts.length * 20))
  } else {
    pts = rawPts
  }

  // missile 模式：按点在整体序列中的进度叠加正弦抛物线高度
  if (motion.motionType === 'missile') {
    const peakHeight = motion.peakHeight ?? 50000
    pts = pts.map((p, i) => ({
      ...p,
      height: p.height + Math.sin((i / (pts.length - 1)) * Math.PI) * peakHeight,
    }))
  }

  return pts
}

// 把 Pt3[] 转成 Cesium 位置数组
function pts3ToPositions(pts: Pt3[]): Cesium.Cartesian3[] {
  return pts.map(p => Cesium.Cartesian3.fromDegrees(p.lon, p.lat, p.height))
}

// 判断点列是否需要贴地（所有点高度都为 0）
function shouldClamp(pts: Pt3[]): boolean {
  return pts.every(p => p.height === 0)
}

// 构造折线 material
function trailMaterial(color: Cesium.Color, dash?: number[]): Cesium.MaterialProperty {
  if (dash?.length) {
    return new Cesium.PolylineDashMaterialProperty({ color, dashLength: dash[0] ?? 8 })
  }
  return new Cesium.ColorMaterialProperty(color)
}

// 渲染单个 track 的路径预览线 + trail
function renderNodeMotionPath(
  viewer: Cesium.Viewer,
  obj: SceneObject,
  node: { id: string; motion?: MotionPath; startTime: number; duration: number },
  currentTime: number,
  isPlaying: boolean
) {
  const motion = node.motion
  if (!motion?.points?.length || motion.points.length < 2) return

  const id = `__motion__${obj.id}:${node.id}`
  viewer.entities.removeById(id)
  viewer.entities.removeById(`${id}:trail`)
  viewer.entities.removeById(`${id}:trail:history`)
  viewer.entities.removeById(`${id}:start`)
  viewer.entities.removeById(`${id}:end`)

  const displayPts = buildDisplayPts(motion)
  const clamp = shouldClamp(displayPts)
  const finalPts = displayPts

  const showTrail = motion.showTrail ?? 'none'
  const trailColor = Cesium.Color.fromCssColorString(motion.trailStyle?.color ?? '#4a9eff')
  const trailWidth = motion.trailStyle?.width ?? 2
  const trailDash  = motion.trailStyle?.dashPattern

  // ── 编辑预览线（仅非播放时显示，淡蓝虚线） ──
  if (!isPlaying) {
    viewer.entities.add({
      id,
      polyline: {
        positions: pts3ToPositions(finalPts),
        width: 2,
        material: new Cesium.PolylineDashMaterialProperty({
          color: Cesium.Color.fromCssColorString('#4a9eff').withAlpha(0.4),
          dashLength: 12,
        }),
        clampToGround: clamp,
      }
    })
  }

  // ── Trail 渲染 ──
  if (showTrail === 'none') {
    // 不渲染 trail
  } else if (showTrail === 'full') {
    viewer.entities.add({
      id: `${id}:trail`,
      polyline: {
        positions: pts3ToPositions(finalPts),
        width: trailWidth,
        material: trailMaterial(trailColor, trailDash),
        clampToGround: clamp,
      }
    })
  } else if (showTrail === 'history' || showTrail === 'navigation') {
    // 用 CallbackProperty 动态计算已走部分，避免每帧删除重建
    const segLens = finalPts.slice(1).map((p, i) => pointDistance(finalPts[i], p))
    const totalLen = segLens.reduce((a, b) => a + b, 0)

    // 存储当前时间供 callback 读取
    const timeRef = { current: currentTime }
    trailTimeRefs.set(`${id}:trail`, timeRef)

    function getHistoryPositions(): Cesium.Cartesian3[] {
      const progress = node.duration > 0
        ? Math.max(0, Math.min(1, (timeRef.current - node.startTime) / node.duration))
        : 0
      const target = totalLen * progress
      let acc = 0
      let cutIdx = finalPts.length - 1
      let cutPt: Pt3 = finalPts[finalPts.length - 1]
      for (let i = 0; i < segLens.length; i++) {
        if (acc + segLens[i] >= target) {
          const t = segLens[i] > 0 ? (target - acc) / segLens[i] : 0
          cutPt = {
            lon:    lerp(finalPts[i].lon,    finalPts[i+1].lon,    t),
            lat:    lerp(finalPts[i].lat,    finalPts[i+1].lat,    t),
            height: lerp(finalPts[i].height, finalPts[i+1].height, t),
          }
          cutIdx = i + 1
          break
        }
        acc += segLens[i]
      }
      const pts = [...finalPts.slice(0, cutIdx), cutPt]
      return pts.length >= 2 ? pts3ToPositions(pts) : pts3ToPositions(finalPts.slice(0, 2))
    }

    if (showTrail === 'navigation') {
      // 底层：完整路径暗色（静态）
      viewer.entities.add({
        id: `${id}:trail`,
        polyline: {
          positions: pts3ToPositions(finalPts),
          width: trailWidth,
          material: trailMaterial(trailColor.withAlpha(0.25), trailDash),
          clampToGround: clamp,
        }
      })
      // 上层：已走部分（动态）
      viewer.entities.add({
        id: `${id}:trail:history`,
        polyline: {
          positions: new Cesium.CallbackProperty(getHistoryPositions, false),
          width: trailWidth,
          material: trailMaterial(trailColor, trailDash),
          clampToGround: clamp,
        }
      })
    } else {
      // history：只显示已走部分（动态）
      viewer.entities.add({
        id: `${id}:trail`,
        polyline: {
          positions: new Cesium.CallbackProperty(getHistoryPositions, false),
          width: trailWidth,
          material: trailMaterial(trailColor, trailDash),
          clampToGround: clamp,
        }
      })
    }
  }

  // 起终点标记
  const startPt = finalPts[0]
  const endPt   = finalPts[finalPts.length - 1]
  viewer.entities.add({
    id: `${id}:start`,
    position: Cesium.Cartesian3.fromDegrees(startPt.lon, startPt.lat, startPt.height),
        point: {
      pixelSize: 7, color: Cesium.Color.fromCssColorString('#4a9eff'),
      outlineColor: Cesium.Color.WHITE, outlineWidth: 1,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      heightReference: clamp && startPt.height === 0 ? Cesium.HeightReference.CLAMP_TO_GROUND : Cesium.HeightReference.NONE,
    }
  })
  viewer.entities.add({
    id: `${id}:end`,
    position: Cesium.Cartesian3.fromDegrees(endPt.lon, endPt.lat, endPt.height),
        point: {
      pixelSize: 7, color: Cesium.Color.fromCssColorString('#2ecc71'),
      outlineColor: Cesium.Color.WHITE, outlineWidth: 1,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      heightReference: clamp && endPt.height === 0 ? Cesium.HeightReference.CLAMP_TO_GROUND : Cesium.HeightReference.NONE,
    }
  })
}

// 渲染新关键帧系统的位置路径（incomingPath）trail
function renderKeyframePaths(viewer: Cesium.Viewer, obj: SceneObject, currentTime: number, isPlaying: boolean) {
  const kfs = obj.keyframes
  if (!kfs?.length) return
  const posKFs = [...kfs].filter(k => k.position !== undefined).sort((a, b) => a.time - b.time)
  for (let i = 0; i < posKFs.length; i++) {
    const cur = posKFs[i]
    const path = cur.position?.incomingPath
    if (!path || !path.showTrail || path.showTrail === 'none') continue
    const prev = posKFs[i - 1]
    if (!prev?.position) continue

    // 构造完整路径点：[起点, ...中间点, 终点]
    const fullPoints = [
      { lon: prev.position.lon, lat: prev.position.lat, height: prev.position.height },
      ...(path.points ?? []),
      { lon: cur.position!.lon, lat: cur.position!.lat, height: cur.position!.height },
    ]
    if (fullPoints.length < 2) continue

    // 复用 renderNodeMotionPath：把 PathConfig 包装成 MotionPath 形态
    const pseudoMotion: MotionPath = {
      points:        fullPoints,
      interpolation: path.interpolation,
      followHeading: path.followHeading,
      showTrail:     path.showTrail,
      trailStyle:    path.trailStyle,
    }
    renderNodeMotionPath(
      viewer, obj,
      { id: cur.id, motion: pseudoMotion, startTime: prev.time, duration: Math.max(0.001, cur.time - prev.time) },
      currentTime, isPlaying,
    )
  }
}

// 渲染所有对象的路径预览线（rebuild 时调用）
function renderMotionPaths(viewer: Cesium.Viewer, objects: SceneObject[], currentTime: number, isPlaying: boolean) {
  for (const obj of objects) {
    if (obj.space === 'screen') {
      if (obj.children?.length) renderMotionPaths(viewer, obj.children, currentTime, isPlaying)
      continue
    }
    if (obj.keyframes?.length) {
      // 新关键帧系统
      renderKeyframePaths(viewer, obj, currentTime, isPlaying)
    } else {
      // 旧 track 系统
      for (const node of obj.track ?? []) {
        renderNodeMotionPath(viewer, obj, node, currentTime, isPlaying)
      }
    }
    if (obj.children?.length) renderMotionPaths(viewer, obj.children, currentTime, isPlaying)
  }
}

// 更新 trail（history/navigation 模式只更新时间引用，不重建 entity）
function updateMotionTrails(viewer: Cesium.Viewer, objects: SceneObject[], currentTime: number) {
  for (const obj of objects) {
    if (obj.space === 'screen') {
      if (obj.children?.length) updateMotionTrails(viewer, obj.children, currentTime)
      continue
    }
    if (obj.keyframes?.length) {
      for (const kf of obj.keyframes) {
        const showTrail = kf.position?.incomingPath?.showTrail
        if (showTrail === 'history') {
          const ref = trailTimeRefs.get(`__motion__${obj.id}:${kf.id}:trail`)
          if (ref) ref.current = currentTime
        }
      }
    } else {
      for (const node of obj.track ?? []) {
        const showTrail = node.motion?.showTrail
        if (showTrail === 'history' || showTrail === 'navigation') {
          const key = `__motion__${obj.id}:${node.id}:trail`
          const ref = trailTimeRefs.get(key)
          if (ref) {
            ref.current = currentTime
          }
        }
      }
    }
    if (obj.children?.length) updateMotionTrails(viewer, obj.children, currentTime)
  }
}

// 清除所有路径预览线
export function clearMotionPaths(viewer: Cesium.Viewer) {
  const toRemove = viewer.entities.values
    .filter(e => typeof e.id === 'string' && e.id.startsWith('__motion__'))
    .map(e => e.id as string)
  for (const id of toRemove) viewer.entities.removeById(id)
}

// ─── 主入口 ───────────────────────────────────────────────

// 全量重建：objects 结构变化时调用（增删对象、组件变化）
export function rebuildScene(
  viewer: Cesium.Viewer,
  objects: SceneObject[],
  currentTime: number,
  isPlaying = false,
  showAllObjects = false
) {
  viewer.entities.removeAll()
  stateMap.clear()
  renderSignatureMap.clear()
  trailTimeRefs.clear()
  const visibleIds = new Set<string>()
  for (const obj of objects) {
    renderObject(viewer, obj, currentTime, undefined, 'create', visibleIds, showAllObjects)
  }
  renderMotionPaths(viewer, objects, currentTime, isPlaying)
}

// 原地更新：仅 currentTime 变化时调用，不删除重建 entity
export function updateScene(
  viewer: Cesium.Viewer,
  objects: SceneObject[],
  currentTime: number,
  isPlaying = false,
  showAllObjects = false
) {
  const visibleIds = new Set<string>()
  for (const obj of objects) {
    renderObject(viewer, obj, currentTime, undefined, 'update', visibleIds, showAllObjects)
  }
  // history/navigation trail 需要每帧更新
  updateMotionTrails(viewer, objects, currentTime)
}

// 兼容旧调用（MapArea 初始化时用）
export function renderScene(
  viewer: Cesium.Viewer,
  objects: SceneObject[],
  currentTime: number
) {
  rebuildScene(viewer, objects, currentTime)
}

// ─── 工具函数 ─────────────────────────────────────────────

function getActiveTrackNode(obj: SceneObject, currentTime: number): TrackNode | null {
  if (!obj.track || obj.track.length === 0) return null
  return obj.track.find(
    n => currentTime >= n.startTime && currentTime < n.startTime + n.duration
  ) ?? null
}
