import { mediaBaseName, mediaUrl, PW_BACKGROUNDS_DIR } from '@shared/media'
import type { Id, MediaAsset } from '@shared/model/types'
import { addMediaAssets, addToMediaPlaylist, mediaSharedWith, pwBackgroundsPlaylist, mediaUsage, removeMediaFromProfile, updateMediaAsset } from '../../engine/projectOps'
import { activeProfile } from '../../engine/tree'
import type { ImportMediaResult } from '@shared/ipc'
import { dialogs, dismissToast, errorMessage, toast } from '../../store/overlayStore'
import { applyChange, requireProject, useProjectStore } from '../../store/projectStore'
import { ui } from '../../store/uiStore'

/** Imports files (dialog when `paths` is omitted), adds them to the project and probes metadata. */
export async function importMedia(paths?: string[]): Promise<MediaAsset[]> {
  if (!useProjectStore.getState().project) return []
  if (paths && paths.length > 0) return importPaths(paths)
  try {
    const { imported, skipped } = await window.bhcf.media.import()
    if (imported.length > 0) void addNewMedia(imported, `Import ${imported.length} media file(s)`)
    reportImport(imported.length, skipped)
    return imported
  } catch (err) {
    toast.error('Import failed', errorMessage(err))
    return []
  }
}

/** Files copied at the same time when importing dropped files. */
const IMPORT_CONCURRENCY = 2

/**
 * Imports known paths (dropped files) a couple at a time. Each file shows up in Media as soon
 * as it has been copied, instead of nothing appearing until the last large video is done.
 */
async function importPaths(paths: string[]): Promise<MediaAsset[]> {
  const notice = toast.info(
    paths.length === 1 ? 'Importing 1 file…' : `Importing ${paths.length} files…`,
    'Each file appears in Media as soon as it is copied.',
    10 * 60 * 1000
  )
  const imported: MediaAsset[] = []
  const skipped: ImportMediaResult['skipped'] = []
  const queue = [...paths]
  const worker = async (): Promise<void> => {
    for (let source = queue.shift(); source !== undefined; source = queue.shift()) {
      try {
        const res = await window.bhcf.media.import([source])
        skipped.push(...res.skipped)
        if (res.imported.length > 0 && useProjectStore.getState().project) {
          imported.push(...res.imported)
          const label = res.imported.length === 1 ? `Import ${res.imported[0]?.name}` : `Import ${res.imported.length} media file(s)`
          void addNewMedia(res.imported, label, { select: imported.map((m) => m.id) })
        }
      } catch (err) {
        skipped.push({ path: source, reason: errorMessage(err) })
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(IMPORT_CONCURRENCY, paths.length) }, worker))
  } finally {
    dismissToast(notice)
  }
  reportImport(imported.length, skipped)
  return imported
}

function reportImport(count: number, skipped: ImportMediaResult['skipped']): void {
  if (count > 0) toast.success(`Imported ${count} file(s)`)
  if (skipped.length > 0) {
    const detail = skipped
      .slice(0, 5)
      .map((s) => `${s.path.split(/[\\/]/).pop()}: ${s.reason}`)
      .join('\n')
    toast.warning(`Skipped ${skipped.length} file(s)`, detail)
  }
}

/**
 * Adds freshly created/imported assets to the project, then reads their size/length and makes posters.
 * `pwBackgrounds`: Templates backgrounds, which go into the P&W Backgrounds playlist (hidden from All Media).
 * `select`: media to select afterwards (default: the added assets).
 */
export function addNewMedia(assets: MediaAsset[], label: string, options: { pwBackgrounds?: boolean; select?: Id[] } = {}): Promise<void> {
  applyChange(label, (d) => {
    addMediaAssets(d, assets)
    if (options.pwBackgrounds) addToMediaPlaylist(d, pwBackgroundsPlaylist(d).id, assets.map((a) => a.id))
  })
  if (!options.pwBackgrounds) ui.set({ selectedMediaIds: options.select ?? assets.map((m) => m.id) })
  return Promise.all(assets.map((a) => scheduleMediaJob(a.id, () => probeAndStore(a)))).then(() => flushMediaPatches())
}

/*
 * Background media work (reading size/length, making video posters).
 *
 * Each job opens a video decoder, so running one per imported file at the same time made the
 * whole app stutter when many videos were added. Jobs now run a few at a time, and their results
 * are written to the project in one batched change instead of one change per file.
 */
const MEDIA_JOB_LIMIT = 2
const PATCH_FLUSH_MS = 400
const jobQueue: { run: () => Promise<void>; done: () => void }[] = []
const pendingJobs = new Map<Id, Promise<void>>()
let runningJobs = 0

/** Runs `task` for this media id once, with at most MEDIA_JOB_LIMIT tasks at a time. */
function scheduleMediaJob(id: Id, task: () => Promise<void>): Promise<void> {
  const existing = pendingJobs.get(id)
  if (existing) return existing
  const promise = new Promise<void>((resolve) => {
    jobQueue.push({
      run: task,
      done: () => {
        pendingJobs.delete(id)
        resolve()
      }
    })
  })
  pendingJobs.set(id, promise)
  pumpMediaJobs()
  return promise
}

