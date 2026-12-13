/**
 * Slide animations, like PowerPoint's entrance effects. Any element can have one; the slide's
 * animations run in their order:
 * - "On click" starts on the next click (Next / Space / clicker / remote),
 * - "With previous" starts together with the animation before it,
 * - "After previous" starts when the animation before it has finished.
 * Animations before the first "On click" play by themselves when the slide comes up.
 * A text box can animate one line at a time: each line (point) then needs its own click.
 */
import type { AnimationEffect, ElementAnimation, Slide, SlideElement, TextElement } from './types'

export const ANIMATION_EFFECTS: { value: AnimationEffect; label: string }[] = [
  { value: 'fade', label: 'Fade in' },
  { value: 'rise', label: 'Rise up' },
  { value: 'drop', label: 'Drop in' },
  { value: 'left', label: 'Fly in from left' },
  { value: 'right', label: 'Fly in from right' },
  { value: 'zoom', label: 'Zoom in' },
  { value: 'wipe', label: 'Wipe' }
]

export const DEFAULT_ANIMATION_MS = 600

/** The text's lines as drawn (a single trailing line break adds no line). */
export function textLines(text: string): string[] {
  return text.replace(/\n$/, '').split('\n')
}

export const isPoint = (line: string): boolean => line.trim().length > 0

/** One thing that appears: a whole element, or one line of a text box animating by line. */
export interface AnimationItem {
  elementId: string
  /** Line index (text by line); null = the whole element */
  line: number | null
  effect: AnimationEffect
  durationMs: number
  /** When it starts after its click (ms) */
  delayMs: number
  /** The click that shows it (0 = plays by itself when the slide comes up) */
  step: number
}

export interface SlideAnimationPlan {
  items: AnimationItem[]
  /** Clicks needed to show everything */
  clicks: number
}

/** Animated elements in animation order (hidden elements don't animate). */
export function animatedElements(slide: Slide): SlideElement[] {
  return slide.elements
    .map((el, index) => ({ el, index }))
    .filter((x) => x.el.animation && !x.el.hidden)
    .sort((a, b) => (a.el.animation as ElementAnimation).order - (b.el.animation as ElementAnimation).order || a.index - b.index)
    .map((x) => x.el)
}

export function slideAnimation(slide: Slide): SlideAnimationPlan {
  const items: AnimationItem[] = []
  let clicks = 0
  let prevStart = 0
  let prevEnd = 0
  for (const el of animatedElements(slide)) {
    const a = el.animation as ElementAnimation
    const lines =
      a.byLine && el.type === 'text'
        ? textLines((el as TextElement).text)
            .map((line, i) => (isPoint(line) ? i : -1))
            .filter((i) => i >= 0)
        : [null]
    if (lines.length === 0) continue
    lines.forEach((line, k) => {
      // After its first line, each line of a "by line" text box waits for its own click.
      const trigger = k === 0 ? a.trigger : 'click'
      let start: number
      if (trigger === 'click') {
        clicks++
        start = a.delayMs
      } else if (trigger === 'with') start = prevStart + a.delayMs
      else start = prevEnd + a.delayMs
      items.push({ elementId: el.id, line, effect: a.effect, durationMs: a.durationMs, delayMs: start, step: clicks })
      prevStart = start
      prevEnd = start + a.durationMs
    })
  }
  return { items, clicks }
}

export function slideClicks(slide: Slide): number {
  return slideAnimation(slide).clicks
}

export function hasAnimations(slide: Slide): boolean {
  return slide.elements.some((el) => el.animation && !el.hidden)
}

/** How an item looks at a given click: hidden, shown, or animating in now. */
export interface ItemState {
  shown: boolean
  /** Play its entrance now (it belongs to the click just made) */
  animate: boolean
  effect: AnimationEffect
  durationMs: number
  delayMs: number
}

/** States of every item at `step`, keyed "elementId" or "elementId:line". */
export function animationStates(plan: SlideAnimationPlan, step: number, animate: boolean): Map<string, ItemState> {
  const out = new Map<string, ItemState>()
  for (const it of plan.items) {
    out.set(it.line === null ? it.elementId : `${it.elementId}:${it.line}`, {
      shown: it.step <= step,
      animate: animate && it.step === step,
      effect: it.effect,
      durationMs: it.durationMs,
      delayMs: it.delayMs
    })
  }
  return out
}

/** Gives the slide's animations the order numbers 1, 2, 3… (keeping their current order). */
export function renumberAnimations(slide: Slide): void {
  animatedElements(slide).forEach((el, i) => {
    if (el.animation) el.animation.order = i + 1
  })
}

/** Moves an element's animation one place earlier (-1) or later (+1). */
export function moveAnimation(slide: Slide, elementId: string, delta: -1 | 1): void {
  const list = animatedElements(slide)
  const i = list.findIndex((el) => el.id === elementId)
  const j = i + delta
  if (i < 0 || j < 0 || j >= list.length) return
  ;[list[i], list[j]] = [list[j] as SlideElement, list[i] as SlideElement]
  list.forEach((el, k) => {
    if (el.animation) el.animation.order = k + 1
  })
}

/** A new animation for an element, placed after the slide's other animations. */
export function newAnimation(slide: Slide, effect: AnimationEffect = 'fade'): ElementAnimation {
  const last = Math.max(0, ...slide.elements.map((el) => el.animation?.order ?? 0))
  return { effect, trigger: 'click', order: last + 1, durationMs: DEFAULT_ANIMATION_MS, delayMs: 0 }
}
