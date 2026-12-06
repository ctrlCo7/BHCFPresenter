import { describe, expect, it } from 'vitest'
import { customThemeFromSlide, normalizeCustomTheme, toLyricTheme } from './customThemes'
import { createSlide } from './factory'
import type { TextElement } from './types'

const canvas = { width: 1920, height: 1080 }

function textBox(): TextElement {
  const el = createSlide(canvas, 'Hello').elements[0] as TextElement
  el.frame = { x: 192, y: 540, width: 960, height: 270 }
  el.style = { ...el.style, color: '#ffcc00', fontSize: 72 }
  return el
}

describe('custom themes', () => {
  it('stores the text box as fractions and scales it to any canvas', () => {
    const input = customThemeFromSlide('Gold', textBox(), { type: 'color', color: '#112233' }, canvas, null)
    expect(input.frame).toEqual({ x: 0.1, y: 0.5, width: 0.5, height: 0.25 })
    const theme = toLyricTheme({ ...input, id: 't1', createdAt: '' }, input.background)
    expect(theme.id).toBe('custom:t1')
    expect(theme.frame({ width: 1280, height: 720 })).toEqual({ x: 128, y: 360, width: 640, height: 180 })
    expect(theme.style.color).toBe('#ffcc00')
    expect(theme.background).toEqual({ type: 'color', color: '#112233' })
  })

  it('keeps video backgrounds as a file, never as a project media id', () => {
    const media = { file: 'loop.mp4', kind: 'video' as const, name: 'Loop', fit: 'cover' as const, loop: true, muted: true, sourceMediaId: 'm1' }
    const input = customThemeFromSlide('Loop', textBox(), { type: 'video', mediaId: 'm1', fit: 'cover', loop: true, muted: true }, canvas, media)
    expect(input.background).toBeNull()
    expect(input.backgroundMedia).toEqual(media)
  })

  it('validates themes read from disk', () => {
    expect(normalizeCustomTheme(null)).toBeNull()
    expect(normalizeCustomTheme({ name: 'No id' })).toBeNull()
    const t = normalizeCustomTheme({ id: 'abc', name: '  Mine ', background: { type: 'image', mediaId: 'x', fit: 'cover' }, backgroundMedia: { file: '', kind: 'video' } })
    expect(t?.name).toBe('Mine')
    expect(t?.background).toBeNull()
    expect(t?.backgroundMedia).toBeNull()
    expect(t?.style.fontSize).toBeGreaterThan(0)
  })
})
