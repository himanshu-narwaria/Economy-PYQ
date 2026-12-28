import type { Confidence, Progress, Question } from '../types'
import { isExtra, type BankIndex } from './bank'
import { isScorable, MARK, PENALTY_FRACTION } from './scoring'
import { summarize } from './store'

export interface Tally {
  /** the questions of the first round, and how many of them have been answered */
  total: number
  done: number
  /** extra questions answered (isExtra in lib/bank.ts): counted beside the first round, never against a total */
  extra: number
  /** of all those answered, the ones that show what the student knew: the answer had not been shown before the first try */
  judged: number
  correct: number
}
export const NO_TALLY: Tally = { total: 0, done: 0, extra: 0, judged: 0, correct: 0 }

/** How far the student is, in the same words on every screen: "12 of 25 done", with extra questions "25 of 25 done + 8 extra". */
export const doneText = (t: Tally, word = 'done'): string => `${t.done} of ${t.total} ${word}${t.extra ? ` + ${t.extra} extra` : ''}`

/** Right first tries as a share of first tries. Questions whose answer had been shown first count neither way. */
export function accuracy(t: { judged: number; correct: number }): number | null {
  return t.judged ? t.correct / t.judged : null
}

/**
 * Coverage, and accuracy on the first try at each question. Retrying a question after reading its
 * explanation shows you remember the answer, not that you knew it, so it does not change this number.
 * With `since` (epoch ms) only first tries from then on are counted.
 */
export function tallyBy(questions: Question[], progress: Progress, keyOf: (q: Question) => string, since = 0): Map<string, Tally> {
  const summary = summarize(progress)
  const out = new Map<string, Tally>()
  for (const q of questions) {
    if (!isScorable(q)) continue
    const k = keyOf(q)
    let t = out.get(k)
    if (!t) out.set(k, (t = { ...NO_TALLY }))
    if (!isExtra(q)) t.total += 1
    const s = summary.get(q.id)
    if (!s || s.first.t < since) continue
    if (isExtra(q)) t.extra += 1
    else t.done += 1
    if (!s.seenFirst) t.judged += 1
    if (s.firstCorrect) t.correct += 1
  }
  return out
}

/** The same for one list of questions. */
export const tallyOf = (questions: Question[], progress: Progress, since = 0): Tally => tallyBy(questions, progress, () => '', since).get('') ?? NO_TALLY

/** Answers to questions met before (revision and second tries) from `since` on, and how many were right. */
export function secondTries(bank: BankIndex, progress: Progress, since = 0): { answered: number; right: number } {
  const summary = summarize(progress)
  let answered = 0
  let right = 0
  for (const a of progress.attempts) {
    if (a.correct === null || a.t < since || !bank.byId.has(a.qid) || summary.get(a.qid)?.first === a) continue
    answered++
    if (a.correct) right++
  }
  return { answered, right }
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
