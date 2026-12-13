/**
 * Slide drawing. `SlideContent` draws a slide at its logical canvas size (absolute children);
 * `SlideRenderer` wraps it in a GPU-scaled viewport. The same code draws thumbnails, the
 * editor canvas, the preview/program monitors and the output windows, so what the operator
 * sees is exactly what goes out.
 */
import { createContext, memo, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactElement } from 'react'
import { mediaUrl, thumbnailUrl } from '@shared/media'
import type { Background, CanvasSize, Id, MediaAsset, Slide, SlideElement, TextElement } from '@shared/model/types'
import { animationStates, slideAnimation, textLines, type ItemState } from '@shared/model/animations'
import { hasTokens, resolveTokens, type TimerView } from '@shared/timers'
import { boxShadowFilter, fillCss, gradientCss, textCss, textShadowCss, VERTICAL_JUSTIFY } from './css'
import { fittedFontSize } from './textFit'
import './render.css'

/**
 * thumbnail: static frames; editor: static, but full quality; preview: static too (every playing
 * video holds a hardware decoder, and the Program monitor already shows the motion);
 * output: playback with sound where allowed.
 */
export type RenderMode = 'thumbnail' | 'editor' | 'preview' | 'output'

/** Live timers for {timer:Name} / {clock} text tokens. */
export const TimersContext = createContext<TimerView[]>([])

function useNow(active: boolean, intervalMs = 250): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const t = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(t)
  }, [active, intervalMs])
  return now
}

function MissingMedia({ label }: { label: string }): ReactElement {
  return <div className="sr-missing">{label}</div>
}

function VideoView({
  asset,
  fit,
  loop,
  muted,
  mode,
  style
}: {
  asset: MediaAsset
  fit: string
  loop: boolean
  muted: boolean
  mode: RenderMode
  style?: CSSProperties
}): ReactElement {
  const plays = mode === 'output'
  if (!plays && asset.thumbnail) {
    return <img className="sr-fill" style={{ objectFit: fit as CSSProperties['objectFit'], ...style }} src={thumbnailUrl(asset.thumbnail)} alt="" draggable={false} decoding="async" />
  }
  return (
    <video
      className="sr-fill"
      style={{ objectFit: fit as CSSProperties['objectFit'], ...style }}
      // When not playing, a media fragment shows a representative frame.
      src={plays ? mediaUrl(asset.fileName) : `${mediaUrl(asset.fileName)}#t=0.5`}
      autoPlay={plays}
      loop={loop}
      muted={muted}
      playsInline
      preload={plays ? 'auto' : 'metadata'}
    />
  )
}

export function BackgroundView({ bg, media, mode }: { bg: Background; media: Record<Id, MediaAsset>; mode: RenderMode }): ReactElement | null {
  switch (bg.type) {
    case 'none':
      return null
    case 'color':
      return <div className="sr-fill" style={{ backgroundColor: bg.color }} />
    case 'gradient':
      return <div className="sr-fill" style={{ backgroundImage: gradientCss(bg.gradient) }} />
    case 'image': {
      const asset = media[bg.mediaId]
      if (!asset) return <MissingMedia label="Missing background image" />
      return <img className="sr-fill" style={{ objectFit: bg.fit }} src={mediaUrl(asset.fileName)} alt="" draggable={false} decoding="async" />
    }
    case 'video': {
      const asset = media[bg.mediaId]
      if (!asset) return <MissingMedia label="Missing background video" />
      return <VideoView asset={asset} fit={bg.fit} loop={bg.loop} muted mode={mode} />
    }
  }
}

/** Animation states of a live slide, keyed "elementId" or "elementId:line" (see animations.ts). */
type AnimStates = ReadonlyMap<string, ItemState>

/** Class + style for something that animates in: hidden, entering now, or already shown. */
function animProps(st: ItemState | undefined): { className: string; style?: CSSProperties } {
  if (!st) return { className: '' }
  if (!st.shown) return { className: ' sr-anim-hidden' }
  if (!st.animate) return { className: '' }
  return { className: ` sr-anim-in sr-anim-${st.effect}`, style: { animationDuration: `${st.durationMs}ms`, animationDelay: `${st.delayMs}ms` } }
}

/**
 * Lines of a text box that animates one line at a time. Hidden lines keep their space, so the
 * layout (and auto-fit size) never jumps.
 */
function AnimatedLines({ text, elementId, states }: { text: string; elementId: string; states: AnimStates }): ReactElement {
  return (
    <>
      {textLines(text).map((line, i) => {
        const a = animProps(states.get(`${elementId}:${i}`))
        return (
          <div key={i} className={`sr-line${a.className}`} style={a.style}>
            {line || '\u00a0'}
          </div>
        )
      })}
    </>
  )
}

function TextView({ el, states }: { el: TextElement; states?: AnimStates }): ReactElement {
  const timers = useContext(TimersContext)
  const tokens = hasTokens(el.text)
  const now = useNow(tokens)
  const text = tokens ? resolveTokens(el.text, timers, now) : el.text
  const fontSize = fittedFontSize(tokens ? { ...el, text } : el)
  const byLine = !!states && !!el.animation?.byLine
  return (
    <div className={`sr-text${el.overflow ? ' overflow' : ''}`} style={{ padding: el.padding, backgroundColor: el.fill ?? undefined, justifyContent: VERTICAL_JUSTIFY[el.style.verticalAlign] }}>
      <div className="sr-text-inner" style={{ ...textCss(el.style, fontSize), textShadow: textShadowCss(el.shadow) }}>
        {byLine && states ? <AnimatedLines text={text} elementId={el.id} states={states} /> : text}
      </div>
    </div>
  )
}

