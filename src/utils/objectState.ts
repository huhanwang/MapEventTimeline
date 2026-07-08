import type { SceneObject, ObjectKF, Transform, Style, ComponentProps, EasingType, PathConfig } from '../types/project'

export interface ResolvedObjectState {
  visible:        boolean
  transform:      Transform
  style:          Style | undefined
  componentProps: Map<number, Partial<ComponentProps>>  // componentIndex → props
  activePathConfig?: PathConfig   // for motion trail rendering
}

function applyEasing(t: number, easing: EasingType = 'linear'): number {
  switch (easing) {
    case 'ease-in':     return t * t
    case 'ease-out':    return t * (2 - t)
    case 'ease-in-out': return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t
    case 'step':        return t < 1 ? 0 : 1
    default:            return t
  }
}

function lerp(a: number, b: number, t: number): number { return a + (b - a) * t }

/** Find loop context for a given time. Returns localTime within one cycle, or null if not in a loop. */
function resolveLoopTime(kfs: ObjectKF[], time: number): number | null {
  // Find loop start/end pairs
  const loopStarts = kfs.filter(k => k.loop?.role === 'start')
  for (const startKF of loopStarts) {
    if (time < startKF.time) continue
    const endKF = kfs.find(k => k.loop?.role === 'end' && k.loop.pairId === startKF.id)
    if (!endKF) continue
    const period = startKF.loop!.period!
    const mode   = startKF.loop!.mode ?? 'repeat'
    if (!period || period <= 0) continue

    const elapsed = time - startKF.time
    const cycle   = Math.floor(elapsed / period)
    const phase   = (elapsed % period) / period

    if (mode === 'pingpong') {
      return cycle % 2 === 0
        ? startKF.time + phase * period
        : endKF.time   - phase * period
    } else {
      return startKF.time + phase * period
    }
  }
  return null
}

/** Get all KFs that have a position property, sorted by time */
function positionKFs(kfs: ObjectKF[]): ObjectKF[] {
  return kfs.filter(k => k.position !== undefined).sort((a, b) => a.time - b.time)
}

function styleKFs(kfs: ObjectKF[]): ObjectKF[] {
  return kfs.filter(k => k.style !== undefined).sort((a, b) => a.time - b.time)
}

function componentKFsForIndex(kfs: ObjectKF[], index: number): ObjectKF[] {
  return kfs.filter(k => k.components?.some(c => c.index === index)).sort((a, b) => a.time - b.time)
}

/** Interpolate path position */
// ─── 路径插值辅助 ──────────────────────────────────────────

type Pt2 = { lon: number; lat: number; height?: number }

function ptDist2D(a: Pt2, b: Pt2): number {
  const cosLat = Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180)
  const dx = (b.lon - a.lon) * 111320 * cosLat
  const dy = (b.lat - a.lat) * 111320
  return Math.sqrt(dx * dx + dy * dy)
}

function walkPolyline(pts: Pt2[], t: number): Pt2 {
  if (pts.length === 1) return pts[0]
  const segs = pts.slice(1).map((p, i) => ptDist2D(pts[i], p))
  const total = segs.reduce((a, b) => a + b, 0)
  let target = total * Math.max(0, Math.min(1, t))
  let acc = 0
  for (let i = 0; i < segs.length; i++) {
    if (acc + segs[i] >= target || i === segs.length - 1) {
      const s = segs[i] > 0 ? (target - acc) / segs[i] : 0
      const a = pts[i], b = pts[i + 1]
      return {
        lon:    lerp(a.lon, b.lon, s),
        lat:    lerp(a.lat, b.lat, s),
        height: a.height !== undefined && b.height !== undefined ? lerp(a.height, b.height, s) : undefined,
      }
    }
    acc += segs[i]
  }
  return pts[pts.length - 1]
}

