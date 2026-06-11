import fs from 'fs/promises'
import path from 'path'
import type { ExportJob } from './types.js'
import { encodeFramesToMp4 } from './encodeVideo.js'

type WriteJob = (job: ExportJob) => Promise<void>
type ReadJob = (id: string) => Promise<ExportJob>

interface RunExportJobArgs {
  job: ExportJob
  jobDir: string
  writeJob: WriteJob
  readJob?: ReadJob
  renderBaseUrl: string
}

interface CaptureMapFrameArgs {
  projectId: string
  outputPath: string
  renderBaseUrl: string
  time: number
  ratio: ExportJob['options']['ratio']
  width: number
  height: number
  quality: ExportJob['options']['quality']
  maxWaitMs?: number
}

interface CaptureMapFrameResult {
  debugStatus?: unknown
  browserLogs?: string[]
  requestFailures?: string[]
}

interface CaptureMapFrameSequenceArgs {
  projectId: string
  outputDir: string
  renderBaseUrl: string
  startTime: number
  endTime: number
  fps: number
  ratio: ExportJob['options']['ratio']
  width: number
  height: number
  quality: ExportJob['options']['quality']
  maxWaitMs?: number
}

interface CaptureMapFrameSequenceResult {
  frameCount: number
  frames: Array<{ index: number; time: number; path: string; debugStatus?: unknown }>
  browserLogs: string[]
  requestFailures: string[]
}

interface PlaywrightModule {
  chromium: {
    launch: (options: unknown) => Promise<BrowserLike>
  }
}

interface BrowserLike {
  newPage: (options: { viewport: { width: number; height: number }; deviceScaleFactor: number }) => Promise<PageLike>
  close: () => Promise<void>
}

interface PageLike {
  context: () => { newCDPSession: (page: PageLike) => Promise<CdpSessionLike> }
  on?: (event: 'console' | 'requestfailed', handler: (...args: any[]) => void) => void
  goto: (url: string, options: { waitUntil: 'load' | 'domcontentloaded' | 'networkidle'; timeout: number }) => Promise<unknown>
  waitForFunction: (fn: string | (() => unknown), arg?: unknown, options?: { timeout?: number; polling?: number | 'raf' }) => Promise<unknown>
  evaluate: <T>(fn: string | ((...args: any[]) => T | Promise<T>), ...args: any[]) => Promise<T>
  screenshot: (options: { path: string; type: 'png'; fullPage: boolean }) => Promise<Buffer>
}

interface CdpSessionLike {
  send: (method: string, params?: Record<string, unknown>) => Promise<any>
}

interface ExportRendererBridge {
  isReady: () => boolean
  renderFrameAt?: (time: number) => Promise<unknown>
}

declare global {
  interface Window {
    __EXPORT_RENDERER__?: ExportRendererBridge
  }
}

export async function runExportJob({ job, jobDir, writeJob, readJob, renderBaseUrl }: RunExportJobArgs) {
  try {
    await update(job, writeJob, {
      status: 'preparing',
      progress: 0,
      message: 'Preparing export renderer.',
      error: undefined,
    })

    const playwright = await loadPlaywright()
    const framesDir = path.join(jobDir, 'frames')
    await fs.mkdir(framesDir, { recursive: true })

    const browser = await playwright.chromium.launch({
      headless: true,
      executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
    })

    try {
      const page = await browser.newPage({
        viewport: { width: job.options.width, height: job.options.height },
        deviceScaleFactor: 1,
      })
      const cdp = await page.context().newCDPSession(page)
      const url = exportUrl(renderBaseUrl, job)
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
      await page.waitForFunction('window.__EXPORT_RENDERER__?.isReady() === true', undefined, { timeout: 60_000 })

      if (job.options.prewarm) {
        const warmupTimes = buildWarmupTimes(job)
        await update(job, writeJob, {
          status: 'warming-up',
          progress: 1,
          message: `Warming up map tiles (${warmupTimes.length} samples).`,
        })
        for (let i = 0; i < warmupTimes.length; i++) {
          if (await isCancelled(job, readJob)) return
          await page.evaluate(async (t: number) => {
            await globalThis.window.__EXPORT_RENDERER__?.renderFrameAt?.(t)
          }, warmupTimes[i])
          await waitMs(warmupWaitMs(job.options.quality))
          const progress = Math.max(1, Math.round(((i + 1) / warmupTimes.length) * 20))
          if (progress !== job.progress) {
            await update(job, writeJob, {
              progress,
              message: `Warmed ${i + 1}/${warmupTimes.length} map samples.`,
            })
          }
        }
      }

      await update(job, writeJob, {
        status: 'capturing',
        progress: 20,
        message: 'Capturing map frames.',
      })

      const frameCount = Math.max(1, Math.ceil((job.options.endTime - job.options.startTime) * job.options.fps))
      for (let i = 0; i < frameCount; i++) {
        if (await isCancelled(job, readJob)) return
        const t = roundTime(job.options.startTime + i / job.options.fps)
        await page.evaluate(async (time: number) => {
          await globalThis.window.__EXPORT_RENDERER__?.renderFrameAt?.(time)
        }, t)
        await waitAfterSeek()
        const framePath = path.join(framesDir, `${String(i + 1).padStart(6, '0')}.jpg`)
        await captureFrame(cdp, framePath, job.options.quality)
        const progress = Math.max(20, Math.round(20 + ((i + 1) / frameCount) * 65))
        if (progress !== job.progress) {
          await update(job, writeJob, {
            progress,
            message: `Captured ${i + 1}/${frameCount} frames.`,
          })
        }
      }

      await update(job, writeJob, {
        status: 'encoding',
        progress: 90,
        message: 'Encoding MP4.',
      })
      const outputPath = await encodeFramesToMp4(job, jobDir, 'output.mp4')
      await update(job, writeJob, {
        status: 'completed',
        progress: 100,
        outputPath,
        message: 'Export completed.',
      })
    } finally {
      await browser.close()
    }
  } catch (error) {
    await update(job, writeJob, {
      status: 'failed',
      error: error instanceof Error ? error.message : String(error),
      message: 'Export failed.',
    })
  }
}

