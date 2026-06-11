import express from 'express'
import fs from 'fs/promises'
import fsSync from 'fs'
import multer from 'multer'
import path from 'path'
import { spawn } from 'child_process'
import { fileURLToPath } from 'url'
import type { ExportJob, ExportOptions, OutputRatio } from '../services/export/types.js'
import { captureMapFrame, captureMapFrameSequence, runExportJob } from '../services/export/renderFrames.js'

const router = express.Router()
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(__dirname, '../data')
const PROJECTS_DIR = path.join(DATA_DIR, 'projects')
const EXPORTS_DIR = path.join(DATA_DIR, 'exports')
const REMUX_TMP_DIR = path.join(DATA_DIR, 'recording-remux-tmp')
fsSync.mkdirSync(REMUX_TMP_DIR, { recursive: true })
const remuxUpload = multer({
  dest: REMUX_TMP_DIR,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 },
})

function nanoid(len = 10): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  let result = ''
  for (let i = 0; i < len; i++) result += chars[Math.floor(Math.random() * chars.length)]
  return result
}

function projectFile(id: string) {
  return path.join(PROJECTS_DIR, id, 'project.json')
}

function jobDir(id: string) {
  return path.join(EXPORTS_DIR, id)
}

function jobFile(id: string) {
  return path.join(jobDir(id), 'job.json')
}

function normalizeOptions(raw: Partial<ExportOptions> = {}): ExportOptions {
  const ratio = ['16:9', '9:16', '4:3', '1:1'].includes(String(raw.ratio)) ? raw.ratio as OutputRatio : '16:9'
  const defaultSize = sizeForRatio(ratio)
  const fps = [10, 15, 24, 30].includes(Number(raw.fps)) ? Number(raw.fps) as ExportOptions['fps'] : 15
  const quality = ['draft', 'standard', 'high'].includes(String(raw.quality)) ? raw.quality as ExportOptions['quality'] : 'standard'
  const qualityDefaults = exportTimingDefaults(quality)
  return {
    ratio,
    width: Math.max(1, Math.round(Number(raw.width) || defaultSize.width)),
    height: Math.max(1, Math.round(Number(raw.height) || defaultSize.height)),
    fps,
    format: 'mp4',
    startTime: Math.max(0, Number(raw.startTime) || 0),
    endTime: Math.max(0.1, Number(raw.endTime) || 10),
    includeAudio: raw.includeAudio ?? false,
    quality,
    prewarm: raw.prewarm ?? true,
    warmupStepSeconds: Math.max(0.25, Number(raw.warmupStepSeconds) || qualityDefaults.warmupStepSeconds),
    frameWaitMs: Math.max(0, Math.round(Number(raw.frameWaitMs) || qualityDefaults.frameWaitMs)),
  }
}

function exportTimingDefaults(quality: ExportOptions['quality']) {
  if (quality === 'draft') return { warmupStepSeconds: 2, frameWaitMs: 80 }
  if (quality === 'high') return { warmupStepSeconds: 0.5, frameWaitMs: 300 }
  return { warmupStepSeconds: 1, frameWaitMs: 150 }
}

function sizeForRatio(ratio: OutputRatio) {
  if (ratio === '9:16') return { width: 1080, height: 1920 }
  if (ratio === '4:3') return { width: 1440, height: 1080 }
  if (ratio === '1:1') return { width: 1080, height: 1080 }
  return { width: 1920, height: 1080 }
}

async function writeJob(job: ExportJob) {
  job.updatedAt = new Date().toISOString()
  await fs.writeFile(jobFile(job.id), JSON.stringify(job, null, 2))
}

function startJob(job: ExportJob) {
  void runExportJob({
    job,
    jobDir: jobDir(job.id),
    writeJob,
    readJob,
    renderBaseUrl: process.env.EXPORT_RENDER_BASE_URL ?? 'http://localhost:5174',
  }).catch(error => {
    console.error('Export job failed:', error)
  })
}

async function readJob(id: string): Promise<ExportJob> {
  return JSON.parse(await fs.readFile(jobFile(id), 'utf-8'))
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const bin = process.env.FFMPEG_BIN || 'ffmpeg'
    const proc = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    proc.stderr.on('data', chunk => { stderr += String(chunk) })
    proc.on('error', reject)
    proc.on('close', code => {
      if (code === 0) resolve()
      else reject(new Error(`ffmpeg failed with code ${code}: ${stderr}`))
    })
  })
}

async function cleanupFiles(...files: Array<string | undefined>) {
  await Promise.all(files.filter(Boolean).map(file => fs.rm(file!, { force: true }).catch(() => undefined)))
}

router.post('/', async (req, res) => {
  try {
    const projectId = String(req.body.projectId ?? '')
    if (!projectId) return res.status(400).json({ error: 'projectId is required' })
    const source = await fs.readFile(projectFile(projectId), 'utf-8')

    const id = nanoid(12)
    const now = new Date().toISOString()
    const dir = jobDir(id)
    await fs.mkdir(path.join(dir, 'frames'), { recursive: true })
    await fs.writeFile(path.join(dir, 'project.snapshot.json'), source)

    const job: ExportJob = {
      id,
      projectId,
      status: 'queued',
      progress: 0,
      message: 'Export job queued.',
      options: normalizeOptions(req.body.options),
      createdAt: now,
      updatedAt: now,
    }
    await writeJob(job)
    startJob(job)
    res.json(job)
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Failed to create export job' })
  }
})

