/**
 * Plays a slide's animations the way they will run live: click the slide (or Next) for each
 * click, Restart to see it from the start.
 */
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { createElement, useState, type ReactElement } from 'react'
import { slideClicks } from '@shared/model/animations'
import { targetSlide } from '../../engine/elementOps'
import { SlideRenderer } from '../../render/SlideRenderer'
import { dialogs } from '../../store/overlayStore'
import { useProjectStore } from '../../store/projectStore'
import type { EditTarget } from '../../store/uiStore'

const WIDTH = 800

function Preview({ target }: { target: EditTarget }): ReactElement {
  const project = useProjectStore((s) => s.project)
  const [step, setStep] = useState(0)
  const [forward, setForward] = useState(true)
  const [run, setRun] = useState(0)
  const slide = project ? targetSlide(project, target) : undefined
  if (!project || !slide) return <p className="muted">This slide no longer exists.</p>
  const clicks = slideClicks(slide)
  const pres = target.kind === 'slide' ? project.presentations[target.presentationId] : undefined
  const background = target.kind === 'overlay' ? { type: 'none' as const } : (pres?.background ?? project.settings.defaultBackground)
  const go = (d: 1 | -1): void => {
    setForward(d === 1)
    setStep((s) => Math.max(0, Math.min(clicks, s + d)))
  }
  return (
    <div className="anim-preview">
      <div className="anim-preview-stage" onClick={() => go(1)} title="Click for the next animation">
        <SlideRenderer key={run} slide={slide} inheritedBackground={background} canvas={project.settings.canvas} media={project.media} width={WIDTH} mode="preview" buildStep={step} buildAnimate={forward} />
      </div>
      <div className="anim-preview-bar">
        <button
          className="btn"
          onClick={() => {
            setStep(0)
            setForward(true)
            setRun((r) => r + 1)
          }}
        >
          <RotateCcw size={13} /> Restart
        </button>
        <span className="muted">{clicks === 0 ? 'Everything plays by itself (no clicks).' : `Click ${step} of ${clicks}`}</span>
        <span style={{ flex: 1 }} />
        <button className="btn" disabled={step === 0} onClick={() => go(-1)}>
          <ChevronLeft size={14} /> Previous
        </button>
        <button className="btn primary" disabled={step >= clicks} onClick={() => go(1)}>
          Next <ChevronRight size={14} />
        </button>
      </div>
    </div>
  )
}

export function openAnimationPreview(target: EditTarget): void {
  void dialogs.custom<void>({ title: 'Preview Animations', width: WIDTH + 48, render: () => createElement(Preview, { target }) })
}
