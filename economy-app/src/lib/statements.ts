import type { Choice, Mark, Question, StatementSet } from '../types'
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

export interface StemParts {
  /** the text above the statements, the statements as printed, and the text below them (all Markdown) */
  before: string
  items: string[]
  after: string
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII']
/** Letters and digits only: how the same words look with and without markup, dashes and quotes. */
const words = (s: string) => s.replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase()
const splits = new WeakMap<Question, StemParts | null>()

/**
 * The question's text cut at its statements, so that each can be shown once, with its own buttons beside it.
 * Null when the text is not a plain list that matches the statements word for word (a table of pairs, for
 * one): the question is then shown whole.
 */
export function splitStem(q: Question): StemParts | null {
  let parts = splits.get(q)
  if (parts === undefined) splits.set(q, (parts = cut(q)))
  return parts
}

function cut(q: Question): StemParts | null {
  const st = q.statements
  if (!st || st.kind === 'pairs') return null
  const lines = q.stem.split('\n')
  // the line each statement starts on, and what that line holds after its number
  const starts: { at: number; rest: string }[] = []
  for (const [i, it] of st.items.entries()) {
    const label = new RegExp(`^\\s{0,3}\\**(?:Statement[\\s-]*)?(?:${it.label}|${ROMAN[i]})\\s*[.):]+\\**\\s*(.*)$`, 'i')
    const from = i ? starts[i - 1].at + 1 : 0
    const at = lines.findIndex((l, n) => n >= from && label.test(l))
    if (at < 0) return null
    starts.push({ at, rest: lines[at].match(label)![1] })
  }
  const last = starts[starts.length - 1]
  let end = last.at + 1
  // the last statement ends at the first empty line after its text
  let text = last.rest.trim()
  while (end < lines.length && (lines[end].trim() || !text)) text += lines[end++]
  const items = starts.map((s, i) => [s.rest, ...lines.slice(s.at + 1, starts[i + 1]?.at ?? end)].join('\n').trim())
  if (items.some((t, i) => words(t) !== words(st.items[i].text))) return null
  return { before: lines.slice(0, starts[0].at).join('\n').trim(), items, after: lines.slice(end).join('\n').trim() }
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
