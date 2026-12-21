import type { Choice, Mark, StatementSet } from '../types'
import { CHOICES } from '../types'
import { MARK, PENALTY_FRACTION } from './scoring'

/**
 * Which options are still possible given the items the student has marked.
 * Coded and Statement-I/II options are ruled out when they contradict any mark. "How many" options are
 * ruled out when the marks already exceed or fall short of their count.
 */
export function possibleOptions(st: StatementSet, marks: Record<string, Mark>): Choice[] {
  const marked = Object.entries(marks)
  const yes = marked.filter(([, m]) => m === 't').length
  const no = marked.filter(([, m]) => m === 'f').length
  const n = st.items.length
  return CHOICES.filter((c) => {
    const imp = st.implies[c]
    if (!imp) return true
    if (typeof imp.count === 'number') return yes <= imp.count && imp.count <= n - no
    return marked.every(([label, m]) => imp[label] === undefined || imp[label] === (m === 't'))
  })
}

/**
 * Expected marks from picking at random among `left` options, under UPSC marking: 1-in-left chance of
 * +2, otherwise −2/3. Zero at four options, positive below that.
 */
export function guessValue(left: number): number {
  if (left <= 0) return 0
  const p = 1 / left
  return p * MARK - (1 - p) * MARK * PENALTY_FRACTION
}

/** What the student should take from their marks, in one sentence. */
export function attemptAdvice(left: Choice[], total = 4): { tone: 'good' | 'ok' | 'warn' | 'bad'; text: string } {
  if (!left.length) return { tone: 'bad', text: 'Your marks rule out every option, so one of them is wrong. Look again.' }
  if (left.length === 1) return { tone: 'good', text: `Only (${left[0]}) fits your marks.` }
  const v = guessValue(left.length)
  const list = left.map((c) => `(${c})`).join(', ')
  if (left.length === total) return { tone: 'warn', text: `All four options still fit. A blind guess is worth nothing on average; mark more statements or skip.` }
  return {
    tone: left.length === 2 ? 'ok' : 'warn',
    text: `${left.length} options left: ${list}. Guessing between them is worth ${v > 0 ? '+' : ''}${v.toFixed(2)} marks on average${left.length === 2 ? ', so attempt it' : ''}.`,
  }
}
