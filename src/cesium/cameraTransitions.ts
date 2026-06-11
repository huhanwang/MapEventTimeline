// 相机过场动画工具
// 支持 arc / orbit / zoom-out-in / dive 等扩展飞行方式
// 所有函数返回插值后的 position + orientation，供 setCesiumCamera 使用

export type FlyMode = 'direct' | 'arc' | 'orbit' | 'zoom-out-in' | 'dive'
export type FlyEasing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'bounce'

export interface CamPos {
  lon: number
  lat: number
  height: number
}

export interface CamOri {
  heading: number
  pitch: number
  roll: number
}

// ── 缓动函数 ──────────────────────────────────────────────

function applyEasing(t: number, easing?: FlyEasing): number {
  switch (easing) {
    case 'ease-in':      return t * t
    case 'ease-out':     return 1 - (1 - t) * (1 - t)
    case 'ease-in-out':  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
    case 'bounce': {
      const n1 = 7.5625, d1 = 2.75
      if (t < 1 / d1)      return n1 * t * t
      if (t < 2 / d1)      return n1 * (t -= 1.5 / d1) * t + 0.75
      if (t < 2.5 / d1)    return n1 * (t -= 2.25 / d1) * t + 0.9375
      return n1 * (t -= 2.625 / d1) * t + 0.984375
    }
    default: return t  // linear
  }
}

// ── 角度最短路径插值 ──────────────────────────────────────

function lerpAngle(a: number, b: number, t: number): number {
  const diff = ((b - a) % 360 + 540) % 360 - 180
  return a + diff * t
}

function lerpOri(a: CamOri, b: CamOri, t: number): CamOri {
  return {
    heading: lerpAngle(a.heading, b.heading, t),
    pitch:   lerpAngle(a.pitch,   b.pitch,   t),
    roll:    lerpAngle(a.roll,    b.roll,    t),
  }
}

// ── 直线插值（linear / fly / ease-* 的基础） ─────────────

function lerpPos(a: CamPos, b: CamPos, t: number): CamPos {
  return {
    lon:    a.lon    + (b.lon    - a.lon)    * t,
    lat:    a.lat    + (b.lat    - a.lat)    * t,
    height: a.height + (b.height - a.height) * t,
  }
}

// ── arc：弧线飞行（高度先升后降，模拟绕地球弧面） ─────────

function arcPos(a: CamPos, b: CamPos, t: number): CamPos {
  const base = lerpPos(a, b, t)
  // 中间点高度抬升：取两端高度最大值的 2 倍，sin 曲线
  const peakHeight = Math.max(a.height, b.height) * 2.5
  const arc = Math.sin(t * Math.PI) * (peakHeight - Math.max(a.height, b.height))
  return { ...base, height: base.height + arc }
}

// ── orbit：绕目标点旋转后落下 ─────────────────────────────
// 前半段：绕 b 点旋转 orbitAngle 度（保持高度），后半段：推近落下

function orbitPos(a: CamPos, b: CamPos, t: number, orbitAngle: number = 90): CamPos {
  if (t < 0.5) {
    // 绕 b 点旋转
    const angle = orbitAngle * (t / 0.5)  // 0 → orbitAngle
    const rad = (angle * Math.PI) / 180
    const dx = a.lon - b.lon
    const dy = a.lat - b.lat
    const cos = Math.cos(rad), sin = Math.sin(rad)
    return {
      lon:    b.lon + dx * cos - dy * sin,
      lat:    b.lat + dx * sin + dy * cos,
      height: a.height,
    }
  } else {
    // 推近落下
    const t2 = (t - 0.5) / 0.5
    const angle = orbitAngle
    const rad = (angle * Math.PI) / 180
    const dx = a.lon - b.lon
    const dy = a.lat - b.lat
    const cos = Math.cos(rad), sin = Math.sin(rad)
    const orbitEnd: CamPos = {
      lon:    b.lon + dx * cos - dy * sin,
      lat:    b.lat + dx * sin + dy * cos,
      height: a.height,
    }
    return lerpPos(orbitEnd, b, t2)
  }
}

// ── zoom-out-in：先拉远再推近 ─────────────────────────────

function zoomOutInPos(a: CamPos, b: CamPos, t: number): CamPos {
  const peakHeight = Math.max(a.height, b.height) * 4
  if (t < 0.5) {
    // 拉远到 peak
    const t2 = t / 0.5
    return {
      lon:    a.lon + (b.lon - a.lon) * t2 * 0.3,  // 水平缓慢移动
      lat:    a.lat + (b.lat - a.lat) * t2 * 0.3,
      height: a.height + (peakHeight - a.height) * t2,
    }
  } else {
    // 从 peak 推近到 b
    const t2 = (t - 0.5) / 0.5
    const midLon = a.lon + (b.lon - a.lon) * 0.3
    const midLat = a.lat + (b.lat - a.lat) * 0.3
    return {
      lon:    midLon + (b.lon - midLon) * t2,
      lat:    midLat + (b.lat - midLat) * t2,
      height: peakHeight + (b.height - peakHeight) * t2,
    }
  }
}

// ── dive：俯冲式推近 ──────────────────────────────────────
// 从高空快速俯冲，高度指数下降，水平快速推近

function divePos(a: CamPos, b: CamPos, t: number): CamPos {
  // 高度指数衰减
  const height = a.height * Math.pow(b.height / a.height, t)
  return {
    lon:    a.lon + (b.lon - a.lon) * t,
    lat:    a.lat + (b.lat - a.lat) * t,
    height,
  }
}

// ── 主入口：根据 flyMode 计算插值结果 ────────────────────

export interface TransitionParams {
  flyMode?: FlyMode
  easing?: FlyEasing
  orbitAngle?: number
}

export function interpolateCamera(
  from: { position: CamPos; orientation: CamOri },
  to:   { position: CamPos; orientation: CamOri },
  rawT: number,
  params: TransitionParams = {}
): { position: CamPos; orientation: CamOri } {
  const t = applyEasing(Math.max(0, Math.min(1, rawT)), params.easing)

  let pos: CamPos
  switch (params.flyMode) {
    case 'arc':
      pos = arcPos(from.position, to.position, t)
      break
    case 'orbit':
      pos = orbitPos(from.position, to.position, t, params.orbitAngle)
      break
    case 'zoom-out-in':
      pos = zoomOutInPos(from.position, to.position, t)
      break
    case 'dive':
      pos = divePos(from.position, to.position, t)
      break
    default:
      pos = lerpPos(from.position, to.position, t)
  }

  return { position: pos, orientation: lerpOri(from.orientation, to.orientation, t) }
}
