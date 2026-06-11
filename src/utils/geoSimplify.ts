export type LonLat = { lon: number; lat: number }

function pointDistance(a: LonLat, b: LonLat): number {
  const dx = (b.lon - a.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180)
  const dy = (b.lat - a.lat) * 110540
  return Math.sqrt(dx * dx + dy * dy)
}

function perpendicularDistance(p: LonLat, a: LonLat, b: LonLat): number {
  const ax = a.lon
  const ay = a.lat
  const bx = b.lon
  const by = b.lat
  const px = p.lon
  const py = p.lat
  const dx = bx - ax
  const dy = by - ay
  if (dx === 0 && dy === 0) return pointDistance(p, a)
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  const proj = { lon: ax + dx * t, lat: ay + dy * t }
  return pointDistance(p, proj)
}

function douglasPeucker(points: LonLat[], toleranceMeters: number): LonLat[] {
  if (points.length <= 2) return points
  let maxDistance = 0
  let index = 0
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDistance(points[i], points[0], points[points.length - 1])
    if (d > maxDistance) {
      index = i
      maxDistance = d
    }
  }
  if (maxDistance <= toleranceMeters) return [points[0], points[points.length - 1]]
  const left = douglasPeucker(points.slice(0, index + 1), toleranceMeters)
  const right = douglasPeucker(points.slice(index), toleranceMeters)
  return [...left.slice(0, -1), ...right]
}

export function simplifyGeoPoints(points: LonLat[], density = 1): LonLat[] {
  if (points.length <= 2) return points
  const clamped = Math.max(0.05, Math.min(1, density))
  const tolerance = (1 - clamped) * 8000
  const simplified = douglasPeucker(points, tolerance)
  if (simplified.length <= 2 || clamped >= 0.98) return simplified
  if (clamped >= 0.5) return simplified
  const step = Math.max(1, Math.round(1 / clamped))
  const sampled = simplified.filter((_, idx) => idx === 0 || idx === simplified.length - 1 || idx % step === 0)
  return sampled.length >= 2 ? sampled : simplified
}