function pumpMediaJobs(): void {
  while (runningJobs < MEDIA_JOB_LIMIT && jobQueue.length > 0) {
    const job = jobQueue.shift() as (typeof jobQueue)[number]
    runningJobs++
    // Yield between jobs so the UI can paint and respond to input.
    window.setTimeout(() => {
      job
        .run()
        .catch(() => undefined)
        .finally(() => {
          runningJobs--
          job.done()
          pumpMediaJobs()
        })
    }, 0)
  }
}

type MediaPatch = Partial<Pick<MediaAsset, 'width' | 'height' | 'durationSec' | 'thumbnail'>>
const pendingPatches = new Map<Id, MediaPatch>()
let patchTimer: number | null = null

function queueMediaPatch(id: Id, patch: MediaPatch): void {
  pendingPatches.set(id, { ...pendingPatches.get(id), ...patch })
  if (patchTimer === null) patchTimer = window.setTimeout(flushMediaPatches, PATCH_FLUSH_MS)
}

/** Writes all queued metadata / poster results to the project as one change (not in undo history). */
function flushMediaPatches(): void {
  if (patchTimer !== null) {
    window.clearTimeout(patchTimer)
    patchTimer = null
  }
  if (pendingPatches.size === 0 || !useProjectStore.getState().project) return
  const batch = [...pendingPatches]
  pendingPatches.clear()
  applyChange(
    'Media metadata',
    (d) => {
      for (const [id, patch] of batch) {
        const m = d.media[id]
        if (m) Object.assign(m, patch)
      }
    },
    { history: false }
  )
}

interface Probe {
  width: number | null
  height: number | null
  durationSec: number | null
}

/** Reads dimensions / duration using the browser's decoders. */
function probe(asset: MediaAsset): Promise<Probe> {
  const src = mediaUrl(asset.fileName)
  return new Promise((resolve) => {
    const fail = (): void => resolve({ width: null, height: null, durationSec: null })
    const timeout = window.setTimeout(fail, 15000)
    if (asset.kind === 'image') {
      const img = new Image()
      img.onload = () => {
        window.clearTimeout(timeout)
        resolve({ width: img.naturalWidth, height: img.naturalHeight, durationSec: null })
      }
      img.onerror = fail
      img.src = src
      return
    }
    const el = document.createElement(asset.kind === 'video' ? 'video' : 'audio')
    el.preload = 'metadata'
    el.muted = true
    const finish = (): void => {
      window.clearTimeout(timeout)
      const video = el instanceof HTMLVideoElement ? el : null
      resolve({
        width: video?.videoWidth || null,
        height: video?.videoHeight || null,
        durationSec: Number.isFinite(el.duration) ? el.duration : null
      })
      el.removeAttribute('src')
      el.load()
    }
    el.onloadedmetadata = () => {
      if (Number.isFinite(el.duration)) return finish()
      // Streamed/recorded WebM files often report an infinite duration until the decoder
      // reaches the end; seeking far past it makes Chromium compute the real value.
      el.ondurationchange = () => {
        if (Number.isFinite(el.duration)) finish()
      }
      el.currentTime = 1e101
    }
    el.onerror = () => {
      window.clearTimeout(timeout)
      fail()
    }
    el.src = src
  })
}

async function probeAndStore(asset: MediaAsset): Promise<void> {
  const info = await probe(asset)
  if (info.width !== null || info.durationSec !== null) queueMediaPatch(asset.id, info)
  if (asset.kind === 'video') await createVideoThumbnail(asset, info.durationSec)
}

/**
 * A JPEG data URL of one frame about 1 s into a video (earlier for very short clips). The video
 * is unloaded straight after, so no decoder stays busy with it.
 */
export function captureVideoFrame(src: string, duration: number | null = null, width = 480, at?: number): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const video = document.createElement('video')
    video.muted = true
    video.preload = 'auto'
    video.crossOrigin = 'anonymous'
    const release = (): void => {
      window.clearTimeout(timeout)
      video.removeAttribute('src')
      video.load()
    }
    const timeout = window.setTimeout(() => {
      release()
      reject(new Error('timeout'))
    }, 20000)
    video.onloadeddata = () => {
      const d = duration ?? (Number.isFinite(video.duration) ? video.duration : 2)
      video.currentTime = at !== undefined ? Math.min(Math.max(0, at), Math.max(0, d - 0.05)) : Math.min(1, d / 2)
    }
    video.onseeked = () => {
      const h = Math.round((width * (video.videoHeight || 9)) / (video.videoWidth || 16))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = h
      canvas.getContext('2d')?.drawImage(video, 0, 0, width, h)
      release()
      resolve(canvas.toDataURL('image/jpeg', 0.82))
    }
    video.onerror = () => {
      release()
      reject(new Error('decode failed'))
    }
    video.src = src
  })
}

/**
 * Captures a poster frame (about 1 s in) as a JPEG and stores it in media/.thumbs, so media
 * tiles and slide thumbnails show a still instead of loading the whole video.
 */
