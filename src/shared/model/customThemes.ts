/**
 * Custom lyric themes: a look saved from a slide (text style, text box position, shadow, box
 * and background) that can be applied to any presentation in any project.
 *
 * They are kept outside projects and outside the app, in Documents\BHCF Presenter\Themes, so
 * app updates never touch them. A video or image background is copied into that folder too.
 */
import { normBackground, normTextStyle } from './normalize'
import type { LyricTheme } from './themes'
import type { Background, CanvasSize, MediaFit, Rect, Shadow, TextElement, TextStyle } from './types'

export interface CustomThemeMedia {
  /** File name inside the Themes media folder (or, when saving, the project media file name) */
  file: string
  kind: 'image' | 'video'
  name: string
  fit: MediaFit
  loop: boolean
  muted: boolean
  /** The media item the theme was saved from; reused when the open project still has it */
  sourceMediaId: string
}

export interface CustomTheme {
  id: string
  name: string
  createdAt: string
  style: TextStyle
  /** Text box position as fractions (0..1) of the canvas, so it fits any canvas size */
  frame: Rect
  shadow: Shadow | null
  /** Box behind the text, null = none */
  fill: string | null
  padding: number
  /** Colour, gradient or transparent background; null = leave the presentation's background as is */
  background: Background | null
  /** Video or image background (copied into the Themes folder) */
  backgroundMedia: CustomThemeMedia | null
}

/** A saved theme as listed to the renderer, with the absolute path of its background file. */
export interface CustomThemeEntry extends CustomTheme {
  mediaPath: string | null
}

/** What the renderer sends to save a theme (id and date are assigned on save). */
export type CustomThemeInput = Omit<CustomTheme, 'id' | 'createdAt'>

export const CUSTOM_THEME_PREFIX = 'custom:'

const round = (n: number): number => Math.round(n * 10000) / 10000

/** Builds a theme from a slide's text box and background. */
export function customThemeFromSlide(name: string, el: TextElement, background: Background | null, canvas: CanvasSize, media: CustomThemeMedia | null): CustomThemeInput {
  const mediaBg = background?.type === 'image' || background?.type === 'video'
  return {
    name,
    style: { ...el.style },
    frame: {
      x: round(el.frame.x / canvas.width),
      y: round(el.frame.y / canvas.height),
      width: round(el.frame.width / canvas.width),
      height: round(el.frame.height / canvas.height)
    },
    shadow: el.shadow ? { ...el.shadow } : null,
    fill: el.fill,
    padding: el.padding,
    background: mediaBg ? null : background,
    backgroundMedia: mediaBg ? media : null
  }
}

/** The theme in the form the built-in themes use. `background`: resolved background (undefined = leave as is). */
export function toLyricTheme(t: CustomTheme, background: Background | null | undefined): LyricTheme {
  return {
    id: CUSTOM_THEME_PREFIX + t.id,
    name: t.name,
    description: 'Your theme',
    style: t.style,
    frame: (c) => ({
      x: Math.round(t.frame.x * c.width),
      y: Math.round(t.frame.y * c.height),
      width: Math.max(1, Math.round(t.frame.width * c.width)),
      height: Math.max(1, Math.round(t.frame.height * c.height))
    }),
    shadow: t.shadow,
    fill: t.fill,
    padding: t.padding,
    background
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const str = (v: unknown, d: string): string => (typeof v === 'string' ? v : d)
const frac = (v: unknown, d: number): number => Math.min(1.5, Math.max(-0.5, num(v, d)))
const FITS = ['contain', 'cover', 'fill'] as const

/** Validates a theme read from disk or sent by the renderer. */
export function normalizeCustomTheme(v: unknown, idRequired = true): CustomTheme | null {
  if (!isObj(v)) return null
  const id = typeof v.id === 'string' && /^[\w-]{1,64}$/.test(v.id) ? v.id : null
  if (idRequired && !id) return null
  const f = isObj(v.frame) ? v.frame : {}
  const sh = isObj(v.shadow) ? v.shadow : null
  const m = isObj(v.backgroundMedia) ? v.backgroundMedia : null
  const bg = normBackground(v.background)
  return {
    id: id ?? '',
    name: str(v.name, 'My Theme').trim().slice(0, 80) || 'My Theme',
    createdAt: str(v.createdAt, new Date().toISOString()),
    style: normTextStyle(v.style),
    frame: { x: frac(f.x, 0.06), y: frac(f.y, 0.08), width: Math.max(0.01, frac(f.width, 0.88)), height: Math.max(0.01, frac(f.height, 0.84)) },
    shadow: sh
      ? { enabled: sh.enabled !== false, color: str(sh.color, 'rgba(0,0,0,0.5)'), blur: Math.max(0, num(sh.blur, 8)), offsetX: num(sh.offsetX, 0), offsetY: num(sh.offsetY, 4) }
      : null,
    fill: typeof v.fill === 'string' ? v.fill : null,
    padding: Math.max(0, num(v.padding, 0)),
    // Media backgrounds are kept in backgroundMedia, never as a project media id.
    background: bg && bg.type !== 'image' && bg.type !== 'video' ? bg : null,
    backgroundMedia:
      m && typeof m.file === 'string' && m.file && (m.kind === 'image' || m.kind === 'video')
        ? {
            file: m.file,
            kind: m.kind,
            name: str(m.name, 'Background'),
            fit: FITS.includes(m.fit as (typeof FITS)[number]) ? (m.fit as MediaFit) : 'cover',
            loop: m.loop !== false,
            muted: m.muted !== false,
            sourceMediaId: str(m.sourceMediaId, '')
          }
        : null
  }
}
