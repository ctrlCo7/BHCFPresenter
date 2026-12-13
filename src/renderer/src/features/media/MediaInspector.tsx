/**
 * Inspect a media item: its details, its name, and for videos and audio the part that plays
 * (start and end time). Start/end apply wherever the item is played: Play, Play on Loop,
 * playlists and live backgrounds.
 */
import { Film, Image as ImageIcon, Music, Play, RotateCcw, Scissors } from 'lucide-react'
import { createElement, useEffect, useRef, useState, type ReactElement } from 'react'
import { mediaUrl } from '@shared/media'
import type { Id, MediaAsset } from '@shared/model/types'
import { dialogs, toast } from '../../store/overlayStore'
import { applyChange, useProjectStore } from '../../store/projectStore'
import { formatBytes, formatDuration, refreshVideoThumbnail } from './mediaActions'

/** "1:23.4" (or "1:02:03.4") for a time in seconds. */
export function formatTime(sec: number): string {
  const s = Math.max(0, sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rest = (s % 60).toFixed(1).padStart(4, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`
}

/** Reads "83.5", "1:23.5" or "1:02:03" as seconds; null when it isn't a time. */
export function parseTime(text: string): number | null {
  const t = text.trim()
  if (!t) return null
  const parts = t.split(':')
  if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0)
}

function TimeField({ value, placeholder, onChange }: { value: number | null; placeholder: string; onChange: (sec: number | null) => void }): ReactElement {
  const [text, setText] = useState(value === null ? '' : formatTime(value))
  useEffect(() => setText(value === null ? '' : formatTime(value)), [value])
  const commit = (): void => {
    const sec = parseTime(text)
    if (text.trim() === '') onChange(null)
    else if (sec === null) setText(value === null ? '' : formatTime(value))
    else onChange(sec)
  }
  return (
    <input
      className="input inspect-time"
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') commit()
      }}
    />
  )
}

function Inspector({ id, close }: { id: Id; close: () => void }): ReactElement {
  const asset = useProjectStore((s) => s.project?.media[id])
  const playerRef = useRef<HTMLVideoElement>(null)
  const [name, setName] = useState(asset?.name ?? '')
  const [start, setStart] = useState(asset?.startSec ?? 0)
  const [end, setEnd] = useState<number | null>(asset?.endSec ?? null)
  const [current, setCurrent] = useState(asset?.startSec ?? 0)
  const [fileDuration, setFileDuration] = useState<number | null>(asset?.durationSec ?? null)
  const [previewing, setPreviewing] = useState(false)
  const [poster, setPoster] = useState(true)

  if (!asset) return <p className="muted">This media item was removed.</p>
  const timed = asset.kind !== 'image'
  const duration = fileDuration
  const Icon = asset.kind === 'video' ? Film : asset.kind === 'audio' ? Music : ImageIcon
  const effectiveEnd = end ?? duration
  const invalid = timed && ((effectiveEnd !== null && start >= effectiveEnd - 0.1) || (duration !== null && start >= duration))
  const pct = (t: number): number => (duration ? Math.max(0, Math.min(100, (t / duration) * 100)) : 0)

  const seek = (t: number): void => {
    const el = playerRef.current
    if (el) el.currentTime = Math.max(0, duration ? Math.min(t, duration) : t)
  }
  const previewFromStart = (): void => {
    const el = playerRef.current
    if (!el) return
    el.currentTime = start
    setPreviewing(true)
    void el.play().catch(() => undefined)
  }
  const onTime = (): void => {
    const el = playerRef.current
    if (!el) return
    setCurrent(el.currentTime)
    // "Preview from Start" stops at the end time, like the live cue does.
    if (previewing && end !== null && el.currentTime >= end) {
      el.pause()
      setPreviewing(false)
    }
  }

  const save = (): void => {
    if (invalid) return
    const trimmedName = name.trim() || asset.name
    const newStart = timed && start > 0.05 ? Math.round(start * 10) / 10 : undefined
    const newEnd = timed && end !== null && (duration === null || end < duration - 0.05) ? Math.round(end * 10) / 10 : undefined
    const startChanged = newStart !== asset.startSec
    applyChange('Edit media', (d) => {
      const m = d.media[id]
      if (!m) return
      m.name = trimmedName
      if (newStart !== undefined) m.startSec = newStart
      else delete m.startSec
      if (newEnd !== undefined) m.endSec = newEnd
      else delete m.endSec
    })
    if (asset.kind === 'video' && startChanged && poster) void refreshVideoThumbnail(asset, newStart ?? 1)
    toast.success('Media updated', timed && (newStart !== undefined || newEnd !== undefined) ? `Plays ${formatTime(newStart ?? 0)} – ${newEnd !== undefined ? formatTime(newEnd) : 'end'}` : undefined)
    close()
  }

  const info: [string, string][] = [
    ['Type', `${asset.kind[0]?.toUpperCase()}${asset.kind.slice(1)} · ${asset.mimeType}`],
    ...(asset.width && asset.height ? [['Size', `${asset.width} × ${asset.height}`] as [string, string]] : []),
    ...(timed ? [['Length', duration ? formatDuration(duration) : 'Unknown'] as [string, string]] : []),
    ['File size', formatBytes(asset.sizeBytes)],
    ['Original file', asset.originalName],
    ['Imported', new Date(asset.importedAt).toLocaleString()]
  ]

  return (
    <div className="inspect">
      <div className="inspect-main">
        <div className="inspect-preview">
          {asset.kind === 'image' ? (
            <img src={mediaUrl(asset.fileName)} alt="" draggable={false} />
          ) : (
            <video
              ref={playerRef}
              src={mediaUrl(asset.fileName)}
              controls
              preload="metadata"
              playsInline
              className={asset.kind === 'audio' ? 'audio' : undefined}
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration
                if (Number.isFinite(d) && d > 0) setFileDuration(d)
                e.currentTarget.currentTime = start
              }}
              onTimeUpdate={onTime}
              onSeeked={onTime}
              onPause={() => setPreviewing(false)}
            />
          )}
        </div>
        <div className="inspect-info">
          <label className="inspect-label">
            Name
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          </label>
          <dl>
            {info.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd title={v}>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {timed && (
        <div className="inspect-trim">
          <div className="inspect-trim-head">
            <Scissors size={14} /> <b>Play only part of it</b>
            <span className="muted">Used for Play, Play on Loop, playlists and live backgrounds. The file itself is not changed.</span>
          </div>
          <div
            className="inspect-range"
            title="Click to move the preview here"
            onPointerDown={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              if (duration) seek(((e.clientX - r.left) / r.width) * duration)
            }}
          >
            <div className="inspect-range-sel" style={{ left: `${pct(start)}%`, width: `${Math.max(0, pct(effectiveEnd ?? duration ?? 0) - pct(start))}%` }} />
            <div className="inspect-range-now" style={{ left: `${pct(current)}%` }} />
          </div>
          <div className="inspect-trim-row">
            <span className="inspect-trim-label">Start</span>
            <TimeField value={start} placeholder="0:00.0" onChange={(v) => setStart(v ?? 0)} />
            <button className="btn" onClick={() => setStart(Math.round(current * 10) / 10)} title="Start where the preview is now">
              Set to {formatTime(current)}
            </button>
            <span className="inspect-trim-label">End</span>
            <TimeField value={end} placeholder={duration ? `${formatTime(duration)} (end)` : 'End of file'} onChange={setEnd} />
            <button className="btn" onClick={() => setEnd(Math.round(current * 10) / 10)} title="Stop where the preview is now">
              Set to {formatTime(current)}
            </button>
          </div>
          <div className="inspect-trim-row">
            <button className="btn" onClick={previewFromStart}>
              <Play size={13} /> Preview from Start
            </button>
            <button
              className="btn ghost"
              onClick={() => {
                setStart(0)
                setEnd(null)
              }}
            >
              <RotateCcw size={13} /> Play the whole file
            </button>
            {asset.kind === 'video' && (
              <label className="inspect-check">
                <input type="checkbox" checked={poster} onChange={(e) => setPoster(e.target.checked)} /> Use the start frame as the thumbnail
              </label>
            )}
          </div>
          {invalid && <div className="inspect-error">The start time must be before the end time.</div>}
        </div>
      )}

      <div className="inspect-foot">
        <span className="muted">
          <Icon size={13} /> {asset.fileName}
        </span>
        <span style={{ flex: 1 }} />
        <button className="btn" onClick={close}>
          Cancel
        </button>
        <button className="btn primary" disabled={invalid} onClick={save}>
          Save
        </button>
      </div>
    </div>
  )
}

export function openMediaInspector(id: Id): void {
  void dialogs.custom<void>({ title: 'Inspect Media', width: 820, render: (close) => createElement(Inspector, { id, close: () => close(null) }) })
}

/** "0:12.0 – 1:30.0" when an item plays only part of its file. */
export function trimLabel(asset: MediaAsset): string | null {
  if (asset.startSec === undefined && asset.endSec === undefined) return null
  return `${formatTime(asset.startSec ?? 0)} – ${asset.endSec !== undefined ? formatTime(asset.endSec) : 'end'}`
}
