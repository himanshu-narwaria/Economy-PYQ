import type { Progress, WhyWrong } from '../types'
import type { BankIndex } from './bank'
import { isScorable, MARK, PENALTY_FRACTION } from './scoring'
import { summarize } from './store'

export interface FormatRow {
  format: string
  /** questions answered at least once (first answers only) */
  answered: number
  right: number
  /** marks gained or lost on those first answers */
  net: number
  /** times the student chose to skip a question of this format */
  skipped: number
}

/** First-try accuracy and net marks by question format: which formats to attempt and which to skip. */
export function formatStats(bank: BankIndex, progress: Progress): FormatRow[] {
  const rows = new Map<string, FormatRow>()
  const row = (f: string) => {
    let r = rows.get(f)
    if (!r) rows.set(f, (r = { format: f, answered: 0, right: 0, net: 0, skipped: 0 }))
    return r
  }
  for (const s of summarize(progress).values()) {
    const q = bank.byId.get(s.first.qid)
    if (!q || !isScorable(q)) continue
    const r = row(q.format)
    r.answered++
    if (s.firstCorrect) {
      r.right++
      r.net += MARK
    } else r.net -= MARK * PENALTY_FRACTION
  }
  for (const a of progress.attempts) {
    const q = a.skipped ? bank.byId.get(a.qid) : undefined
    if (q) row(q.format).skipped++
  }
  const order = bank.formats.map((f) => f.id)
  return [...rows.values()].sort((a, b) => order.indexOf(a.format) - order.indexOf(b.format))
}

export const WHY_LABEL: Record<WhyWrong, string> = {
  unknown: "Didn't know it",
  confused: 'Mixed it up',
  misread: 'Misread the question',
  overthought: 'Overthought it',
  slip: 'Calculation slip',
}

export const WHY_ADVICE: Record<WhyWrong, string> = {
  unknown: 'Gaps in knowledge: go back to the chapter in the book, then practise that chapter again here.',
  confused: 'Confusing similar facts: make a two-column note for each pair you mix up.',
  misread: 'Misreading costs marks you already had: circle "not", "incorrect", "only" and "all" before reading the options.',
  overthought: 'Overthinking: in the exam, stay with a first answer you were sure of unless you find a definite reason to change it.',
  slip: 'Calculation slips: write each step, and check by substituting the answer back.',
}

export interface WhyRow {
  why: WhyWrong
  count: number
}

/** Tagged reasons across all wrong answers, most common first, and how many wrong answers are untagged. */
export function whyStats(progress: Progress): { rows: WhyRow[]; tagged: number; untagged: number } {
  const counts = new Map<WhyWrong, number>()
  let untagged = 0
  for (const a of progress.attempts) {
    if (a.correct !== false) continue
    if (a.why) counts.set(a.why, (counts.get(a.why) ?? 0) + 1)
    else untagged++
  }
  const rows = [...counts.entries()].map(([why, count]) => ({ why, count })).sort((a, b) => b.count - a.count)
  return { rows, tagged: rows.reduce((n, r) => n + r.count, 0), untagged }
}

/** Of first answers marked "Sure", the share that were right: the calibration of the student's confidence. */
export function sureCalibration(bank: BankIndex, progress: Progress): { sure: number; right: number } {
  let sure = 0
  let right = 0
  for (const s of summarize(progress).values()) {
    if (!bank.byId.has(s.first.qid) || s.first.confidence !== 'sure') continue
    sure++
    if (s.firstCorrect) right++
  }
  return { sure, right }
}
