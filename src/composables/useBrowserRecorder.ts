import { ref } from 'vue'

export function useBrowserRecorder() {
  const active = ref(false)
  const processing = ref(false)
  const error = ref('')
  const url = ref('')
  const name = ref('recording.mp4')

  let recorder: MediaRecorder | null = null
  let stream: MediaStream | null = null
  let chunks: Blob[] = []

  function clearResult() {
    if (url.value) URL.revokeObjectURL(url.value)
    url.value = ''
    error.value = ''
  }

  async function start() {
    error.value = ''
    if (!navigator.mediaDevices?.getDisplayMedia) {
      error.value = '当前浏览器不支持标签页/窗口录制。'
      return
    }
    if (typeof MediaRecorder === 'undefined') {
      error.value = '当前浏览器不支持 MediaRecorder。'
      return
    }
    clearResult()

    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: true,
      })
      const mimeType = pickRecordingMimeType()
      recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: 12_000_000,
      })
      chunks = []
      active.value = true
      stream.getVideoTracks()[0]?.addEventListener('ended', stop, { once: true })
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data)
      }
      recorder.onstop = () => {
        void finish(recorder!, mimeType)
      }
      recorder.start(1000)
    } catch (err) {
      error.value = err instanceof Error ? err.message : '启动浏览器录制失败。'
      cleanup()
    }
  }

  function stop() {
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop()
      return
    }
    cleanup()
  }

  async function finish(doneRecorder: MediaRecorder, mimeType: string) {
    let rawBlob: Blob | null = null
    processing.value = true
    try {
      if (!chunks.length) {
        error.value = '没有收到录制数据。请确认共享源选择的是目标标签页或包含画面的窗口。'
        return
      }
      const type = doneRecorder.mimeType || mimeType || 'video/webm'
      rawBlob = new Blob(chunks, { type })
      chunks = []
      const ts = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')
      const blob = await transcodeRecording(rawBlob, `recording-${ts}.webm`)
      name.value = `recording-${ts}.mp4`
      url.value = URL.createObjectURL(blob)
    } catch (err) {
      chunks = []
      if (rawBlob?.size) {
        const ts = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')
        name.value = `recording-${ts}.webm`
        url.value = URL.createObjectURL(rawBlob)
        error.value = `录制完成，但 MP4 转码失败，已保留原始 WebM：${err instanceof Error ? err.message : '未知错误'}`
      } else {
        error.value = err instanceof Error ? err.message : '录制完成处理失败。'
      }
    } finally {
      processing.value = false
      cleanup()
    }
  }

  function cleanup() {
    stream?.getTracks().forEach(track => track.stop())
    stream = null
    recorder = null
    active.value = false
  }

  return { active, processing, error, url, name, start, stop, clearResult }
}

function pickRecordingMimeType() {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ]
  return candidates.find(type => MediaRecorder.isTypeSupported(type)) ?? ''
}

async function transcodeRecording(blob: Blob, filename: string): Promise<Blob> {
  const form = new FormData()
  form.append('file', blob, filename)
  const res = await fetch('/api/export-jobs/transcode-recording', { method: 'POST', body: form })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(text || '后端 MP4 转码失败')
  }
  return await res.blob()
}
