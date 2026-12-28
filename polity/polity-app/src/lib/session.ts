import type { Choice, Confidence, Mark } from '../types'

/** One run through a list of questions: a practice set, a revision round, or a mock review. */
export interface Session {
  kind: 'practice' | 'revision' | 'review'
  title: string
  ids: string[]
  index: number
  /** where it was opened: a list can be opened at any of its questions */
  start?: number
  /** answers given in this session (pre-filled for a mock review) */
  answered: Record<string, { choice: Choice | null; confidence: Confidence | null; marks?: Record<string, Mark> }>
  /** where "Exit" goes back to */
  back: string
  /** questions already logged as skipped in this set, so coming back to the set does not count them twice */
  skipped?: string[]
  /** questions whose answer was looked at without answering: it stays in sight, and they are not "skipped" */
  shown?: string[]
  /** questions that were in revision when the set was opened: they are asked in recall mode, also after a visit elsewhere */
  revising?: string[]
}

const KEY = 'polity-session'

/**
 * Two copies: one for this tab, so that a reload brings back this tab's own set and not one opened in another
 * tab since; and one for the browser, so that the last set can be continued after the tab was closed.
 */
const copies: (() => Storage)[] = [() => sessionStorage, () => localStorage]

export function saveSession(s: Session) {
  const raw = JSON.stringify(s)
  for (const copy of copies) {
    try {
      copy().setItem(KEY, raw)
    } catch {
      /* the session then lasts until the page is closed */
    }
  }
  current = s
}

let current: Session | null = null

export function loadSession(): Session | null {
  for (const copy of copies) {
    if (current) return current
    try {
      const raw = copy().getItem(KEY)
      if (raw) current = JSON.parse(raw) as Session
    } catch {
      /* ignore */
    }
  }
  return current
}

export function startSession(s: Omit<Session, 'index' | 'answered'> & Partial<Pick<Session, 'index' | 'answered'>>) {
  saveSession({ answered: {}, ...s, index: s.index ?? 0, start: s.index ?? 0 })
}

/**
 * Before a new set replaces one that is part done, ask. Answers are saved either way; what would be
 * lost is the place in the set and the questions not reached yet. With every question done there is nothing to lose.
 */
export function okToReplace(): boolean {
  const s = loadSession()
  if (!s || s.kind === 'review' || !Array.isArray(s.ids)) return true
  const started = s.index !== (s.start ?? 0) || Object.keys(s.answered ?? {}).length > 0
  if (!started || s.index >= s.ids.length) return true
  if (s.ids.every((id) => s.answered?.[id]?.choice || s.shown?.includes(id))) return true
  if (typeof window === 'undefined' || typeof window.confirm !== 'function') return true
  return window.confirm(
    `Leave “${s.title}” at question ${s.index + 1} of ${s.ids.length}? Your answers so far are saved; only your place in that set is lost.`,
  )
}

export function clearSession() {
  const mine = current && JSON.stringify(current)
  current = null
  for (const copy of copies) {
    try {
      // the browser's copy may by now be the set of another tab: that one stays
      if (copy === copies[0] || !mine || copy().getItem(KEY) === mine) copy().removeItem(KEY)
    } catch {
      /* ignore */
    }
  }
}

/** An open set that still has questions left, for the "Continue" button. */
export function openSession(exists: (id: string) => boolean): Session | null {
  const s = validSession(exists)
  return s && s.kind !== 'review' && s.index < s.ids.length ? s : null
}

/**
 * The saved set with any question that no longer exists removed, and the position moved to match.
 * Returns null when nothing usable is left. Saves the cleaned set back if anything changed.
 */
export function validSession(exists: (id: string) => boolean): Session | null {
  const s = loadSession()
  if (!s || !Array.isArray(s.ids)) return null
  const ids = s.ids.filter(exists)
  if (ids.length === s.ids.length) return s
  if (!ids.length) {
    clearSession()
    return null
  }
  const before = s.ids.slice(0, Math.min(s.index, s.ids.length)).filter(exists).length
  const answered: Session['answered'] = {}
  for (const [id, a] of Object.entries(s.answered ?? {})) if (exists(id)) answered[id] = a
  const cleaned: Session = { ...s, ids, index: Math.min(before, ids.length), answered }
  saveSession(cleaned)
  return cleaned
}
