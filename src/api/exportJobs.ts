export type ExportJobStatus =
  | 'queued'
  | 'preparing'
  | 'warming-up'
  | 'capturing'
  | 'encoding'
  | 'mixing-audio'
  | 'completed'
  | 'failed'
  | 'cancelled'
export type ExportQuality = 'draft' | 'standard' | 'high'
export type ExportFps = 10 | 15 | 24 | 30

export interface ExportOptions {
  ratio: '16:9' | '9:16' | '4:3' | '1:1'
  width: number
  height: number
  fps: ExportFps
  format: 'mp4'
  startTime: number
  endTime: number
  includeAudio: boolean
  quality: ExportQuality
  prewarm: boolean
  warmupStepSeconds: number
  frameWaitMs: number
}

export interface ExportJob {
  id: string
  projectId: string
  status: ExportJobStatus
  progress: number
  message?: string
  outputPath?: string
  error?: string
  options: ExportOptions
  createdAt: string
  updatedAt: string
}

export interface ExportScreenshotResult {
  id: string
  projectId: string
  time: number
  ratio: ExportOptions['ratio']
  width: number
  height: number
  path: string
  url: string
}

export async function createExportJob(projectId: string, options: Partial<ExportOptions>): Promise<ExportJob> {
  const res = await fetch('/api/export-jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId, options }),
  })
  if (!res.ok) throw new Error('Failed to create export job')
  return res.json()
}

export async function createExportScreenshot(
  projectId: string,
  time: number,
  options: Partial<ExportOptions>,
): Promise<ExportScreenshotResult> {
  const res = await fetch('/api/export-jobs/screenshot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId, time, options }),
  })
  if (!res.ok) throw new Error('Failed to create export screenshot')
  return res.json()
}

export async function fetchExportJob(id: string): Promise<ExportJob> {
  const res = await fetch(`/api/export-jobs/${id}`)
  if (!res.ok) throw new Error('Failed to fetch export job')
  return res.json()
}
