import { describe, expect, it } from 'vitest'
import { createPresentation, createProject, createSlide } from './factory'
import { normalizePresentation, normalizeProject, ProjectFormatError } from './normalize'
import type { Project, Profile } from './types'

const active = (p: Project): Profile => p.profiles[p.activeProfileId] as Profile

describe('normalizeProject', () => {
  it('round-trips a valid project unchanged', () => {
    const p = createProject('Church')
    const pres = createPresentation('Song', [createSlide(p.settings.canvas, 'Hello')])
    p.presentations[pres.id] = pres
    active(p).trees.library.push(pres.id)
    const { project, repairs } = normalizeProject(JSON.parse(JSON.stringify(p)))
    expect(repairs).toEqual([])
    expect(project).toEqual(p)
  })

  it('rejects non-project files and newer schemas', () => {
    expect(() => normalizeProject({ hello: 1 })).toThrow(ProjectFormatError)
    expect(() => normalizeProject({ ...createProject('x'), schemaVersion: 99 })).toThrow(/newer version/)
  })

  it('repairs dangling references, cycles and orphans', () => {
    const base = createProject('Broken')
    const p = base as unknown as Record<string, unknown>
    const pres = createPresentation('Orphan')
    p.presentations = { [pres.id]: pres }
    p.folders = {
      f1: { id: 'f1', scope: 'library', name: 'A', childIds: ['f2', 'missing'] },
      f2: { id: 'f2', scope: 'library', name: 'B', childIds: ['f1'] }
    }
    active(base).trees = { library: ['f1', 'f1', 'ghost'], playlists: [] }
    p.playlists = { pl: { id: 'pl', name: 'P', entries: [{ id: 'e', kind: 'presentation', presentationId: 'gone' }] } }
    const { project, repairs } = normalizeProject(p)
    expect(active(project).trees.library).toEqual(['f1', pres.id])
    expect(project.folders.f1?.childIds).toEqual(['f2'])
    expect(project.folders.f2?.childIds).toEqual([])
    // The unfiled playlist is recovered into the first profile.
    expect(project.profiles[project.profileOrder[0] as string]?.trees.playlists).toEqual(['pl'])
    expect(project.playlists.pl?.entries).toEqual([])
    expect(repairs.length).toBeGreaterThan(0)
  })

  it('rejects media file names that try to escape the media folder', () => {
    const p = createProject('M') as unknown as Record<string, unknown>
    p.media = {
      ok: { fileName: 'a.png', kind: 'image' },
      bad: { fileName: '../secret.png', kind: 'image' }
    }
    const { project } = normalizeProject(p)
    expect(Object.keys(project.media)).toEqual(['ok'])
  })
})

describe('slide animations on load', () => {
  it('turns 1.0.14 "reveal lines one by one" into a by-line animation and numbers the order', () => {
    const slide = createSlide({ width: 1920, height: 1080 }, 'One\nTwo')
    const text = { ...slide.elements[0], build: 'lines', buildEffect: 'zoom' }
    const shape = { ...slide.elements[0], id: 'shape', animation: { effect: 'wipe', trigger: 'after', order: 7, durationMs: 300, delayMs: 0 } }
    const raw = { ...slide, elements: [text, shape] }
    const result = normalizePresentation({ ...createPresentation('Talk'), slides: [raw] })
    const [a, b] = result?.presentation.slides[0]?.elements ?? []
    expect(b?.animation).toMatchObject({ effect: 'wipe', trigger: 'after', order: 1 })
    expect(a?.animation).toMatchObject({ effect: 'zoom', trigger: 'click', byLine: true, order: 2 })
    expect(a && 'build' in a).toBe(false)
  })
})
