import type { Choice, Confidence, Question } from '../types'

/** Marks for a correct answer, as in UPSC GS Paper 1. */
export const MARK = 2
/** A wrong answer loses one third of the question's marks. */
export const PENALTY_FRACTION = 1 / 3
export const MOCK_DURATION_MS = 2 * 60 * 60 * 1000

export interface ScoreBucket {
  correct: number
  wrong: number
  blank: number
  /** questions that count towards the score (dropped ones excluded) */
  counted: number
  score: number
  max: number
}

export interface MockScore extends ScoreBucket {
  dropped: number
  bySubject: Record<string, ScoreBucket>
  byConfidence: Record<Confidence | 'unmarked', ScoreBucket>
}

function emptyBucket(): ScoreBucket {
  return { correct: 0, wrong: 0, blank: 0, counted: 0, score: 0, max: 0 }
}

/** A question counts for marks only if UPSC kept it and an answer is known. */
export function isScorable(q: Question): boolean {
  return q.answerStatus !== 'dropped' && q.answer !== null
}

export function isAccepted(q: Question, choice: Choice | null | undefined): boolean {
  return !!choice && (choice === q.answer || !!q.alsoAccepted?.includes(choice))
}

/** null = not scorable, or left blank */
export function judge(q: Question, choice: Choice | null | undefined): boolean | null {
  if (!isScorable(q) || !choice) return null
  return isAccepted(q, choice)
}

function add(b: ScoreBucket, marks: number, result: 'correct' | 'wrong' | 'blank') {
  b.counted += 1
  b.max += marks
  b[result] += 1
  if (result === 'correct') b.score += marks
  if (result === 'wrong') b.score -= marks * PENALTY_FRACTION
}

export function scoreMock(
  questions: Question[],
  answers: Record<string, Choice | undefined>,
  confidence: Record<string, Confidence | undefined> = {},
): MockScore {
  const total = emptyBucket()
  const bySubject: Record<string, ScoreBucket> = {}
  const byConfidence: MockScore['byConfidence'] = {
    sure: emptyBucket(),
    fair: emptyBucket(),
    guess: emptyBucket(),
    unmarked: emptyBucket(),
  }
  let dropped = 0

  for (const q of questions) {
    if (!isScorable(q)) {
      dropped += 1
      continue
    }
    const choice = answers[q.id]
    const result = !choice ? 'blank' : isAccepted(q, choice) ? 'correct' : 'wrong'
    add(total, MARK, result)
    add((bySubject[q.subject] ??= emptyBucket()), MARK, result)
    if (choice) add(byConfidence[confidence[q.id] ?? 'unmarked'], MARK, result)
  }

  return { ...total, dropped, bySubject, byConfidence }
}

export function fmtMarks(n: number): string {
  const r = Math.round(n * 100) / 100
  return (Object.is(r, -0) ? 0 : r).toFixed(2).replace(/\.00$/, '')
}
