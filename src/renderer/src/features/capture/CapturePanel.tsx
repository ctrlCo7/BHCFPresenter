/**
 * Window capture: shows another program's window (a browser, Zoom, a game, a video player…)
 * or a whole screen on the outputs. Double-click a window, or select it and click Show Live.
 */
import { AppWindow, Monitor, Radio, RefreshCw, Square } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactElement } from 'react'
import type { CaptureSource } from '@shared/ipc'
import type { MediaFit } from '@shared/model/types'
import { EmptyState, IconButton, PanelHeader } from '../../components/ui/Panel'
import { Select } from '../../components/ui/fields'
import { setCaptureFit, showCapture, stopCapture } from '../../live/liveActions'
import { useLiveStore } from '../../live/liveStore'
import { errorMessage, toast } from '../../store/overlayStore'
import './capture.css'

type Kind = CaptureSource['kind']

export function CapturePanel(): ReactElement {
  const capture = useLiveStore((s) => s.capture)
  const [sources, setSources] = useState<CaptureSource[]>([])
  const [loading, setLoading] = useState(false)
  const [kind, setKind] = useState<Kind>('window')
  const [selected, setSelected] = useState<string | null>(null)
  const [fit, setFit] = useState<MediaFit>(capture?.fit ?? 'contain')

  const refresh = useCallback(async (): Promise<void> => {
    setLoading(true)
    try {
      setSources(await window.bhcf.capture.sources())
    } catch (err) {
      toast.error('Could not list windows', errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    // Windows open and close: refresh when the operator comes back to the app.
    const onFocus = (): void => void refresh()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh])

  const shown = sources.filter((s) => s.kind === kind)
  const chosen = sources.find((s) => s.id === selected)
  const goLive = (s: CaptureSource): void => {
    setSelected(s.id)
    showCapture(s.id, s.name, fit)
  }
  const changeFit = (f: MediaFit): void => {
    setFit(f)
    if (capture) setCaptureFit(f)
  }

  return (
    <section className="capture-panel">
      <PanelHeader title="Window Capture" icon={<AppWindow size={13} />}>
        <div className="seg">
          <button className={`seg-btn${kind === 'window' ? ' active' : ''}`} onClick={() => setKind('window')}>
            Windows
          </button>
          <button className={`seg-btn${kind === 'screen' ? ' active' : ''}`} onClick={() => setKind('screen')}>
            Screens
          </button>
        </div>
        <Select
          value={fit}
          options={[
            { value: 'contain', label: 'Fit (whole window)' },
            { value: 'cover', label: 'Fill (crop to screen)' },
            { value: 'fill', label: 'Stretch' }
          ]}
          onChange={changeFit}
          width={160}
        />
        <IconButton icon={<RefreshCw size={14} className={loading ? 'spin' : undefined} />} title="Refresh the list of windows" onClick={() => void refresh()} />
      </PanelHeader>

      {capture && (
        <div className="capture-live">
          <Radio size={14} />
          <span>
            Live: <b>{capture.name}</b>
          </span>
          <span className="muted">Taking a slide, playing a video or Clear All takes it down.</span>
          <span style={{ flex: 1 }} />
          <button className="btn danger" onClick={stopCapture}>
            <Square size={12} /> Stop Capture
          </button>
        </div>
      )}

      <div className="capture-grid">
        {shown.length === 0 ? (
          <EmptyState icon={kind === 'window' ? <AppWindow size={30} strokeWidth={1.3} /> : <Monitor size={30} strokeWidth={1.3} />} title={loading ? 'Looking for windows…' : `No ${kind === 'window' ? 'windows' : 'screens'} to capture`}>
            <p>
              Open the program you want to show (a browser, Zoom, a video player…), then click Refresh. Minimised windows can't be captured.
              {navigator.userAgent.includes('Mac') && ' On a Mac, allow BHCF Presenter under System Settings › Privacy & Security › Screen Recording.'}
            </p>
          </EmptyState>
        ) : (
          shown.map((s) => {
            const live = capture?.sourceId === s.id
            return (
              <button
                key={s.id}
                className={`capture-tile${selected === s.id ? ' selected' : ''}${live ? ' live' : ''}`}
                title={`${s.name}\nDouble-click to show it live`}
                onClick={() => setSelected(s.id)}
                onDoubleClick={() => goLive(s)}
              >
                <div className="capture-thumb">{s.thumbnail ? <img src={s.thumbnail} alt="" draggable={false} /> : <AppWindow size={28} strokeWidth={1.3} />}</div>
                <div className="capture-name">
                  {s.icon && <img className="capture-icon" src={s.icon} alt="" draggable={false} />}
                  <span>{s.name}</span>
                </div>
                {live && <span className="capture-badge">LIVE</span>}
              </button>
            )
          })
        )}
      </div>

      <div className="capture-foot">
        <span className="muted">{chosen ? chosen.name : 'Select a window, then click Show Live (or double-click it).'} Sound from the window is not captured.</span>
        <button className="btn primary" disabled={!chosen} onClick={() => chosen && goLive(chosen)}>
          <Radio size={13} /> Show Live
        </button>
      </div>
    </section>
  )
}