async function createVideoThumbnail(asset: MediaAsset, duration: number | null): Promise<void> {
  try {
    const dataUrl = await captureVideoFrame(mediaUrl(asset.fileName), duration)
    const thumbnail = await window.bhcf.media.saveThumbnail(asset.id, dataUrl)
    queueMediaPatch(asset.id, { thumbnail })
  } catch (err) {
    window.bhcf.app.log('warn', `Thumbnail for ${asset.name} failed: ${errorMessage(err)}`)
  }
}

/** Remakes a video's poster from the frame at `at` seconds (e.g. its start time set in Inspect). */
export async function refreshVideoThumbnail(asset: MediaAsset, at: number): Promise<void> {
  try {
    const dataUrl = await captureVideoFrame(mediaUrl(asset.fileName), asset.durationSec, 480, at)
    const thumbnail = await window.bhcf.media.saveThumbnail(asset.id, dataUrl)
    applyChange(
      'Media thumbnail',
      (d) => {
        const m = d.media[asset.id]
        // Same file name as before: a new value makes the tiles load the new picture.
        if (m) m.thumbnail = thumbnail
      },
      { history: false }
    )
  } catch (err) {
    window.bhcf.app.log('warn', `Thumbnail for ${asset.name} failed: ${errorMessage(err)}`)
  }
}

/** Generates missing posters for videos imported before thumbnails existed. */
export function ensureVideoThumbnails(): void {
  const p = useProjectStore.getState().project
  if (!p) return
  for (const a of Object.values(p.media)) {
    if (a.kind === 'video' && !a.thumbnail) void scheduleMediaJob(a.id, () => createVideoThumbnail(a, a.durationSec))
  }
}

/** Removes files from the media folder that no media item references any more. */
export async function cleanupUnusedMedia(): Promise<void> {
  const p = requireProject()
  try {
    const files = await window.bhcf.media.listFiles()
    const keep = new Set<string>()
    for (const a of Object.values(p.media)) {
      // Either place: a record can predate the move into P&W Backgrounds (e.g. after undo).
      keep.add(mediaBaseName(a.fileName))
      keep.add(`${PW_BACKGROUNDS_DIR}/${mediaBaseName(a.fileName)}`)
      if (a.thumbnail) keep.add(`.thumbs/${a.thumbnail}`)
    }
    const unused = files.filter((f) => !keep.has(f.name))
    if (unused.length === 0) {
      toast.success('Nothing to clean up', 'Every file in the media folder is in use.')
      return
    }
    const bytes = unused.reduce((n, f) => n + f.sizeBytes, 0)
    const ok = await dialogs.confirm({
      title: 'Clean up media folder',
      message: `Delete ${unused.length} unused file(s) (${formatBytes(bytes)})? Undo cannot bring back deleted files.`,
      confirmLabel: 'Delete files',
      danger: true
    })
    if (!ok) return
    const res = await window.bhcf.media.deleteFiles(unused.map((f) => f.name))
    toast.success(`Deleted ${res.deleted} file(s)`, `Freed ${formatBytes(res.freedBytes)}`)
  } catch (err) {
    toast.error('Clean-up failed', errorMessage(err))
  }
}

export function setAsLogo(id: Id): void {
  applyChange('Set logo', (d) => {
    d.settings.logoMediaId = id
  })
  toast.success('Logo set', 'Press L (or the Logo button) to show it full screen.')
}

export async function deleteMedia(ids: Id[]): Promise<void> {
  if (ids.length === 0) return
  const project = requireProject()
  let slides = 0
  let entries = 0
  for (const id of ids) {
    const u = mediaUsage(project, id)
    slides += u.slides
    entries += u.playlistEntries
  }
  const names = ids.length === 1 ? `"${project.media[ids[0] as Id]?.name}"` : `${ids.length} media items`
  const profile = activeProfile(project)
  const shared = mediaSharedWith(project, ids)
  // Media other profiles still show is only taken out of this one.
  const message = shared.length
    ? `Remove ${names} from the "${profile.name}" profile? ${shared.map((p) => `"${p.name}"`).join(', ')} still use${shared.length === 1 ? 's' : ''} it, so it stays in the project.`
    : `Remove ${names} from the project?${
        slides + entries > 0 ? ` It is used by ${slides} slide(s) and ${entries} media playlist(s); slides will show a missing-media placeholder.` : ''
      }`
  const ok = await dialogs.confirm({ title: 'Remove media', message, confirmLabel: 'Remove', danger: true })
  if (!ok) return
  applyChange('Remove media', (d) => removeMediaFromProfile(d, ids))
  ui.set({ selectedMediaIds: [] })
}

export async function renameMedia(id: Id): Promise<void> {
  const asset = requireProject().media[id]
  if (!asset) return
  const name = await dialogs.prompt({ title: 'Rename media', label: 'Name', defaultValue: asset.name, confirmLabel: 'Rename' })
  if (name?.trim()) applyChange('Rename media', (d) => updateMediaAsset(d, id, { name: name.trim() }))
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let v = bytes / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`
}

export function formatDuration(sec: number | null): string {
  if (sec === null) return ''
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}