router.post('/screenshot', async (req, res) => {
  try {
    const projectId = String(req.body.projectId ?? '')
    if (!projectId) return res.status(400).json({ error: 'projectId is required' })
    await fs.access(projectFile(projectId))

    const id = nanoid(12)
    const options = normalizeOptions({
      ...req.body.options,
      startTime: Number(req.body.time ?? req.body.options?.startTime ?? 0) || 0,
      endTime: Math.max(0.1, (Number(req.body.time ?? req.body.options?.startTime ?? 0) || 0) + 0.1),
    })
    const dir = jobDir(`screenshot-${id}`)
    const outputPath = path.join(dir, 'map-frame.jpg')
    const result = await captureMapFrame({
      projectId,
      outputPath,
      renderBaseUrl: process.env.EXPORT_RENDER_BASE_URL ?? 'http://localhost:5174',
      time: options.startTime,
      ratio: options.ratio,
      width: options.width,
      height: options.height,
      quality: options.quality,
      maxWaitMs: Number(req.body.maxWaitMs) || undefined,
    })
    res.json({
      id,
      projectId,
      time: options.startTime,
      ratio: options.ratio,
      width: options.width,
      height: options.height,
      path: outputPath,
      url: `/api/export-jobs/screenshot-${id}/download`,
      debugStatus: result.debugStatus,
      browserLogs: result.browserLogs,
      requestFailures: result.requestFailures,
    })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to capture screenshot' })
  }
})

router.get('/screenshot-:id/download', async (req, res) => {
  const outputPath = path.join(jobDir(`screenshot-${req.params.id}`), 'map-frame.jpg')
  try {
    await fs.access(outputPath)
    res.download(outputPath)
  } catch {
    res.status(404).json({ error: 'Screenshot not found' })
  }
})

router.post('/frame-sequence', async (req, res) => {
  try {
    const projectId = String(req.body.projectId ?? '')
    if (!projectId) return res.status(400).json({ error: 'projectId is required' })
    await fs.access(projectFile(projectId))

    const options = normalizeOptions(req.body.options)
    const startTime = Math.max(0, Number(req.body.startTime ?? options.startTime) || 0)
    const endTime = Math.max(startTime + 0.1, Number(req.body.endTime ?? options.endTime) || startTime + 10)
    const fps = Math.max(1, Math.min(10, Number(req.body.fps ?? options.fps) || 2))
    const id = nanoid(12)
    const dir = jobDir(`frames-${id}`)
    const result = await captureMapFrameSequence({
      projectId,
      outputDir: dir,
      renderBaseUrl: process.env.EXPORT_RENDER_BASE_URL ?? 'http://localhost:5174',
      startTime,
      endTime,
      fps,
      ratio: options.ratio,
      width: options.width,
      height: options.height,
      quality: options.quality,
      maxWaitMs: Number(req.body.maxWaitMs) || undefined,
    })
    res.json({
      id,
      projectId,
      startTime,
      endTime,
      fps,
      ratio: options.ratio,
      width: options.width,
      height: options.height,
      frameCount: result.frameCount,
      dir,
      frames: result.frames.map(frame => ({
        index: frame.index,
        time: frame.time,
        path: frame.path,
        url: `/api/export-jobs/frames-${id}/${path.basename(frame.path)}`,
        debugStatus: frame.debugStatus,
      })),
      debugUrl: `/api/export-jobs/frames-${id}/debug.json`,
      browserLogs: result.browserLogs,
      requestFailures: result.requestFailures,
    })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to capture frame sequence' })
  }
})

router.get('/frames-:id/:file', async (req, res) => {
  const file = path.basename(String(req.params.file || ''))
  const outputPath = path.join(jobDir(`frames-${req.params.id}`), file)
  try {
    await fs.access(outputPath)
    res.sendFile(outputPath)
  } catch {
    res.status(404).json({ error: 'Frame not found' })
  }
})

router.post('/transcode-recording', remuxUpload.single('file'), async (req, res) => {
  const inputPath = req.file?.path
  const outputPath = inputPath ? `${inputPath}.fixed.mp4` : undefined
  try {
    if (!inputPath || !outputPath) return res.status(400).json({ error: 'file is required' })
    await runFfmpeg([
      '-y',
      '-v', 'warning',
      '-fflags', '+genpts',
      '-i', inputPath,
      '-map', '0:v:0',
      '-map', '0:a?',
      '-vf', 'fps=30,setpts=N/(30*TB),format=yuv420p',
      '-r', '30',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '20',
      '-ar', '48000',
      '-ac', '2',
      '-af', 'aresample=async=1:first_pts=0',
      '-c:a', 'aac',
      '-b:a', '160k',
      '-movflags', '+faststart',
      outputPath,
    ])
    const safeName = path.basename(String(req.file?.originalname || 'recording.webm')).replace(/\.(webm|mp4)$/i, '')
    res.download(outputPath, `${safeName}.mp4`, async () => {
      await cleanupFiles(inputPath, outputPath)
    })
  } catch (error) {
    await cleanupFiles(inputPath, outputPath)
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to transcode recording' })
  }
})

router.get('/:id', async (req, res) => {
  try {
    res.json(await readJob(req.params.id))
  } catch {
    res.status(404).json({ error: 'Export job not found' })
  }
})

router.delete('/:id', async (req, res) => {
  try {
    const job = await readJob(req.params.id)
    if (job.status !== 'completed' && job.status !== 'failed') {
      job.status = 'cancelled'
      job.message = 'Export job cancelled'
      await writeJob(job)
    }
    res.json(job)
  } catch {
    res.status(404).json({ error: 'Export job not found' })
  }
})

router.get('/:id/download', async (req, res) => {
  try {
    const job = await readJob(req.params.id)
    if (job.status !== 'completed' || !job.outputPath) {
      return res.status(404).json({ error: 'Export output is not ready' })
    }
    res.download(job.outputPath)
  } catch {
    res.status(404).json({ error: 'Export job not found' })
  }
})

export default router