function chaikin2D(pts: Pt2[], iterations: number): Pt2[] {
  let r = pts
  for (let iter = 0; iter < iterations; iter++) {
    const next: Pt2[] = [r[0]]
    for (let i = 0; i < r.length - 1; i++) {
      const a = r[i], b = r[i + 1]
      const h = a.height !== undefined && b.height !== undefined
      next.push({ lon: 0.75*a.lon+0.25*b.lon, lat: 0.75*a.lat+0.25*b.lat, height: h ? 0.75*a.height!+0.25*b.height! : undefined })
      next.push({ lon: 0.25*a.lon+0.75*b.lon, lat: 0.25*a.lat+0.75*b.lat, height: h ? 0.25*a.height!+0.75*b.height! : undefined })
    }
    next.push(r[r.length - 1])
    r = next
  }
  return r
}

function catmullRom2D(pts: Pt2[], samples: number): Pt2[] {
  if (pts.length < 2) return pts
  const g0: Pt2 = { lon: 2*pts[0].lon-pts[1].lon, lat: 2*pts[0].lat-pts[1].lat }
  const gN: Pt2 = { lon: 2*pts[pts.length-1].lon-pts[pts.length-2].lon, lat: 2*pts[pts.length-1].lat-pts[pts.length-2].lat }
  const full = [g0, ...pts, gN]
  const result: Pt2[] = []
  const perSeg = Math.max(4, Math.floor(samples / (pts.length - 1)))
  for (let i = 1; i < full.length - 2; i++) {
    const p0 = full[i-1], p1 = full[i], p2 = full[i+1], p3 = full[i+2]
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg, t2 = t*t, t3 = t2*t
      result.push({
        lon: 0.5*((2*p1.lon)+(-p0.lon+p2.lon)*t+(2*p0.lon-5*p1.lon+4*p2.lon-p3.lon)*t2+(-p0.lon+3*p1.lon-3*p2.lon+p3.lon)*t3),
        lat: 0.5*((2*p1.lat)+(-p0.lat+p2.lat)*t+(2*p0.lat-5*p1.lat+4*p2.lat-p3.lat)*t2+(-p0.lat+3*p1.lat-3*p2.lat+p3.lat)*t3),
      })
    }
  }
  result.push(pts[pts.length - 1])
  return result
}

function interpolateOnPath(
  startLon: number, startLat: number, startHeight: number | undefined,
  endLon: number, endLat: number, endHeight: number | undefined,
  path: PathConfig | undefined,
  t: number
): { lon: number; lat: number; height?: number } {
  if (!path) {
    return {
      lon:    lerp(startLon, endLon, t),
      lat:    lerp(startLat, endLat, t),
      height: startHeight !== undefined && endHeight !== undefined ? lerp(startHeight, endHeight, t) : undefined,
    }
  }
  const allPts: Pt2[] = [
    { lon: startLon, lat: startLat, height: startHeight },
    ...(path.points ?? []),
    { lon: endLon,   lat: endLat,   height: endHeight },
  ]
  let finalPts: Pt2[]
  switch (path.interpolation) {
    case 'chaikin':  finalPts = chaikin2D(allPts, 4); break
    case 'smooth':
    case 'bspline':  finalPts = catmullRom2D(allPts, Math.max(64, allPts.length * 16)); break
    default:         finalPts = allPts
  }
  return walkPolyline(finalPts, t)
}

