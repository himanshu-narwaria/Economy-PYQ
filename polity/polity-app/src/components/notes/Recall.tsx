import { createContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { announce } from '../../lib/a11y'

/** Recall mode: the words that decide a question are hidden, each behind a real button, until they are asked for. */
export interface Recall {
  on: boolean
  open: ReadonlySet<string>
  toggle(key: string): void
}
export const RecallContext = createContext<Recall>({ on: false, open: new Set(), toggle: () => {} })

const KEY = 'polity-notes-recall'
/** Recall mode stays on from chapter to chapter until the app is closed. */
const saved = () => {
  try {
    return sessionStorage.getItem(KEY) === 'on'
  } catch {
    return false
  }
}

/**
 * The switch with its count and "Show all / Hide all", and around it the notes it works on.
 * `keys` are all that can be hidden. `plain` starts with everything in the open, whatever was chosen before: a
 * search leads to a place that must be readable.
 */
export function RecallArea({ keys, plain = false, extra, children }: { keys: string[]; plain?: boolean; extra?: ReactNode; children: ReactNode }) {
  const [on, setOn] = useState(() => !plain && saved())
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    if (plain) setOn(false)
  }, [plain])
  const shown = keys.reduce((n, k) => n + Number(open.has(k)), 0)
  const recall = useMemo(
    () => ({
      on,
      open,
      toggle: (k: string) =>
        setOpen((was) => {
          const next = new Set(was)
          if (!next.delete(k)) next.add(k)
          return next
        }),
    }),
    [on, open],
  )
  const flip = () => {
    setOpen(new Set())
    setOn(!on)
    try {
      sessionStorage.setItem(KEY, on ? 'off' : 'on')
    } catch {
      /* it then lasts for this screen */
    }
  }
  const all = (show: boolean) => {
    setOpen(new Set(show ? keys : []))
    announce(show ? 'Everything is shown.' : 'Everything is hidden again.')
  }
  return (
    <RecallContext.Provider value={recall}>
      {(keys.length > 0 || extra) && (
        <div className={'recall-bar' + (on ? ' is-on' : '')}>
          {keys.length > 0 && (
            <button type="button" role="switch" aria-checked={on} className="switch" onClick={flip}>
              <span className="switch-track" aria-hidden>
                <i />
              </span>
              <span>
                Recall<span className={on ? 'recall-mode' : undefined}> mode</span>
              </span>
            </button>
          )}
          {on ? (
            <>
              <span className="recall-count">
                {shown}
                <span className="recall-of"> of </span>
                {keys.length}
                <span className="wide-only"> shown</span>
              </span>
              <span className="recall-all">
                <button type="button" className="btn btn-quiet btn-small" disabled={shown === keys.length} onClick={() => all(true)}>
                  Show all
                </button>
                <button type="button" className="btn btn-quiet btn-small" disabled={!shown} onClick={() => all(false)}>
                  Hide all
                </button>
              </span>
            </>
          ) : (
            keys.length > 0 && <span className="muted small recall-hint">hides the key words, so that you can test yourself</span>
          )}
          {extra}
        </div>
      )}
      {on && <p className="recall-how">Say what is hidden, then tap it to check.</p>}
      {children}
    </RecallContext.Provider>
  )
}
