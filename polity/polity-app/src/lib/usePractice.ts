import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { Question } from '../types'
import { okToReplace, startSession, type Session } from './session'

/**
 * Opens a list of questions as a practice set and goes to it. "Exit" returns to the current page. From the practice
 * screen itself ("Retry the wrong ones") the new set takes the place of the finished one.
 */
export function usePractice() {
  const navigate = useNavigate()
  const location = useLocation()
  return useCallback(
    (list: Question[], title: string, opts: { kind?: Session['kind']; startAt?: number; back?: string } = {}) => {
      if (!list.length) return
      if (!okToReplace()) return
      startSession({
        kind: opts.kind ?? 'practice',
        title,
        ids: list.map((q) => q.id),
        index: opts.startAt ?? 0,
        back: opts.back ?? location.pathname + location.search,
      })
      navigate('/practice', { replace: location.pathname === '/practice' })
    },
    [navigate, location.pathname, location.search],
  )
}
