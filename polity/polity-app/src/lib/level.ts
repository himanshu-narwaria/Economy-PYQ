import type { Progress, Question } from '../types'
import { isExtra } from './bank'
import { isScorable } from './scoring'
import { summarize } from './store'

/** Where the student stands on a chapter, in one word. */
export type Level = 'new' | 'learning' | 'shaky' | 'recovering' | 'strong'
export const LEVEL_TEXT: Record<Level, string> = {
  new: 'Not started',
  learning: 'In progress',
  shaky: 'Needs work',
  recovering: 'Recovering',
  strong: 'Strong',
}

/** The revision step from which a question that was wrong once counts as known: it was right again after days. */
const KNOWN_STEP = 2

/**
 * The label follows what the student can do now, so that it never stays "Needs work" for good because of the first
 * tries of weeks ago:
 *
 * - Strong: most questions of the first round met, and four of five of all that were met known: right at the first try, or
 *   right again in revision after some days. Right again straight after reading the explanation is not enough.
 * - Needs work: fewer than half of the first tries right and not put right since, or fewer than half right now.
 * - Recovering: a weak start, but most of those questions are right now.
 */
export function levelOf(questions: Question[], progress: Progress): Level {
  const summary = summarize(progress)
  const scorable = questions.filter(isScorable)
  const all = scorable.filter((q) => !isExtra(q))
  const met = scorable.flatMap((q) => summary.get(q.id) ?? [])
  if (!met.length) return 'new'
  const share = (n: number) => n / met.length
  const nowRight = share(met.filter((s) => s.status === 'correct').length)
  const firstRight = share(met.filter((s) => s.firstCorrect).length)
  const known = share(
    met.filter((s) => {
      const state = progress.q[s.first.qid]
      return s.status === 'correct' && (s.firstCorrect || !!state?.mastered || (state?.srs?.box ?? 0) >= KNOWN_STEP)
    }).length,
  )
  if (all.filter((q) => summary.has(q.id)).length / all.length >= 0.7 && known >= 0.8) return 'strong'
  if (met.length < Math.min(4, all.length)) return 'learning'
  if (nowRight < 0.5) return 'shaky'
  if (firstRight < 0.5) return nowRight >= 0.7 ? 'recovering' : 'shaky'
  return 'learning'
}
