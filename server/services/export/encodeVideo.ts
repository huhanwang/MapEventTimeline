import { spawn } from 'child_process'
import path from 'path'
import type { ExportJob } from './types.js'

export async function encodeFramesToMp4(job: ExportJob, jobDir: string, outputName = 'map.mp4'): Promise<string> {
  const framesPattern = path.join(jobDir, 'frames', '%06d.jpg')
  const outputPath = path.join(jobDir, outputName)
  const preset = job.options.quality === 'high' ? 'slow' : job.options.quality === 'draft' ? 'veryfast' : 'medium'
  const crf = job.options.quality === 'high' ? '16' : job.options.quality === 'draft' ? '24' : '18'

  await runFfmpeg([
    '-y',
    '-framerate', String(job.options.fps),
    '-i', framesPattern,
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-preset', preset,
    '-crf', crf,
    '-movflags', '+faststart',
    outputPath,
  ])

  return outputPath
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const bin = process.env.FFMPEG_BIN || 'ffmpeg'
    const proc = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stderr = ''
    proc.stderr.on('data', chunk => {
      stderr += chunk.toString()
      if (stderr.length > 12000) stderr = stderr.slice(-12000)
    })
    proc.on('error', reject)
    proc.on('close', code => {
      if (code === 0) resolve()
      else reject(new Error(`ffmpeg failed with code ${code}: ${stderr}`))
    })
  })
}
