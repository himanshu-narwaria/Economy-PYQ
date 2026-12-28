import type { MockSession, Progress, Question, WhyWrong } from '../types'
import type { BankIndex } from './bank'
import { isScorable, judge, MARK, PENALTY_FRACTION, scoreMock } from './scoring'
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
    if (!q || !isScorable(q) || s.seenFirst) continue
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
  slip: 'Marked the wrong option',
}

export const WHY_ADVICE: Record<WhyWrong, string> = {
  unknown: 'Gaps in knowledge: open the chapter under Learn, go through its key points in recall mode, then practise it again.',
  confused: 'Confusing similar facts: use the comparison tables of the chapter, and hide their cells to test yourself.',
  misread: 'Misreading costs marks you already had: circle "not", "incorrect", "only" and "all" before reading the options.',
  overthought: 'Overthinking: in the exam, stay with a first answer you were sure of unless you find a definite reason to change it.',
  slip: 'Slips: read the option you chose once more before you lock it in.',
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
    if (!bank.byId.has(s.first.qid) || s.seenFirst || s.first.confidence !== 'sure') continue
    sure++
    if (s.firstCorrect) right++
  }
  return { sure, right }
}

// ---------------------------------------------------------------- timed tests

export interface TestFormatRow {
  format: string
  correct: number
  wrong: number
  blank: number
  net: number
}

export interface TestInsight {
  byFormat: TestFormatRow[]
  /** the score had every answer marked "Guess" been left blank */
  withoutGuesses: number
  guesses: number
  /** pacing; null when no time was recorded */
  timing: null | {
    answeredAvgSec: number
    /** questions over three minutes, slowest first; `n` is the question's number in the test */
    slow: { q: Question; n: number; sec: number; result: 'right' | 'wrong' | 'blank' }[]
    /** seconds per question to finish in time */
    targetSec: number
  }
}

const FORMAT_ORDER = ['direct', 'statements-code', 'statements-how-many', 'pairs-code', 'pairs-how-many', 'statement-reason']

export function testInsight(questions: Question[], test: MockSession): TestInsight {
  const rows = new Map<string, TestFormatRow>()
  const resultOf = (q: Question) => {
    const r = judge(q, test.answers[q.id])
    return r === null ? ('blank' as const) : r ? ('right' as const) : ('wrong' as const)
  }
  for (const q of questions) {
    if (!isScorable(q)) continue
    let r = rows.get(q.format)
    if (!r) rows.set(q.format, (r = { format: q.format, correct: 0, wrong: 0, blank: 0, net: 0 }))
    const result = resultOf(q)
    if (result === 'blank') r.blank++
    else if (result === 'right') {
      r.correct++
      r.net += MARK
    } else {
      r.wrong++
      r.net -= MARK * PENALTY_FRACTION
    }
  }
  const guessed = Object.keys(test.answers).filter((id) => test.confidence[id] === 'guess')
  const withoutGuesses = scoreMock(questions, Object.fromEntries(Object.entries(test.answers).filter(([id]) => !guessed.includes(id)))).score

  let timing: TestInsight['timing'] = null
  const t = test.timeOn ?? {}
  if (Object.keys(t).length) {
    const answered = questions.filter((q) => test.answers[q.id] && t[q.id])
    timing = {
      answeredAvgSec: answered.length ? Math.round(answered.reduce((s, q) => s + t[q.id], 0) / answered.length / 1000) : 0,
      slow: questions
        .map((q, i) => ({ q, n: i + 1, sec: Math.round((t[q.id] ?? 0) / 1000), result: resultOf(q) }))
        .filter((x) => x.sec > 180)
        .sort((a, b) => b.sec - a.sec)
        .slice(0, 8),
      targetSec: Math.round(test.durationMs / 1000 / Math.max(questions.length, 1)),
    }
  }
  return {
    byFormat: [...rows.values()].sort((a, b) => FORMAT_ORDER.indexOf(a.format) - FORMAT_ORDER.indexOf(b.format)),
    withoutGuesses,
    guesses: guessed.length,
    timing,
  }
}
