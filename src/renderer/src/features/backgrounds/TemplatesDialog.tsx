import { Check, Clapperboard, Film, Globe, Image as ImageIcon, Palette as PaletteIcon, Pencil, Save, Trash2 } from 'lucide-react'
import { createElement, useEffect, useMemo, useState, type ReactElement } from 'react'
import { createSlide } from '@shared/model/factory'
import { applyThemeToElement, applyThemeToPresentation, LYRIC_THEMES, type LyricTheme } from '@shared/model/themes'
import { CUSTOM_THEME_PREFIX, toLyricTheme, type CustomThemeEntry } from '@shared/model/customThemes'
import type { Background, MediaAsset, Project, Slide } from '@shared/model/types'
import { SlideRenderer } from '../../render/SlideRenderer'
import { contextMenu, dialogs, toast } from '../../store/overlayStore'
import { applyChange, useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { useElementWidth } from '../monitor/PreviewMonitor'
import { FolderBackgroundsTab } from './FolderBackgroundsTab'
import { OnlineBackgroundsTab } from './OnlineBackgroundsTab'
import { applyCustomTheme, deleteCustomTheme, loadCustomThemes, renameCustomTheme, saveThemeFromSlide, useCustomThemes } from './customThemeActions'
import './templates.css'

/** 'backgrounds' = the videos and images of the backgrounds folder (My Backgrounds). */
export type TemplatesTab = 'backgrounds' | 'online' | 'themes'

const SAMPLE_BG: Background = { type: 'gradient', gradient: { kind: 'linear', angle: 135, stops: [{ color: '#0f3d22', position: 0 }, { color: '#1e3a8a', position: 1 }] } }

function ThemePreview({
  slide,
  canvas,
  background,
  media = {}
}: {
  slide: Slide
  canvas: { width: number; height: number }
  background?: Background | null
  media?: Record<string, MediaAsset>
}): ReactElement {
  const [ref, width] = useElementWidth<HTMLDivElement>()
  return (
    <div ref={ref} className="tpl-preview">
      {width > 0 && <SlideRenderer slide={slide} inheritedBackground={background && background.type !== 'none' ? background : SAMPLE_BG} canvas={canvas} media={media} width={width} mode="thumbnail" />}
    </div>
  )
}

/** Preview background of a custom theme: its video/image when the open project has it. */
function customPreviewBackground(theme: CustomThemeEntry, project: Project | null): Background | null {
  const m = theme.backgroundMedia
  if (!m) return theme.background
  if (!project?.media[m.sourceMediaId]) return null
  return m.kind === 'video' ? { type: 'video', mediaId: m.sourceMediaId, fit: m.fit, loop: m.loop, muted: m.muted } : { type: 'image', mediaId: m.sourceMediaId, fit: m.fit }
}

/** "My Themes": themes the user saved from their own slides. */
function MyThemes({ project, pres, canvas }: { project: Project | null; pres: Project['presentations'][string] | undefined; canvas: { width: number; height: number } }): ReactElement {
  const themes = useCustomThemes((s) => s.themes)
  const loaded = useCustomThemes((s) => s.loaded)
  useEffect(() => {
    void loadCustomThemes()
  }, [])
  const samples = useMemo(
    () => themes.map((t) => ({ theme: t, background: customPreviewBackground(t, project), slide: themeSample(toLyricTheme(t, undefined), canvas) })),
    [themes, project, canvas]
  )
  const current = pres?.meta.theme
  const menu = (e: React.MouseEvent, t: CustomThemeEntry): void =>
    contextMenu.fromEvent(e, [
      { label: 'Rename…', icon: <Pencil size={14} />, onSelect: () => void renameCustomTheme(t) },
      { label: 'Delete Theme…', icon: <Trash2 size={14} />, danger: true, onSelect: () => void deleteCustomTheme(t) }
    ])

  return (
    <>
      <div className="tpl-section-head">
        <h3>My Themes</h3>
        <button className="btn" onClick={() => void saveThemeFromSlide()} title="Save the text style, position and background of the selected slide as a theme">
          <Save size={13} /> Save Current Slide as Theme
        </button>
      </div>
      {loaded && themes.length === 0 ? (
        <p className="muted tpl-hint">
          No themes of your own yet. Style a slide the way you like (font, colour, position, background) and click <b>Save Current Slide as Theme</b>, or use <b>Save as Theme</b> in the slide editor. Your themes work in every project and are kept when the app updates.
        </p>
      ) : (
        <div className="tpl-grid">
          {samples.map(({ theme, background, slide }) => {
            const isCurrent = current === CUSTOM_THEME_PREFIX + theme.id
            const MediaIcon = theme.backgroundMedia?.kind === 'video' ? Film : ImageIcon
            return (
              <div key={theme.id} className={`tpl-card tpl-theme tpl-custom${isCurrent ? ' current' : ''}`} onContextMenu={(e) => menu(e, theme)}>
                <button className="tpl-custom-apply" disabled={!pres} title={pres ? `Apply to ${pres.name}` : 'Open a presentation first'} onClick={() => pres && void applyCustomTheme(theme, pres.id)}>
                  <ThemePreview slide={slide} canvas={canvas} background={background} media={project?.media} />
                  {theme.backgroundMedia && (
                    <span className="tpl-badge">
                      <MediaIcon size={11} /> {theme.backgroundMedia.kind === 'video' ? 'Video' : 'Image'} background
                    </span>
                  )}
                </button>
                <div className="tpl-name">
                  <span className="tpl-custom-name">{theme.name}</span> {isCurrent && <Check size={13} />}
                  <span style={{ flex: 1 }} />
                  <button className="icon-btn" title="Rename" aria-label={`Rename ${theme.name}`} onClick={() => void renameCustomTheme(theme)}>
                    <Pencil size={13} />
                  </button>
                  <button className="icon-btn" title="Delete" aria-label={`Delete ${theme.name}`} onClick={() => void deleteCustomTheme(theme)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
      <div className="tpl-section-head">
        <h3>Built-in Themes</h3>
      </div>
    </>
  )
}

function themeSample(theme: LyricTheme, canvas: { width: number; height: number }): Slide {
  const s = createSlide(canvas, 'Amazing grace how sweet the sound\nThat saved a wretch like me')
  const el = s.elements[0]
  if (el?.type === 'text') applyThemeToElement(el, theme, canvas)
  return s
}

function ThemesTab(): ReactElement {
  const project = useProjectStore((s) => s.project)
  const activeId = useUiStore((s) => s.activePresentationId)
  const pres = activeId ? project?.presentations[activeId] : undefined
  const canvas = project?.settings.canvas ?? { width: 1920, height: 1080 }
  const samples = useMemo(() => LYRIC_THEMES.map((t) => ({ theme: t, slide: themeSample(t, canvas) })), [canvas])
  const current = pres?.meta.theme

  const apply = (theme: LyricTheme): void => {
    if (!pres || !project) return
    applyChange(`Apply theme ${theme.name}`, (d) => {
      const x = d.presentations[pres.id]
      if (x) applyThemeToPresentation(x, theme, project.settings.canvas)
    })
    toast.success(`Theme applied to ${pres.name}`, theme.background?.type === 'none' ? 'Background set to transparent — play a background video behind it.' : undefined)
  }

  return (
    <div className="tpl-body">
      <p className="muted tpl-hint">
        {pres ? (
          <>
            Click a theme to restyle <b>{pres.name}</b> ({pres.slides.length} slides). Most themes make the background transparent so your live background video shows through; Midnight, Forest Dawn and Paper & Ink bring their own background. Undo with Ctrl+Z.
          </>
        ) : (
          'Open a song or presentation first, then pick a theme here. New songs can choose a theme in the song editor.'
        )}
      </p>
      <MyThemes project={project} pres={pres} canvas={canvas} />
      <div className="tpl-grid">
        {samples.map(({ theme, slide }) => (
          <button key={theme.id} className={`tpl-card tpl-theme${current === theme.id ? ' current' : ''}`} disabled={!pres} onClick={() => apply(theme)}>
            <ThemePreview slide={slide} canvas={canvas} background={theme.background} />
            <div className="tpl-name">
              {theme.name} {current === theme.id && <Check size={13} />}
            </div>
            <div className="muted tpl-desc">{theme.description}</div>
          </button>
        ))}
      </div>
    </div>
  )
}

function Templates({ initial }: { initial: TemplatesTab }): ReactElement {
  const [tab, setTab] = useState<TemplatesTab>(initial)
  return (
    <div className="templates">
      <div className="tpl-tabs">
        <button className={tab === 'backgrounds' ? 'active' : ''} onClick={() => setTab('backgrounds')}>
          <Clapperboard size={14} /> My Backgrounds
        </button>
        <button className={tab === 'online' ? 'active' : ''} onClick={() => setTab('online')} title="Free worship backgrounds from Pexels and Pixabay">
          <Globe size={14} /> Online
        </button>
        <button className={tab === 'themes' ? 'active' : ''} onClick={() => setTab('themes')}>
          <PaletteIcon size={14} /> Lyric Themes
        </button>
      </div>
      {tab === 'backgrounds' ? <FolderBackgroundsTab /> : tab === 'online' ? <OnlineBackgroundsTab /> : <ThemesTab />}
    </div>
  )
}

export function openTemplates(tab: TemplatesTab = 'backgrounds'): void {
  void dialogs.custom<void>({ title: 'Templates', width: 1120, render: () => createElement(Templates, { initial: tab }) })
}
