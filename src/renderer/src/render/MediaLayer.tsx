/**
 * Full-screen media cue (video, audio or still). Playback follows the shared timeline in
 * MediaPlayback, so the operator's monitor and every output stay in sync without streaming
 * frames. New cues start after a short lead (all windows start together, already loaded); small
 * drift is corrected by nudging the playback speed, and only a real jump (a seek, a loop back
 * to the start time) seeks, because every seek briefly stalls the picture.
 */
import { useEffect, useRef, type ReactElement } from 'react'
import { clipRange, mediaPosition, type MediaPlayback } from '@shared/live'
import { mediaUrl } from '@shared/media'
import type { MediaAsset } from '@shared/model/types'

/** Drift corrected by seeking; anything smaller is corrected by playback speed. */
const SEEK_THRESHOLD_S = 1
/** Drift small enough to leave alone. */
const IN_SYNC_S = 0.08
/** Playback speed while catching up or waiting (±3% is not noticeable). */
const NUDGE = 0.03

export function MediaLayer({
  playback,
  asset,
  audio,
  masterVolume,
  showVideo = true
}: {
  playback: MediaPlayback
  asset: MediaAsset
  /** This window is the audio target */
  audio: boolean
  masterVolume: number
  showVideo?: boolean
}): ReactElement | null {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null)
  const trimmed = playback.startSec !== undefined || playback.endSec !== undefined

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let lastSeek = 0
    const sync = (): void => {
      const now = Date.now()
      const duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : asset.durationSec
      const target = mediaPosition(playback, now, duration)
      const end = clipRange(playback, duration).end
      const ended = !playback.loop && end !== null && target >= end - 0.05
      // Waiting for the cue's start time (its lead): stay paused on the first frame.
      const waiting = playback.playing && now < playback.anchorAt
      let drift = el.currentTime - target
      // A looping video wrapping around isn't drift.
      if (playback.loop && !trimmed && duration) drift = ((((drift + duration / 2) % duration) + duration) % duration) - duration / 2
      // Nothing can be done before the file is loaded, or while a seek is still running.
      if (el.readyState >= 1 && !el.seeking && Math.abs(drift) > SEEK_THRESHOLD_S && now - lastSeek > 1000) {
        el.currentTime = target
        lastSeek = now
        drift = 0
      }
      if (playback.playing && !ended && !waiting) {
        el.playbackRate = Math.abs(drift) > IN_SYNC_S ? (drift > 0 ? 1 - NUDGE : 1 + NUDGE) : 1
        if (el.paused) void el.play().catch(() => undefined)
      } else if (!el.paused) el.pause()
    }
    sync()
    const timer = window.setInterval(sync, 500)
    // Start right on time when the lead ends.
    const lead = playback.anchorAt - Date.now()
    const start = playback.playing && lead > 0 ? window.setTimeout(sync, lead) : undefined
    el.addEventListener('loadedmetadata', sync)
    el.addEventListener('canplay', sync)
    // A trimmed cue must stop (or loop back) right at its end time, not up to half a second later.
    if (trimmed) el.addEventListener('timeupdate', sync)
    return () => {
      window.clearInterval(timer)
      window.clearTimeout(start)
      el.removeEventListener('loadedmetadata', sync)
      el.removeEventListener('canplay', sync)
      el.removeEventListener('timeupdate', sync)
    }
  }, [playback, asset.durationSec])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.muted = !audio || playback.muted
    el.volume = Math.max(0, Math.min(1, playback.volume * masterVolume))
  }, [audio, playback.muted, playback.volume, masterVolume])

  const src = mediaUrl(asset.fileName)
  if (asset.kind === 'image') {
    return <img className="sr-fill media-cue" style={{ objectFit: playback.fit }} src={src} alt="" draggable={false} />
  }
  if (asset.kind === 'audio') {
    // Audio cues are invisible; only the audio target loads them.
    return audio ? <audio ref={ref} src={src} preload="auto" loop={playback.loop && !trimmed} /> : null
  }
  return (
    <video
      ref={ref}
      className="sr-fill media-cue"
      style={{ objectFit: playback.fit, background: '#000', visibility: showVideo ? 'visible' : 'hidden' }}
      src={src}
      preload="auto"
      playsInline
      // Trimmed cues loop between their start and end times (see sync), not over the whole file.
      loop={playback.loop && !trimmed}
    />
  )
}
