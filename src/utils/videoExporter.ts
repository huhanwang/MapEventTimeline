import { Muxer, ArrayBufferTarget } from 'mp4-muxer'
import type { ScreenCompositor } from './screenCompositor'

export interface VideoExportOptions {
  width: number
  height: number
  fps: number
  startTime: number
  endTime: number
  bitrate: number
}

export interface VideoExportProgress {
  frame: number
  total: number
  phase: 'encoding' | 'flushing' | 'done'
}

export function supportsWebCodecs(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined'
}

export async function runVideoExport(
  opts: VideoExportOptions,
  renderMapFrame: (time: number) => Promise<HTMLCanvasElement>,
  compositor: ScreenCompositor | null,
  onProgress?: (p: VideoExportProgress) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  if (!supportsWebCodecs()) throw new Error('此浏览器不支持 WebCodecs，请使用 Chrome 94+')

  // H.264 要求宽高为偶数
  const width  = opts.width  % 2 === 0 ? opts.width  : opts.width  - 1
  const height = opts.height % 2 === 0 ? opts.height : opts.height - 1
  const { fps, startTime, endTime, bitrate } = opts
  const frameCount = Math.max(1, Math.ceil((endTime - startTime) * fps))
  const frameDurationUs = Math.round(1_000_000 / fps)

  const target = new ArrayBufferTarget()
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height, frameRate: fps },
    firstTimestampBehavior: 'offset',
    fastStart: 'in-memory',
  })

  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      muxer.addVideoChunkRaw(data, chunk.type, chunk.timestamp, frameDurationUs, meta)
    },
    error: (e) => { throw e },
  })
  const resizeCanvas = document.createElement('canvas')
  resizeCanvas.width = width
  resizeCanvas.height = height
  const resizeCtx = resizeCanvas.getContext('2d', { alpha: false })!

  const ensureOutputSize = (canvas: HTMLCanvasElement) => {
    if (canvas.width === width && canvas.height === height) return canvas
    resizeCtx.drawImage(canvas, 0, 0, width, height)
    return resizeCanvas
  }

  encoder.configure({
    codec: 'avc1.640033',  // H.264 High Profile Level 5.1
    width,
    height,
    bitrate,
    framerate: fps,
    latencyMode: 'quality',
  })

  try {
    for (let i = 0; i < frameCount; i++) {
      if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError')

      const t = startTime + i / fps

      // 渲染地图帧
      const mapCanvas = await renderMapFrame(t)

      // 合成媒体叠层（若有）
      const finalCanvas = ensureOutputSize(compositor ? await compositor.compose(mapCanvas, t) : mapCanvas)

      const frame = new VideoFrame(finalCanvas, {
        timestamp: i * frameDurationUs,
        duration:  frameDurationUs,
      })
      encoder.encode(frame, { keyFrame: i % Math.round(fps * 2) === 0 })
      frame.close()

      onProgress?.({ frame: i + 1, total: frameCount, phase: 'encoding' })

      if (i % 10 === 9) await new Promise(r => setTimeout(r, 0))
    }

    onProgress?.({ frame: frameCount, total: frameCount, phase: 'flushing' })
    await encoder.flush()
    muxer.finalize()

    onProgress?.({ frame: frameCount, total: frameCount, phase: 'done' })
    return new Blob([target.buffer], { type: 'video/mp4' })
  } finally {
    if (encoder.state !== 'closed') encoder.close()
  }
}
