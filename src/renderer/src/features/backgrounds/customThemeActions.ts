/**
 * Custom lyric themes: save the look of a slide (text style, position, shadow, box, background)
 * and apply it to any presentation. Themes are stored by the main process in
 * Documents\BHCF Presenter\Themes, so they are shared by all projects and survive app updates.
 */
import { create } from 'zustand'
import { customThemeFromSlide, toLyricTheme, type CustomThemeEntry, type CustomThemeMedia } from '@shared/model/customThemes'
import { applyThemeToPresentation } from '@shared/model/themes'
import type { Background, Id, Presentation, Slide, TextElement } from '@shared/model/types'
import { dialogs, errorMessage, toast } from '../../store/overlayStore'
import { applyChange, requireProject } from '../../store/projectStore'
import { ui } from '../../store/uiStore'
import { importMedia } from '../media/mediaActions'

export const useCustomThemes = create<{ themes: CustomThemeEntry[]; loaded: boolean }>(() => ({ themes: [], loaded: false }))

export async function loadCustomThemes(): Promise<void> {
  try {
    useCustomThemes.setState({ themes: await window.bhcf.themes.list(), loaded: true })
  } catch (err) {
    useCustomThemes.setState({ loaded: true })
    toast.error('Could not load your themes', errorMessage(err))
  }
}

/** The slide to save from: the one in the editor (its selected text box first), else the selected slide in Show mode. */
function themeSource(): { pres: Presentation; slide: Slide; el: TextElement; background: Background | null } | null {
  const p = requireProject()
  const s = ui.get()
  let pres: Presentation | undefined
  let slide: Slide | undefined
  const target = s.editTarget
  if (s.mode === 'edit' && target?.kind === 'slide') {
    pres = p.presentations[target.presentationId]
    slide = pres?.slides.find((x) => x.id === target.slideId)
  } else if (s.activePresentationId) {
    pres = p.presentations[s.activePresentationId]
    slide = pres?.slides.find((x) => x.id === s.selectedSlideIds[0]) ?? pres?.slides[0]
  }
  if (!pres || !slide) return null
  const texts = slide.elements.filter((e): e is TextElement => e.type === 'text')
  const el = texts.find((e) => s.mode === 'edit' && s.selectedElementIds.includes(e.id)) ?? texts[0]
  if (!el) return null
  return { pres, slide, el, background: slide.background ?? pres.background ?? null }
}

/** Saves the current slide's look as a new custom theme. */
export async function saveThemeFromSlide(): Promise<void> {
  const src = themeSource()
  if (!src) {
    toast.info('Nothing to save yet', 'Open a slide that has a text box, then try again.')
    return
  }
  const name = await dialogs.prompt({ title: 'Save as Theme', label: 'Theme name', defaultValue: `${src.pres.name} Theme`, confirmLabel: 'Save Theme' })
  if (!name?.trim()) return
  const p = requireProject()
  let media: CustomThemeMedia | null = null
  const bg = src.background
  if (bg?.type === 'image' || bg?.type === 'video') {
    const asset = p.media[bg.mediaId]
    if (asset) {
      media = {
        file: asset.fileName,
        kind: bg.type,
        name: asset.name,
        fit: bg.fit,
        loop: bg.type === 'video' ? bg.loop : true,
        muted: bg.type === 'video' ? bg.muted : true,
        sourceMediaId: asset.id
      }
    }
  }
  const input = customThemeFromSlide(name.trim(), src.el, bg, p.settings.canvas, media)
  try {
    const saved = await window.bhcf.themes.save(input)
    useCustomThemes.setState((s) => ({ themes: [...s.themes, saved] }))
    toast.success(`Theme "${saved.name}" saved`, 'Find it under Theme › My Themes. It works in every project and is kept when the app updates.')
  } catch (err) {
    toast.error('Could not save the theme', errorMessage(err))
  }
}

/** The background a theme puts on a presentation; imports its video/image when the project doesn't have it. */
async function resolveBackground(theme: CustomThemeEntry): Promise<Background | null | undefined> {
  const m = theme.backgroundMedia
  if (!m) return theme.background ?? undefined
  let mediaId: Id | undefined = requireProject().media[m.sourceMediaId] ? m.sourceMediaId : undefined
  if (!mediaId && theme.mediaPath) mediaId = (await importMedia([theme.mediaPath])).find((a) => a.kind === m.kind)?.id
  if (!mediaId) {
    toast.warning('Theme background not found', `The ${m.kind} for "${theme.name}" is missing from the Themes folder; the text style was applied without it.`)
    return undefined
  }
  return m.kind === 'video' ? { type: 'video', mediaId, fit: m.fit, loop: m.loop, muted: m.muted } : { type: 'image', mediaId, fit: m.fit }
}

export async function applyCustomTheme(theme: CustomThemeEntry, presentationId: Id): Promise<void> {
  const background = await resolveBackground(theme)
  const p = requireProject()
  const pres = p.presentations[presentationId]
  if (!pres) return
  applyChange(`Apply theme ${theme.name}`, (d) => {
    const x = d.presentations[presentationId]
    if (x) applyThemeToPresentation(x, toLyricTheme(theme, background), p.settings.canvas)
  })
  toast.success(`Theme applied to ${pres.name}`)
}

export async function renameCustomTheme(theme: CustomThemeEntry): Promise<void> {
  const name = await dialogs.prompt({ title: 'Rename Theme', label: 'Theme name', defaultValue: theme.name, confirmLabel: 'Rename' })
  if (!name?.trim() || name.trim() === theme.name) return
  try {
    await window.bhcf.themes.rename(theme.id, name.trim())
    await loadCustomThemes()
  } catch (err) {
    toast.error('Could not rename the theme', errorMessage(err))
  }
}

export async function deleteCustomTheme(theme: CustomThemeEntry): Promise<void> {
  const ok = await dialogs.confirm({
    title: 'Delete theme',
    message: `Delete the theme "${theme.name}"? Presentations already styled with it keep their look.`,
    confirmLabel: 'Delete',
    danger: true
  })
  if (!ok) return
  try {
    await window.bhcf.themes.remove(theme.id)
    useCustomThemes.setState((s) => ({ themes: s.themes.filter((t) => t.id !== theme.id) }))
  } catch (err) {
    toast.error('Could not delete the theme', errorMessage(err))
  }
}
