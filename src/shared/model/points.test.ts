import { describe, expect, it } from 'vitest'
import { createSlide } from './factory'
import { pointsShownPerElement, slidePointCount, textLines } from './points'
import type { TextElement } from './types'

const canvas = { width: 1920, height: 1080 }

describe('points revealed one by one', () => {
  it('counts non-blank lines of building text boxes only', () => {
    const slide = createSlide(canvas, 'Title')
    const a = { ...(slide.elements[0] as TextElement), id: 'a', text: 'One\n\nTwo\nThree\n', build: 'lines' as const }
    const b = { ...a, id: 'b', text: 'Four\nFive' }
    const plain = { ...a, id: 'c', build: undefined, text: 'Not a point\nEither' }
    slide.elements = [plain, a, b]
    expect(textLines(a.text)).toEqual(['One', '', 'Two', 'Three'])
    expect(slidePointCount(slide)).toBe(5)
    // Box a reveals fully before box b starts.
    expect([...pointsShownPerElement(slide, 4)]).toEqual([
      ['a', 4],
      ['b', 1]
    ])
    expect([...pointsShownPerElement(slide, 0)]).toEqual([
      ['a', 0],
      ['b', 0]
    ])
  })

  it('ignores hidden boxes', () => {
    const slide = createSlide(canvas, 'A\nB')
    slide.elements = [{ ...(slide.elements[0] as TextElement), build: 'lines', hidden: true }]
    expect(slidePointCount(slide)).toBe(0)
  })
})
