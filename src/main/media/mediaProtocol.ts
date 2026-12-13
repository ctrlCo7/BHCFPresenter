/**
 * `bhcf-media://project/<fileName>` serves files from the open project's media folder.
 *
 * Implements HTTP range requests itself so <video>/<audio> can seek and stream large files
 * without loading them into memory, and refuses anything that resolves outside the folder.
 */
import { createReadStream, promises as fs } from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { app, protocol } from 'electron'
import { MEDIA_PROTOCOL, mediaTypeFor, PW_BACKGROUNDS_DIR } from '../../shared/media'
import { isInside } from '../util/fsx'

/** Bytes read from disk at a time when streaming media to a player. */
const READ_CHUNK = 1024 * 1024

/** Must run before app 'ready'. */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MEDIA_PROTOCOL,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
    }
  ])
}

function parseRange(header: string, size: number): { start: number; end: number } | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m) return null
  let start: number
  let end: number
  if (m[1] === '' && m[2] !== '') {
    // Suffix range: last N bytes.
    const n = Number(m[2])
    start = Math.max(0, size - n)
    end = size - 1
  } else {
    start = Number(m[1])
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return null
  return { start, end }
}

/** Background videos that come with the app: resources/backgrounds in development, next to the app when packaged. */
export function builtInBackgroundsDir(): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'backgrounds') : path.join(app.getAppPath(), 'resources', 'backgrounds')
}

/**
 * Hosts: "project" = the open project's media folder; "library" = the backgrounds folder on this
 * computer and "builtin" = the backgrounds that come with the app (previews in Templates, streamed
 * without copying).
 */
export function handleMediaProtocol(getMediaDir: () => string | null, getLibraryDir: () => string | null): void {
  protocol.handle(MEDIA_PROTOCOL, async (request) => {
    const url = new URL(request.url)
    const mediaDir = url.host === 'library' ? getLibraryDir() : url.host === 'builtin' ? builtInBackgroundsDir() : getMediaDir()
    if (!mediaDir) return new Response('No folder', { status: 404 })

    let fileName: string
    try {
      fileName = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
    } catch {
      return new Response('Bad request', { status: 400 })
    }
    let filePath = path.resolve(mediaDir, fileName)
    if (!['project', 'library', 'builtin'].includes(url.host) || !isInside(mediaDir, filePath)) return new Response('Forbidden', { status: 403 })

    const statFile = (p: string): Promise<number | null> => fs.stat(p).then((st) => (st.isFile() ? st.size : null), () => null)
    let size = await statFile(filePath)
    if (size === null && url.host === 'project') {
      // Templates backgrounds moved into "P&W Backgrounds/" (or a record from before the move, e.g. after undo).
      const base = path.basename(filePath)
      const alt = fileName.includes('/') ? path.resolve(mediaDir, base) : path.resolve(mediaDir, PW_BACKGROUNDS_DIR, base)
      if (isInside(mediaDir, alt)) {
        size = await statFile(alt)
        if (size !== null) filePath = alt
      }
    }
    if (size === null) return new Response('Not found', { status: 404 })

    const contentType = mediaTypeFor(fileName)?.mimeType ?? 'application/octet-stream'
    // CORS lets the renderer draw video frames to a canvas (poster thumbnails) without tainting it.
    const baseHeaders: Record<string, string> = { 'Content-Type': contentType, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' }
    // SVG is a document format: never let one run scripts or fetch anything, even if opened directly.
    if (contentType === 'image/svg+xml') baseHeaders['Content-Security-Policy'] = "default-src 'none'; img-src data:; style-src 'unsafe-inline'"
    const rangeHeader = request.headers.get('range')

    if (rangeHeader) {
      const range = parseRange(rangeHeader, size)
      if (!range) {
        return new Response(null, { status: 416, headers: { ...baseHeaders, 'Content-Range': `bytes */${size}` } })
      }
      // Large reads: far fewer round trips to the player than the default 64 KB chunks.
      const stream = createReadStream(filePath, { start: range.start, end: range.end, highWaterMark: READ_CHUNK })
      return new Response(Readable.toWeb(stream) as ReadableStream, {
        status: 206,
        headers: {
          ...baseHeaders,
          'Content-Length': String(range.end - range.start + 1),
          'Content-Range': `bytes ${range.start}-${range.end}/${size}`
        }
      })
    }

    const stream = createReadStream(filePath, { highWaterMark: READ_CHUNK })
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      status: 200,
      headers: { ...baseHeaders, 'Content-Length': String(size) }
    })
  })
}