export function getObjectStateAtTime(obj: SceneObject, time: number): ResolvedObjectState {
  const kfs = obj.keyframes ?? []

  // ── 1. Visibility (step function) ─────────────────────────
  let visible = true
  if (kfs.some(k => k.visible !== undefined)) {
    const visKFs = kfs.filter(k => k.visible !== undefined).sort((a, b) => a.time - b.time)
    if (time < visKFs[0].time) {
      visible = false
    } else {
      const last = [...visKFs].reverse().find(k => k.time <= time)
      visible = last?.visible ?? false
    }
  }

  // ── 2. Position ────────────────────────────────────────────
  // Check if we're in a loop first
  const loopTime = resolveLoopTime(kfs, time)
  const effectiveTime = loopTime ?? time

  let transform: Transform = { ...obj.transform }
  const pKFs = positionKFs(kfs)
  if (pKFs.length > 0) {
    if (effectiveTime <= pKFs[0].time) {
      // Before first position KF → use object base transform
    } else if (effectiveTime >= pKFs[pKFs.length - 1].time) {
      const last = pKFs[pKFs.length - 1].position!
      transform = { ...transform, lon: last.lon, lat: last.lat, height: last.height ?? transform.height }
    } else {
      const after  = pKFs.find(k => k.time > effectiveTime)!
      const before = [...pKFs].reverse().find(k => k.time <= effectiveTime)!
      const t0 = before.time, t1 = after.time
      const rawT = (t1 > t0) ? (effectiveTime - t0) / (t1 - t0) : 0
      const t = applyEasing(rawT, after.position!.easing)
      const pos = interpolateOnPath(
        before.position!.lon, before.position!.lat, before.position!.height,
        after.position!.lon,  after.position!.lat,  after.position!.height,
        after.position!.incomingPath,
        t,
      )
      transform = { ...transform, lon: pos.lon, lat: pos.lat, height: pos.height ?? transform.height }
    }
  }

  // ── 3. Style ───────────────────────────────────────────────
  let style: Style | undefined = obj.style ? { ...obj.style } : undefined
  const sKFs = styleKFs(kfs)
  if (sKFs.length > 0) {
    const before = [...sKFs].reverse().find(k => k.time <= effectiveTime)
    const after  = sKFs.find(k => k.time > effectiveTime)
    if (before && after) {
      const rawT = (after.time - before.time) > 0 ? (effectiveTime - before.time) / (after.time - before.time) : 0
      const t = applyEasing(rawT, after.style!.easing)
      const bS = before.style!, aS = after.style!
      style = {
        ...style,
        opacity: bS.opacity !== undefined && aS.opacity !== undefined ? lerp(bS.opacity, aS.opacity, t) : (aS.opacity ?? bS.opacity ?? style?.opacity),
        color:   t < 0.5 ? (bS.color ?? style?.color) : (aS.color ?? style?.color),
      }
    } else if (before) {
      style = { ...style, opacity: before.style!.opacity ?? style?.opacity, color: before.style!.color ?? style?.color }
    }
  }

  // ── 4. Component props ─────────────────────────────────────
  const componentProps = new Map<number, Partial<ComponentProps>>()
  const componentIndices = new Set<number>()
  kfs.forEach(k => k.components?.forEach(c => componentIndices.add(c.index)))

  for (const idx of componentIndices) {
    const cKFs = componentKFsForIndex(kfs, idx)
    const before = [...cKFs].reverse().find(k => k.time <= effectiveTime)
    const after  = cKFs.find(k => k.time > effectiveTime)
    const bProps = before?.components?.find(c => c.index === idx)
    const aProps = after?.components?.find(c => c.index === idx)
    if (bProps && aProps) {
      // Numeric interpolation for known fields
      const merged: Partial<ComponentProps> = { ...bProps.props }
      const t = applyEasing(
        (after!.time - before!.time) > 0 ? (effectiveTime - before!.time) / (after!.time - before!.time) : 0,
        aProps.easing
      )
      if (bProps.props.drawProgress !== undefined && aProps.props.drawProgress !== undefined)
        merged.drawProgress = lerp(bProps.props.drawProgress, aProps.props.drawProgress, t)
      if (bProps.props.radius !== undefined && aProps.props.radius !== undefined)
        merged.radius = lerp(bProps.props.radius, aProps.props.radius, t)
      if (bProps.props.fontSize !== undefined && aProps.props.fontSize !== undefined)
        merged.fontSize = lerp(bProps.props.fontSize, aProps.props.fontSize, t)
      if (bProps.props.iconScale !== undefined && aProps.props.iconScale !== undefined)
        merged.iconScale = lerp(bProps.props.iconScale, aProps.props.iconScale, t)
      if (bProps.props.width !== undefined && aProps.props.width !== undefined)
        merged.width = lerp(bProps.props.width, aProps.props.width, t)
      componentProps.set(idx, merged)
    } else if (bProps) {
      componentProps.set(idx, { ...bProps.props })
    }
  }

  // Active path config for trail rendering
  const pKFsAtTime = pKFs.filter(k => k.time > effectiveTime)
  const nextPosKF  = pKFsAtTime[0]
  const activePathConfig = nextPosKF?.position?.incomingPath

  return { visible, transform, style, componentProps, activePathConfig }
}
