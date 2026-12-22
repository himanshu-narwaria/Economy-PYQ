import type { Confidence, Progress, Question } from '../types'
import type { BankIndex } from './bank'
import { isScorable, MARK, PENALTY_FRACTION } from './scoring'
import { summarize } from './store'

export interface Tally {
  total: number
  attempted: number
  correct: number
}

export function accuracy(t: { attempted: number; correct: number }): number | null {
  return t.attempted ? t.correct / t.attempted : null
}

/**
 * Coverage, and accuracy on the first try at each question. Retrying a question after reading its
 * explanation shows you remember the answer, not that you knew it, so it does not change this number.
 */
export function tallyBy(questions: Question[], progress: Progress, keyOf: (q: Question) => string): Map<string, Tally> {
  const summary = summarize(progress)
  const out = new Map<string, Tally>()
  for (const q of questions) {
    if (!isScorable(q)) continue
    const k = keyOf(q)
    let t = out.get(k)
    if (!t) out.set(k, (t = { total: 0, attempted: 0, correct: 0 }))
    t.total += 1
    const s = summary.get(q.id)
    if (s) {
      t.attempted += 1
      if (s.firstCorrect) t.correct += 1
    }
  }
  return out
}

export interface ConfidenceRow {
  level: Confidence
  attempts: number
  correct: number
  /** marks actually gained or lost on these attempts */
  net: number
}

/**
 * Only the first answer to each question counts. Revision and retries come after you have seen the answer,
 * so counting them would make guesses look better than they are.
 */
export function confidenceStats(bank: BankIndex, progress: Progress): ConfidenceRow[] {
  const rows: Record<Confidence, ConfidenceRow> = {
    sure: { level: 'sure', attempts: 0, correct: 0, net: 0 },
    fair: { level: 'fair', attempts: 0, correct: 0, net: 0 },
    guess: { level: 'guess', attempts: 0, correct: 0, net: 0 },
  }
  for (const s of summarize(progress).values()) {
    const a = s.first
    if (s.seenFirst || !a.confidence || a.correct === null || !bank.byId.has(a.qid)) continue
    const r = rows[a.confidence]
    r.attempts += 1
    if (a.correct) {
      r.correct += 1
      r.net += MARK
    } else {
      r.net -= MARK * PENALTY_FRACTION
    }
  }
  return [rows.sure, rows.fair, rows.guess]
}

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  sure: 'Sure',
  fair: 'Fairly sure',
  guess: 'Guess',
}

/** With four options and a one-third penalty, an answer pays off above 25 percent accuracy. */
export const BREAK_EVEN = 0.25

export function pct(n: number | null): string {
  return n === null ? '–' : Math.round(n * 100) + '%'
}
