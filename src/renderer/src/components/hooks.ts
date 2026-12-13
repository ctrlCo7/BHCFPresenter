import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'

/**
 * Returns a function with a stable identity that always calls the latest `fn`.
 * Lets memoised children receive handlers without re-rendering on every parent render.
 */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn)
  useLayoutEffect(() => {
    ref.current = fn
  })
  return useCallback((...args: A) => ref.current(...args), [])
}

/** Values of useSessionState, kept for as long as the app runs. */
const sessionValues = new Map<string, unknown>()

/**
 * Like useState, but the value outlives the component: when the panel is shown again (after
 * switching tabs or between Show and Edit), it starts from where it was left.
 */
export function useSessionState<T>(key: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() =>
    sessionValues.has(key) ? (sessionValues.get(key) as T) : typeof initial === 'function' ? (initial as () => T)() : initial
  )
  useEffect(() => {
    sessionValues.set(key, value)
  }, [key, value])
  return [value, setValue]
}

/** Reads / writes a session value outside React (e.g. a scroll position saved on unmount). */
export const sessionValue = {
  get: <T,>(key: string): T | undefined => sessionValues.get(key) as T | undefined,
  set: (key: string, value: unknown): void => void sessionValues.set(key, value)
}
