import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MEDIA_START_LEAD_MS } from '@shared/live'
import { createProject } from '@shared/model/factory'
import type { MediaAsset } from '@shared/model/types'
import { loadProject, unloadProject, useProjectStore } from '../store/projectStore'
import { mediaSetLoop, playMedia, tickMedia } from './liveActions'
import { live } from './liveStore'

const asset = (id: string, kind: MediaAsset['kind'], durationSec: number | null): MediaAsset => ({
  id,
  name: id,
  kind,
  fileName: `${id}.webm`,
  originalName: `${id}.webm`,
  mimeType: kind === 'audio' ? 'audio/wav' : 'video/webm',
  sizeBytes: 1,
  width: 1920,
  height: 1080,
  durationSec,
  thumbnail: null,
  importedAt: new Date(0).toISOString()
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  const p = createProject('Test')
  p.media = { clip: asset('clip', 'video', 10), song: asset('song', 'audio', 5) }
  loadProject({ project: p, path: 'C:/x', repairs: [], recoveredFrom: null })
  live.set({ media: null, mediaContext: null, cursor: null, black: false })
})
afterEach(() => {
  vi.useRealTimers()
  unloadProject()
})

describe('when a video ends', () => {
  it('clears the cue so the output goes to black', () => {
    playMedia('clip')
    vi.setSystemTime(1_000_000 + 5_000)
    tickMedia()
    expect(live.get().media?.mediaId).toBe('clip')
    // Ten seconds of video after the start lead.
    vi.setSystemTime(1_000_000 + MEDIA_START_LEAD_MS + 10_100)
    tickMedia()
    expect(live.get().media).toBeNull()
    // Black comes from an empty program, not the Black button: the next take shows normally.
    expect(live.get().black).toBe(false)
  })

  it('stops finished audio too, but never ends a looping video', () => {
    playMedia('song')
    vi.setSystemTime(1_000_000 + MEDIA_START_LEAD_MS + 5_100)
    tickMedia()
    expect(live.get().media).toBeNull()

    playMedia('clip')
    mediaSetLoop(true)
    vi.setSystemTime(1_000_000 + 60_000)
    tickMedia()
    expect(live.get().media).toMatchObject({ mediaId: 'clip', playing: true, loop: true })
  })

  it('keeps a video started with Loop going, and ends it once looping is turned off', () => {
    playMedia('clip', null, true)
    vi.setSystemTime(1_000_000 + MEDIA_START_LEAD_MS + 25_000)
    tickMedia()
    expect(live.get().media).toMatchObject({ mediaId: 'clip', loop: true })
    // 25 s in is 5 s into the third pass; turned off there, it plays to the end of that pass.
    mediaSetLoop(false)
    vi.setSystemTime(1_000_000 + MEDIA_START_LEAD_MS + 25_000 + 4_000)
    tickMedia()
    expect(live.get().media?.mediaId).toBe('clip')
    vi.setSystemTime(1_000_000 + MEDIA_START_LEAD_MS + 25_000 + 5_100)
    tickMedia()
    expect(live.get().media).toBeNull()
  })
})

describe('a video with an end time', () => {
  it('starts at its start time and clears at its end time', () => {
    const p = useProjectStore.getState().project
    if (!p) throw new Error('no project')
    loadProject({ project: { ...p, media: { ...p.media, clip: { ...asset('clip', 'video', 10), startSec: 2, endSec: 4 } } }, path: 'C:/x', repairs: [], recoveredFrom: null })
    playMedia('clip')
    expect(live.get().media?.anchorPos).toBe(2)
    vi.setSystemTime(1_000_000 + MEDIA_START_LEAD_MS + 1_500)
    tickMedia()
    expect(live.get().media).not.toBeNull()
    vi.setSystemTime(1_000_000 + MEDIA_START_LEAD_MS + 2_100)
    tickMedia()
    expect(live.get().media).toBeNull()
  })
})