export function ElementView({
  el,
  media,
  mode,
  audio,
  states
}: {
  el: SlideElement
  media: Record<Id, MediaAsset>
  mode: RenderMode
  audio: boolean
  /** Live animation states (undefined = everything shown, e.g. thumbnails and the editor) */
  states?: AnimStates
}): ReactElement | null {
  if (el.hidden) return null
  const frame: CSSProperties = {
    left: el.frame.x,
    top: el.frame.y,
    width: el.frame.width,
    height: el.frame.height,
    opacity: el.opacity,
    transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined
  }
  let content: ReactElement
  switch (el.type) {
    case 'text':
      content = <TextView el={el} states={states} />
      break
    case 'shape':
      content = (
        <div
          className="sr-fill"
          style={{
            ...fillCss(el.fill),
            borderRadius: el.shape === 'ellipse' ? '50%' : el.cornerRadius,
            border: el.strokeWidth > 0 ? `${el.strokeWidth}px solid ${el.strokeColor}` : undefined,
            filter: boxShadowFilter(el.shadow)
          }}
        />
      )
      break
    case 'image': {
      const asset = media[el.mediaId]
      content = asset ? (
        <img className="sr-fill" style={{ objectFit: el.fit, filter: boxShadowFilter(el.shadow) }} src={mediaUrl(asset.fileName)} alt="" draggable={false} decoding="async" />
      ) : (
        <MissingMedia label="Missing image" />
      )
      break
    }
    case 'video': {
      const asset = media[el.mediaId]
      content = asset ? (
        <VideoView asset={asset} fit={el.fit} loop={el.loop} muted={!(audio && mode === 'output' && !el.muted)} mode={mode} style={{ filter: boxShadowFilter(el.shadow) }} />
      ) : (
        <MissingMedia label="Missing video" />
      )
      break
    }
  }
  // A whole element that animates in: wrapped, so its rotation and opacity stay as set.
  const whole = states?.get(el.id)
  if (whole) {
    const a = animProps(whole)
    return (
      <div className="sr-element" style={frame}>
        <div className={`sr-anim${a.className}`} style={a.style}>
          {content}
        </div>
      </div>
    )
  }
  return (
    <div className="sr-element" style={frame}>
      {content}
    </div>
  )
}

export interface SlideContentProps {
  slide: Slide
  /** Background to draw underneath; null draws none (e.g. overlays, separate background layer) */
  background: Background | null
  media: Record<Id, MediaAsset>
  mode: RenderMode
  /** This instance may play element audio */
  audio?: boolean
  /** Element ids not to draw (e.g. the text box being edited in place) */
  hiddenIds?: ReadonlySet<Id>
  /** Live: clicks made on this slide's animations (undefined = show everything, no animation) */
  buildStep?: number
  /** Play the entrance of the animations belonging to `buildStep` (false after going back) */
  buildAnimate?: boolean
}

/** A slide at logical canvas size; position it inside a scaled stage. */
export const SlideContent = memo(function SlideContent({ slide, background, media, mode, audio = false, hiddenIds, buildStep, buildAnimate = true }: SlideContentProps): ReactElement {
  const live = buildStep !== undefined
  const plan = useMemo(() => (live ? slideAnimation(slide) : null), [slide, live])
  const states = useMemo(() => (plan && buildStep !== undefined ? animationStates(plan, buildStep, buildAnimate) : undefined), [plan, buildStep, buildAnimate])
  return (
    <>
      {background && <BackgroundView bg={background} media={media} mode={mode} />}
      {slide.elements.map((el) => (hiddenIds?.has(el.id) ? null : <ElementView key={el.id} el={el} media={media} mode={mode} audio={audio} states={states} />))}
    </>
  )
})

export interface SlideRendererProps {
  slide: Slide
  /** Fallback background when the slide has none (presentation → project default) */
  inheritedBackground: Background
  canvas: CanvasSize
  media: Record<Id, MediaAsset>
  /** Rendered width in CSS px; height follows the canvas aspect ratio */
  width: number
  mode: RenderMode
  /** Play the slide's animations up to this click (animation preview) */
  buildStep?: number
  buildAnimate?: boolean
}

export const SlideRenderer = memo(function SlideRenderer({ slide, inheritedBackground, canvas, media, width, mode, buildStep, buildAnimate }: SlideRendererProps): ReactElement {
  const scale = width / canvas.width
  const height = Math.round(canvas.height * scale)
  const bg = slide.background ?? inheritedBackground
  return (
    <div className={`sr-viewport${bg.type === 'none' ? ' sr-transparent' : ''}`} style={{ width, height }} title={bg.type === 'none' ? 'Transparent background — the live background video shows through' : undefined}>
      <div className="sr-stage" style={{ width: canvas.width, height: canvas.height, transform: `scale(${scale})` }}>
        <SlideContent slide={slide} background={bg} media={media} mode={mode} buildStep={buildStep} buildAnimate={buildAnimate} />
      </div>
    </div>
  )
})
