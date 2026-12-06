/**
 * Points revealed one by one: a text box set to build line by line shows its lines (points)
 * one per click during live, like bullet builds in PowerPoint. Blank lines are not points.
 */
import type { Slide, TextElement } from './types'

/** The text's lines as drawn (a single trailing line break adds no line). */
export function textLines(text: string): string[] {
  return text.replace(/\n$/, '').split('\n')
}

export const isPoint = (line: string): boolean => line.trim().length > 0

export function buildsLines(el: TextElement): boolean {
  return el.build === 'lines' && !el.hidden
}

export function pointCount(el: TextElement): number {
  return buildsLines(el) ? textLines(el.text).filter(isPoint).length : 0
}

/** Clicks needed to reveal every point of a slide (0 = nothing builds). */
export function slidePointCount(slide: Slide): number {
  let n = 0
  for (const el of slide.elements) if (el.type === 'text') n += pointCount(el)
  return n
}

/**
 * How many points of each building text box are visible after `step` clicks. Boxes reveal in
 * layer order (bottom first), each finishing before the next starts.
 */
export function pointsShownPerElement(slide: Slide, step: number): Map<string, number> {
  const out = new Map<string, number>()
  let before = 0
  for (const el of slide.elements) {
    if (el.type !== 'text' || !buildsLines(el)) continue
    out.set(el.id, Math.max(0, step - before))
    before += pointCount(el)
  }
  return out
}
