import { describe, expect, it } from 'vitest'
import { animationStates, moveAnimation, slideAnimation, textLines } from './animations'
import { createSlide } from './factory'
import type { ElementAnimation, Slide, TextElement } from './types'

const canvas = { width: 1920, height: 1080 }
const anim = (order: number, patch: Partial<ElementAnimation> = {}): ElementAnimation => ({ effect: 'fade', trigger: 'click', order, durationMs: 500, delayMs: 0, ...patch })

function slideWith(...texts: { id: string; text: string; animation?: ElementAnimation }[]): Slide {
  const slide = createSlide(canvas, 'x')
  const base = slide.elements[0] as TextElement
  slide.elements = texts.map((t) => ({ ...base, ...t }))
  return slide
}

describe('slide animations', () => {
  it('runs in animation order, not layer order', () => {
    const slide = slideWith({ id: 'a', text: 'A', animation: anim(2) }, { id: 'b', text: 'B', animation: anim(1) }, { id: 'c', text: 'static' })
    const plan = slideAnimation(slide)
    expect(plan.clicks).toBe(2)
    expect(plan.items.map((i) => [i.elementId, i.step])).toEqual([
      ['b', 1],
      ['a', 2]
    ])
  })

  it('times "with previous" and "after previous"', () => {
    const slide = slideWith(
      { id: 'a', text: 'A', animation: anim(1) },
      { id: 'b', text: 'B', animation: anim(2, { trigger: 'with', delayMs: 100 }) },
      { id: 'c', text: 'C', animation: anim(3, { trigger: 'after' }) }
    )
    const plan = slideAnimation(slide)
    expect(plan.clicks).toBe(1)
    expect(plan.items.map((i) => [i.elementId, i.step, i.delayMs])).toEqual([
      ['a', 1, 0],
      ['b', 1, 100],
      ['c', 1, 600]
    ])
  })

  it('plays animations before the first click when the slide comes up', () => {
    const slide = slideWith({ id: 'a', text: 'Title', animation: anim(1, { trigger: 'after' }) }, { id: 'b', text: 'B', animation: anim(2) })
    const plan = slideAnimation(slide)
    expect(plan.clicks).toBe(1)
    const start = animationStates(plan, 0, true)
    expect(start.get('a')).toMatchObject({ shown: true, animate: true })
    expect(start.get('b')).toMatchObject({ shown: false })
  })

  it('reveals text one line at a time, skipping blank lines', () => {
    const slide = slideWith({ id: 'a', text: 'One\n\nTwo\nThree\n', animation: anim(1, { byLine: true }) })
    expect(textLines('One\n\nTwo\nThree\n')).toEqual(['One', '', 'Two', 'Three'])
    const plan = slideAnimation(slide)
    expect(plan.clicks).toBe(3)
    const s = animationStates(plan, 2, true)
    expect(s.get('a:0')).toMatchObject({ shown: true, animate: false })
    expect(s.get('a:2')).toMatchObject({ shown: true, animate: true })
    expect(s.get('a:3')).toMatchObject({ shown: false })
  })

  it('moves an animation earlier or later', () => {
    const slide = slideWith({ id: 'a', text: 'A', animation: anim(1) }, { id: 'b', text: 'B', animation: anim(2) })
    moveAnimation(slide, 'b', -1)
    expect(slideAnimation(slide).items.map((i) => i.elementId)).toEqual(['b', 'a'])
  })

  it('ignores hidden elements', () => {
    const slide = slideWith({ id: 'a', text: 'A', animation: anim(1) })
    ;(slide.elements[0] as TextElement).hidden = true
    expect(slideAnimation(slide).clicks).toBe(0)
  })
})
