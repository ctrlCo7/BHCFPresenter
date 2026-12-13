import { describe, expect, it } from 'vitest'
import { clipRange, mediaPosition, type MediaPlayback } from './live'

const cue = (patch: Partial<MediaPlayback>): MediaPlayback => ({
  cueId: 1,
  mediaId: 'm',
  playing: true,
  anchorPos: 0,
  anchorAt: 0,
  loop: false,
  volume: 1,
  muted: false,
  fit: 'contain',
  ...patch
})

describe('start and end times (Inspect)', () => {
  it('plays the whole file when nothing is set', () => {
    expect(clipRange({}, 60)).toEqual({ start: 0, end: 60 })
    expect(mediaPosition(cue({}), 10_000, 60)).toBe(10)
    expect(mediaPosition(cue({}), 90_000, 60)).toBe(60)
    expect(mediaPosition(cue({ loop: true }), 70_000, 60)).toBe(10)
  })

  it('stops at the end time', () => {
    const m = cue({ startSec: 12, endSec: 30, anchorPos: 12 })
    expect(mediaPosition(m, 10_000, 60)).toBe(22)
    expect(mediaPosition(m, 40_000, 60)).toBe(30)
  })

  it('loops between the start and end times', () => {
    const m = cue({ startSec: 12, endSec: 30, anchorPos: 12, loop: true })
    // 20 s after starting at 12: past 30, back to 12 + 2.
    expect(mediaPosition(m, 20_000, 60)).toBeCloseTo(14)
  })

  it('ignores times outside the file', () => {
    expect(clipRange({ startSec: 70, endSec: 80 }, 60)).toEqual({ start: 0, end: 60 })
    expect(clipRange({ startSec: 10, endSec: 5 }, 60)).toEqual({ start: 10, end: 60 })
    expect(clipRange({ endSec: 30 }, null)).toEqual({ start: 0, end: 30 })
  })
})

describe('start lead', () => {
  it('holds the start position until the cue starts', () => {
    const m = cue({ anchorPos: 3, anchorAt: 1_000 })
    expect(mediaPosition(m, 600, 60)).toBe(3)
    expect(mediaPosition(m, 2_000, 60)).toBe(4)
  })
})
