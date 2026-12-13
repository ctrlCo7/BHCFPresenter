/**
 * Operator-side live state: what is on screen and how it got there. This is the single
 * source of truth for the program; `livePublisher` turns it (plus the project) into the
 * self-contained LiveState that outputs render.
 */
import { create } from 'zustand'
import type { LiveCapture, MediaPlayback, OutputStatus } from '@shared/live'
import type { Background, Id, TransitionSpec } from '@shared/model/types'
import type { TimerRuntime } from '@shared/timers'

export interface PlaylistContext {
  playlistId: Id
  entryId: Id
}

export interface LiveCursor {
  presentationId: Id
  slideId: Id
  context: PlaylistContext | null
}

export interface LiveOpState {
  /** Slide on screen; null when cleared */
  cursor: LiveCursor | null
  /** Last slide taken, so Next continues after a Clear */
  last: LiveCursor | null
  takeId: number
  /** When the current slide was taken (ms), for auto-advance */
  takenAt: number
  /** Clicks made on the current slide's animations */
  buildStep: number
  /** Play the entrances of the latest click (false after Previous, which just hides) */
  buildAnimate: boolean
  /** Operator paused auto-advance (slides stay until Next) */
  autoAdvancePaused: boolean
  /** Background left on screen after clearing the slide text */
  heldBackground: Background | null
  black: boolean
  logo: boolean
  media: MediaPlayback | null
  /** Live background behind every slide: keeps playing while slides change */
  bgMedia: MediaPlayback | null
  /** Another program's window or a screen, shown live */
  capture: LiveCapture | null
  /** Media-tab playlist position of the current media cue (entryId = media id), so Next continues it */
  mediaContext: PlaylistContext | null
  overlays: Id[]
  timers: Record<Id, TimerRuntime>
  stageMessage: string
  /** Live transition override (null = use slide / presentation / project transitions) */
  transitionOverride: TransitionSpec | null
  masterVolume: number
  outputsActive: boolean
  outputs: OutputStatus[]
}

export const useLiveStore = create<LiveOpState>(() => ({
  cursor: null,
  last: null,
  takeId: 0,
  takenAt: 0,
  buildStep: 0,
  buildAnimate: true,
  autoAdvancePaused: false,
  heldBackground: null,
  black: false,
  logo: false,
  media: null,
  bgMedia: null,
  capture: null,
  mediaContext: null,
  overlays: [],
  timers: {},
  stageMessage: '',
  transitionOverride: null,
  masterVolume: 1,
  outputsActive: false,
  outputs: []
}))

export const live = {
  get: useLiveStore.getState,
  set: useLiveStore.setState
}