function buildWarmupTimes(job: ExportJob) {
  const times = new Set<number>()
  const start = job.options.startTime
  const end = job.options.endTime
  const step = Math.max(0.25, job.options.warmupStepSeconds)
  for (let t = start; t <= end + 1e-6; t += step) {
    times.add(roundTime(Math.min(end, t)))
  }
  times.add(roundTime(start))
  times.add(roundTime(end))
  return Array.from(times).sort((a, b) => a - b)
}

function roundTime(t: number) {
  return Math.round(t * 1000) / 1000
}

function warmupWaitMs(quality: ExportJob['options']['quality']) {
  if (quality === 'draft') return 250
  if (quality === 'high') return 900
  return 500
}

export async function captureMapFrame({
  projectId,
  outputPath,
  renderBaseUrl,
  time,
  ratio,
  width,
  height,
  quality,
  maxWaitMs,
}: CaptureMapFrameArgs): Promise<CaptureMapFrameResult> {
  const playwright = await loadPlaywright()
  const browserLogs: string[] = []
  const requestFailures: string[] = []
  const browser = await playwright.chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
  })

  try {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: 1,
    })
    page.on?.('console', (msg: { type?: () => string; text?: () => string }) => {
      const type = typeof msg.type === 'function' ? msg.type() : 'console'
      const text = typeof msg.text === 'function' ? msg.text() : ''
      browserLogs.push(`${type}: ${text}`)
      if (browserLogs.length > 50) browserLogs.shift()
    })
    page.on?.('requestfailed', (req: { url?: () => string; failure?: () => { errorText?: string } | null }) => {
      const url = typeof req.url === 'function' ? req.url() : ''
      const errorText = typeof req.failure === 'function' ? req.failure()?.errorText ?? '' : ''
      requestFailures.push(`${errorText} ${url}`.trim())
      if (requestFailures.length > 50) requestFailures.shift()
    })
    const cdp = await page.context().newCDPSession(page)
    const params = new URLSearchParams({
      ratio,
      width: String(width),
      height: String(height),
      time: String(Math.max(0, Number(time) || 0)),
      maxWaitMs: String(maxWaitMs ?? waitMsForQuality(quality)),
    })
    const url = `${renderBaseUrl.replace(/\/$/, '')}/export/${encodeURIComponent(projectId)}?${params.toString()}`
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.waitForFunction('window.__EXPORT_RENDERER__?.isReady() === true', undefined, { timeout: 60_000 })
    const debugStatus = await page.evaluate(async (targetTime: number) => {
      return await globalThis.window.__EXPORT_RENDERER__?.renderFrameAt?.(targetTime)
    }, time)
    await waitAfterSeek()
    await fs.mkdir(path.dirname(outputPath), { recursive: true })
    await captureFrame(cdp, outputPath, quality)
    return { debugStatus, browserLogs, requestFailures }
  } finally {
    await browser.close()
  }
}

