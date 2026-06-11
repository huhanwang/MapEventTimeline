import type { SceneObject, TrackNode, ScreenLayout, MediaComponent, OutputRatio } from '../types/project'
import type { Asset } from '../api/assets'

interface ActiveEntry {
  obj: SceneObject
  comp: MediaComponent
  track: TrackNode
  layout: ScreenLayout
}

export class ScreenCompositor {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private videoCache = new Map<string, HTMLVideoElement>()
  private imageCache = new Map<string, HTMLImageElement>()
  private width: number
  private height: number
  private screenObjects: SceneObject[]
  private ratio: OutputRatio
  private assets: Record<string, Asset>

  constructor(
    width: number,
    height: number,
    screenObjects: SceneObject[],
    ratio: OutputRatio,
    assets: Record<string, Asset>,
  ) {
    this.width = width
    this.height = height
    this.screenObjects = screenObjects
    this.ratio = ratio
    this.assets = assets
    this.canvas = document.createElement('canvas')
    this.canvas.width = width
    this.canvas.height = height
    this.ctx = this.canvas.getContext('2d', { alpha: false })!
  }

  async preload(): Promise<void> {
    const tasks: Promise<void>[] = []
    for (const obj of this.screenObjects) {
      const comp = obj.components?.find((c): c is MediaComponent => c.type === 'media')
      if (!comp) continue
      const asset = this.assets[comp.assetId]
      if (!asset) continue
      if (comp.mediaType === 'video') {
        tasks.push(this.preloadVideo(obj.id, asset.url))
      } else {
        tasks.push(this.preloadImage(obj.id, asset.url))
      }
    }
    await Promise.all(tasks)
  }

  private preloadVideo(id: string, url: string): Promise<void> {
    return new Promise<void>((resolve) => {
      const v = document.createElement('video')
      v.src = url
      v.preload = 'auto'
      v.muted = true
      v.crossOrigin = 'anonymous'
      v.addEventListener('loadeddata', () => { this.videoCache.set(id, v); resolve() }, { once: true })
      v.addEventListener('error', () => resolve(), { once: true })
      v.load()
    })
  }

  private preloadImage(id: string, url: string): Promise<void> {
    return new Promise<void>((resolve) => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.src = url
      img.addEventListener('load', () => { this.imageCache.set(id, img); resolve() }, { once: true })
      img.addEventListener('error', () => resolve(), { once: true })
    })
  }

  private activeEntries(time: number): ActiveEntry[] {
    const out: ActiveEntry[] = []
    for (const obj of this.screenObjects) {
      const comp = obj.components?.find((c): c is MediaComponent => c.type === 'media')
      if (!comp) continue
      const track = obj.track?.find(t => time >= t.startTime && time < t.startTime + t.duration)
      if (!track) continue
      const layout = this.resolveLayout(obj, track)
      out.push({ obj, comp, track, layout })
    }
    out.sort((a, b) => (a.layout.zIndex ?? 0) - (b.layout.zIndex ?? 0))
    return out
  }

  private resolveLayout(obj: SceneObject, track: TrackNode): ScreenLayout {
    const fallback: ScreenLayout = { x: 0.5, y: 0.5, width: 0.3, height: 0.22, zIndex: 20, fit: 'cover', rotation: 0 }
    const layout = obj.screenLayouts?.[this.ratio]
    if (layout) return layout
    return obj.screenLayouts && Object.keys(obj.screenLayouts).length > 0
      ? fallback
      : obj.screenLayout ?? track.baseScreenLayout ?? fallback
  }

  private async seekVideo(el: HTMLVideoElement, time: number): Promise<void> {
    const t = Math.max(0, time)
    if (Math.abs(el.currentTime - t) < 0.05) return
    await new Promise<void>((resolve) => {
      const done = () => resolve()
      el.addEventListener('seeked', done, { once: true })
      setTimeout(done, 1500)  // fallback timeout
      el.currentTime = t
    })
  }

  async compose(mapCanvas: HTMLCanvasElement, time: number): Promise<HTMLCanvasElement> {
    const { ctx, width, height } = this
    ctx.drawImage(mapCanvas, 0, 0, width, height)

    for (const { obj, comp, track, layout } of this.activeEntries(time)) {
      const dx = (layout.x - layout.width / 2) * width
      const dy = (layout.y - layout.height / 2) * height
      const dw = layout.width * width
      const dh = layout.height * height

      if (comp.mediaType === 'video') {
        const el = this.videoCache.get(obj.id)
        if (!el) continue
        const videoTime = (comp.trimIn ?? 0) + (time - track.startTime) * (comp.playbackRate ?? 1)
        await this.seekVideo(el, videoTime)
        this.drawFit(ctx, el, dx, dy, dw, dh, layout.fit ?? 'cover', layout.rotation ?? 0)
      } else {
        const img = this.imageCache.get(obj.id)
        if (img) this.drawFit(ctx, img, dx, dy, dw, dh, layout.fit ?? 'cover', layout.rotation ?? 0)
      }
    }

    return this.canvas
  }

  private drawFit(
    ctx: CanvasRenderingContext2D,
    source: HTMLVideoElement | HTMLImageElement,
    dx: number, dy: number, dw: number, dh: number,
    fit: string, rotation: number,
  ) {
    const sw = (source as HTMLVideoElement).videoWidth || (source as HTMLImageElement).naturalWidth
    const sh = (source as HTMLVideoElement).videoHeight || (source as HTMLImageElement).naturalHeight
    if (!sw || !sh) return

    ctx.save()
    if (rotation) {
      ctx.translate(dx + dw / 2, dy + dh / 2)
      ctx.rotate((rotation * Math.PI) / 180)
      ctx.translate(-(dx + dw / 2), -(dy + dh / 2))
    }

    // clip to destination rect
    ctx.beginPath()
    ctx.rect(dx, dy, dw, dh)
    ctx.clip()

    if (fit === 'cover') {
      const scale = Math.max(dw / sw, dh / sh)
      const nw = sw * scale
      const nh = sh * scale
      ctx.drawImage(source, dx + (dw - nw) / 2, dy + (dh - nh) / 2, nw, nh)
    } else if (fit === 'contain') {
      const scale = Math.min(dw / sw, dh / sh)
      const nw = sw * scale
      const nh = sh * scale
      ctx.drawImage(source, dx + (dw - nw) / 2, dy + (dh - nh) / 2, nw, nh)
    } else {
      ctx.drawImage(source, dx, dy, dw, dh)
    }

    ctx.restore()
  }

  dispose() {
    for (const v of this.videoCache.values()) { v.pause(); v.src = '' }
    this.videoCache.clear()
    this.imageCache.clear()
  }
}
