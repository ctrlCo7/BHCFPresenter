/**
 * A captured window or screen (window capture). Every output window opens its own capture
 * stream from the source id, so no video is streamed between windows. Video only: the
 * window's sound is not captured.
 */
import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { LiveCapture } from '@shared/live'

/** Chromium's desktop-capture constraints (not in the standard MediaStreamConstraints type). */
function desktopConstraints(sourceId: string): MediaStreamConstraints {
  return {
    audio: false,
    video: {
      mandatory: {
        chromeMediaSource: 'desktop',
        chromeMediaSourceId: sourceId,
        maxWidth: 3840,
        maxHeight: 2160,
        maxFrameRate: 30
      }
    }
  } as unknown as MediaStreamConstraints
}

export function CaptureLayer({ capture }: { capture: LiveCapture }): ReactElement {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let stream: MediaStream | null = null
    let cancelled = false
    setError(null)
    navigator.mediaDevices
      .getUserMedia(desktopConstraints(capture.sourceId))
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop())
          return
        }
        stream = s
        s.getVideoTracks()[0]?.addEventListener('ended', () => setError(`"${capture.name}" was closed.`))
        const video = videoRef.current
        if (video) {
          video.srcObject = s
          void video.play().catch(() => undefined)
        }
      })
      .catch(() => {
        if (!cancelled) setError(`Could not capture "${capture.name}". It may have been closed or minimised.`)
      })
    return () => {
      cancelled = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [capture.sourceId, capture.cueId, capture.name])

  return (
    <div className="sr-fill" style={{ background: '#000' }}>
      {error ? (
        <div className="sr-missing">{error}</div>
      ) : (
        <video ref={videoRef} className="sr-fill" style={{ objectFit: capture.fit }} muted autoPlay playsInline />
      )}
    </div>
  )
}