export async function captureMapFrameSequence({
  projectId,
  outputDir,
  renderBaseUrl,
  startTime,
  endTime,
  fps,
  ratio,
  width,
  height,
  quality,
  maxWaitMs,
}: CaptureMapFrameSequenceArgs): Promise<CaptureMapFrameSequenceResult> {
  const playwright = await loadPlaywright()
  const browserLogs: string[] = []
  const requestFailures: string[] = []
  const browser = await playwright.chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
  })

  try {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: 1,
    })
    page.on?.('console', (msg: { type?: () => string; text?: () => string }) => {
      const type = typeof msg.type === 'function' ? msg.type() : 'console'
      const text = typeof msg.text === 'function' ? msg.text() : ''
      browserLogs.push(`${type}: ${text}`)
      if (browserLogs.length > 80) browserLogs.shift()
    })
    page.on?.('requestfailed', (req: { url?: () => string; failure?: () => { errorText?: string } | null }) => {
      const url = typeof req.url === 'function' ? req.url() : ''
      const errorText = typeof req.failure === 'function' ? req.failure()?.errorText ?? '' : ''
      requestFailures.push(`${errorText} ${url}`.trim())
      if (requestFailures.length > 80) requestFailures.shift()
    })
    const cdp = await page.context().newCDPSession(page)
    const params = new URLSearchParams({
      ratio,
      width: String(width),
      height: String(height),
      time: String(Math.max(0, Number(startTime) || 0)),
      maxWaitMs: String(maxWaitMs ?? waitMsForQuality(quality)),
    })
    const url = `${renderBaseUrl.replace(/\/$/, '')}/export/${encodeURIComponent(projectId)}?${params.toString()}`
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.waitForFunction('window.__EXPORT_RENDERER__?.isReady() === true', undefined, { timeout: 60_000 })
    await fs.mkdir(outputDir, { recursive: true })

    const duration = Math.max(0, endTime - startTime)
    const frameCount = Math.max(1, Math.ceil(duration * fps))
    const frames: CaptureMapFrameSequenceResult['frames'] = []
    for (let i = 0; i < frameCount; i++) {
      const t = roundTime(startTime + i / fps)
      const debugStatus = await page.evaluate(async (targetTime: number) => {
        return await globalThis.window.__EXPORT_RENDERER__?.renderFrameAt?.(targetTime)
      }, t)
      await waitAfterSeek()
      const framePath = path.join(outputDir, `${String(i + 1).padStart(6, '0')}-t${String(t).replace('.', '_')}.jpg`)
      await captureFrame(cdp, framePath, quality)
      frames.push({ index: i + 1, time: t, path: framePath, debugStatus })
    }
    await fs.writeFile(path.join(outputDir, 'debug.json'), JSON.stringify({ frames, browserLogs, requestFailures }, null, 2))
    return { frameCount, frames, browserLogs, requestFailures }
  } finally {
    await browser.close()
  }
}

async function captureFrame(cdp: CdpSessionLike, framePath: string, quality: ExportJob['options']['quality']) {
  const result = await cdp.send('Page.captureScreenshot', {
    format: 'jpeg',
    quality: quality === 'high' ? 95 : quality === 'draft' ? 82 : 90,
    fromSurface: true,
    captureBeyondViewport: false,
  }) as { data: string }
  await fs.writeFile(framePath, Buffer.from(result.data, 'base64'))
}

async function isCancelled(job: ExportJob, readJob?: ReadJob) {
  if (job.status === 'cancelled') return true
  if (!readJob) return false
  const latest = await readJob(job.id).catch(() => null)
  if (latest?.status === 'cancelled') {
    job.status = 'cancelled'
    return true
  }
  return false
}

async function update(job: ExportJob, writeJob: WriteJob, patch: Partial<ExportJob>) {
  Object.assign(job, patch)
  await writeJob(job)
}

async function loadPlaywright(): Promise<PlaywrightModule> {
  try {
    const dynamicImport = new Function('specifier', 'return import(specifier)') as (specifier: string) => Promise<unknown>
    return await dynamicImport('playwright-core') as PlaywrightModule
  } catch {
    throw new Error('playwright-core is not installed. Run `npm install -D playwright-core` before executing export jobs.')
  }
}

function exportUrl(baseUrl: string, job: ExportJob) {
  const params = new URLSearchParams({
    ratio: job.options.ratio,
    width: String(job.options.width),
    height: String(job.options.height),
    time: String(job.options.startTime),
    duration: String(job.options.endTime),
    maxWaitMs: String(waitMsForQuality(job.options.quality)),
  })
  return `${baseUrl.replace(/\/$/, '')}/export/${encodeURIComponent(job.projectId)}?${params.toString()}`
}

function waitMsForQuality(quality: ExportJob['options']['quality']) {
  if (quality === 'draft') return 120
  if (quality === 'high') return 600
  return 300
}

async function waitAfterSeek() {
  const ms = Number(process.env.EXPORT_FRAME_EXTRA_SETTLE_MS ?? 0)
  if (ms > 0) await waitMs(ms)
}

async function waitMs(ms: number) {
  if (ms > 0) await new Promise(resolve => setTimeout(resolve, ms))
}
