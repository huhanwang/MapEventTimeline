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
export type OutputRatio = '16:9' | '9:16' | '4:3' | '1:1'

export interface ExportOptions {
  ratio: OutputRatio
  width: number
  height: number
  fps: 10 | 15 | 24 | 30
  format: 'mp4'
  startTime: number
  endTime: number
  includeAudio: boolean
  quality: 'draft' | 'standard' | 'high'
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
