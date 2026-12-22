import type { Progress, QState, Question, QuestionKind } from '../types'
import { isScorable } from './scoring'
import { summarize } from './store'
import { dayNumber, INTERVALS, isDue } from './srs'

export type StatusFilter = '' | 'unattempted' | 'correct' | 'wrong' | 'bookmarked' | 'flagged' | 'noted' | 'revision'

export interface Filter {
  /** '' = UPSC's and new questions together */
  kind: '' | QuestionKind
  subject: string
  topic: string
  format: string
  status: StatusFilter
  text: string
}

export const DEFAULT_FILTER: Filter = { kind: '', subject: '', topic: '', format: '', status: '', text: '' }

export function filterFromParams(p: URLSearchParams): Filter {
  const kind = p.get('kind')
  return {
    kind: kind === 'upsc' || kind === 'new' ? kind : '',
    subject: p.get('pillar') ?? '',
    topic: p.get('chapter') ?? '',
    format: p.get('format') ?? '',
    status: (p.get('status') ?? '') as StatusFilter,
    text: p.get('q') ?? '',
  }
}

export function filterToParams(f: Filter): URLSearchParams {
  const p = new URLSearchParams()
  if (f.kind) p.set('kind', f.kind)
  if (f.subject) p.set('pillar', f.subject)
  if (f.topic) p.set('chapter', f.topic)
  if (f.format) p.set('format', f.format)
  if (f.status) p.set('status', f.status)
  if (f.text.trim()) p.set('q', f.text.trim())
  return p
}

export function bankLink(f: Partial<Filter>): string {
  const s = filterToParams({ ...DEFAULT_FILTER, ...f }).toString()
  return '/bank' + (s ? '?' + s : '')
}

/**
 * Text as search sees it: lower case, no markup, accents and punctuation dropped, so "e-commerce",
 * "e commerce" and "ecommerce" can all be found.
 */
export function searchable(s: string): string {
  return s
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const textCache = new WeakMap<Question, { own: string; ownTight: string; more: string; moreTight: string }>()

/** Words of a search, normalised; a year typed in the box ("2019 bonds") also matches the paper's year. */
export function searchWords(text: string): string[] {
  // "e-commerce" is one word to look for: as two, the "e" would match almost everything
  return searchable(text.replace(/([a-z0-9])[-‐–]([a-z0-9])/gi, '$1$2'))
    .split(' ')
    .filter(Boolean)
}

/**
 * Where a question matches every search word: 2 = in the question or its options, 1 = only with the
 * help of its explanation, 0 = not at all.
 */
export function textMatch(q: Question, words: string[]): 0 | 1 | 2 {
  if (!words.length) return 2
  let t = textCache.get(q)
  if (!t) {
    const own = searchable(q.stem + ' ' + Object.values(q.options).join(' '))
    const more = searchable(q.explanation ?? '')
    t = { own, ownTight: own.replace(/ /g, ''), more, moreTight: more.replace(/ /g, '') }
    textCache.set(q, t)
  }
  const found = (w: string, hay: string, tight: string) => hay.includes(w) || tight.includes(w)
  const isYear = (w: string) => /^(19|20)\d\d$/.test(w) && String(q.year) === w
  if (words.every((w) => isYear(w) || found(w, t.own, t.ownTight))) return 2
  if (words.every((w) => isYear(w) || found(w, t.own, t.ownTight) || found(w, t.more, t.moreTight))) return 1
  return 0
}

export function applyFilter(questions: Question[], f: Filter, progress: Progress): Question[] {
  const summary = summarize(progress)
  const words = searchWords(f.text)
  return questions.filter((q) => {
    if (f.kind && q.kind !== f.kind) return false
    if (f.subject && q.subject !== f.subject) return false
    if (f.topic && q.topic !== f.topic) return false
    if (f.format && q.format !== f.format) return false
    if (f.status) {
      const qs = progress.q[q.id]
      const st = summary.get(q.id)?.status ?? 'unattempted'
      if (f.status === 'bookmarked') {
        if (!qs?.bookmarked) return false
      } else if (f.status === 'flagged') {
        if (!qs?.flag) return false
      } else if (f.status === 'noted') {
        if (!qs?.note) return false
      } else if (f.status === 'revision') {
        if (!qs?.srs) return false
      } else if (st !== f.status) return false
    }
    return !words.length || textMatch(q, words) > 0
  })
}

/**
 * Questions due for revision, most urgent first: confident mistakes ("Sure" but wrong), then by how late
 * each is RELATIVE to its gap. A fresh mistake one day late (gap 1 day) is more urgent than a question
 * on its 3-week step that is a few days late. Sorting by plain due date instead made a new mistake wait
 * behind the whole backlog for weeks.
 */
export function dueQuestions(questions: Question[], progress: Progress, today: number = dayNumber()): Question[] {
  const urgency = (s: NonNullable<QState['srs']>) => (today - s.due + 1) / INTERVALS[Math.min(s.box, INTERVALS.length - 1)]
  return questions
    .filter((q) => isScorable(q) && isDue(progress.q[q.id], today))
    .sort((a, b) => {
      const x = progress.q[a.id]!.srs!
      const y = progress.q[b.id]!.srs!
      return Number(!!y.hot) - Number(!!x.hot) || urgency(y) - urgency(x) || x.due - y.due
    })
}
