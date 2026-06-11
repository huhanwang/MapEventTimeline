export interface TimelinePlayerOptions {
  getTime: () => number
  setTime: (time: number) => void
  getDuration: () => number
  getPlaying: () => boolean
  setPlaying: (playing: boolean) => void
}

export interface TimelinePlayOptions {
  rate?: number
  endTime?: number
}

export function createTimelinePlayer(options: TimelinePlayerOptions) {
  let rafId: number | null = null
  let lastTimestamp: number | null = null
  let playbackRate = 1
  let playbackEndTime: number | null = null

  function play(playOptions: TimelinePlayOptions = {}) {
    if (options.getPlaying()) return
    const duration = options.getDuration()
    if (options.getTime() >= duration) options.setTime(0)
    playbackRate = Math.max(0.01, Number(playOptions.rate ?? 1) || 1)
    playbackEndTime = playOptions.endTime === undefined
      ? null
      : Math.max(0, Math.min(playOptions.endTime, duration))
    options.setPlaying(true)
    lastTimestamp = null
    rafId = requestAnimationFrame(tick)
  }

  function pause() {
    options.setPlaying(false)
    if (rafId !== null) {
      cancelAnimationFrame(rafId)
      rafId = null
    }
    lastTimestamp = null
    playbackEndTime = null
  }

  function seek(time: number) {
    options.setTime(Math.max(0, Math.min(time, options.getDuration())))
  }

  function tick(timestamp: number) {
    if (!options.getPlaying()) return
    const endTime = playbackEndTime ?? options.getDuration()
    if (lastTimestamp !== null) {
      const delta = ((timestamp - lastTimestamp) / 1000) * playbackRate
      options.setTime(Math.min(options.getTime() + delta, endTime))
      if (options.getTime() >= endTime) {
        pause()
        return
      }
    }
    lastTimestamp = timestamp
    rafId = requestAnimationFrame(tick)
  }

  return { play, pause, seek }
}
