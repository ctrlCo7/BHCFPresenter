import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPresentation, createProject, createSlide } from '@shared/model/factory'
import type { MediaAsset } from '@shared/model/types'
import { loadProject, unloadProject } from '../store/projectStore'
import { clearAll, playMedia, showCapture, stopCapture, take } from './liveActions'
import { live } from './liveStore'

const asset = (id: string, kind: MediaAsset['kind']): MediaAsset => ({
  id,
  name: id,
  kind,
  fileName: `${id}.webm`,
  originalName: `${id}.webm`,
  mimeType: kind === 'audio' ? 'audio/wav' : 'video/webm',
  sizeBytes: 1,
  width: 1920,
  height: 1080,
  durationSec: 10,
  thumbnail: null,
  importedAt: new Date(0).toISOString()
})

let presId = ''
let slideId = ''

beforeEach(() => {
  const p = createProject('Test')
  const pres = createPresentation('Song')
  const slide = createSlide(p.settings.canvas, 'Hello')
  pres.slides = [slide]
  p.presentations[pres.id] = pres
  presId = pres.id
  slideId = slide.id
  p.media = { clip: asset('clip', 'video'), song: asset('song', 'audio') }
  loadProject({ project: p, path: 'C:/x', repairs: [], recoveredFrom: null })
  live.set({ media: null, mediaContext: null, cursor: null, capture: null, black: false })
})
afterEach(() => unloadProject())

describe('window capture', () => {
  it('replaces the slide and a playing video', () => {
    take(presId, slideId)
    playMedia('clip')
    take(presId, slideId)
    showCapture('window:1:0', 'Browser')
    const s = live.get()
    expect(s.capture?.name).toBe('Browser')
    expect(s.cursor).toBeNull()
    expect(s.media).toBeNull()
  })

  it('keeps background audio playing', () => {
    playMedia('song')
    showCapture('window:1:0', 'Browser')
    expect(live.get().media?.mediaId).toBe('song')
  })

  it('is taken down by a slide, a video, Clear All or Stop', () => {
    showCapture('window:1:0', 'Browser')
    take(presId, slideId)
    expect(live.get().capture).toBeNull()

    showCapture('window:1:0', 'Browser')
    playMedia('clip')
    expect(live.get().capture).toBeNull()

    showCapture('window:1:0', 'Browser')
    clearAll()
    expect(live.get().capture).toBeNull()

    showCapture('window:1:0', 'Browser')
    stopCapture()
    expect(live.get().capture).toBeNull()
  })
})
