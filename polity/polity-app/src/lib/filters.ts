import type { Progress, QState, Question, QuestionKind } from '../types'
import type { BankIndex } from './bank'
import { isScorable } from './scoring'
import { summarize } from './store'
import { dayNumber, INTERVALS, isDue } from './srs'

export type StatusFilter = '' | 'unattempted' | 'correct' | 'wrong' | 'bookmarked' | 'flagged' | 'noted' | 'revision'

export interface Filter {
  /** '' = UPSC's and new questions together */
  kind: '' | QuestionKind
  /** the unit; may be left out when a chapter or a topic is given */
  subject: string
  /** the chapter */
  topic: string
  /** one topic of the chapter: "15.12" */
  point: string
  /** the year of a UPSC paper: "2026" */
  year: string
  format: string
  status: StatusFilter
  text: string
}

export const DEFAULT_FILTER: Filter = { kind: '', subject: '', topic: '', point: '', year: '', format: '', status: '', text: '' }
const STATUSES: StatusFilter[] = ['unattempted', 'correct', 'wrong', 'bookmarked', 'flagged', 'noted', 'revision']

export function filterFromParams(p: URLSearchParams): Filter {
  const kind = p.get('kind')
  return {
    kind: kind === 'upsc' || kind === 'new' ? kind : '',
    subject: p.get('unit') ?? '',
    topic: p.get('chapter') ?? '',
    point: p.get('topic') ?? '',
    year: /^\d{4}$/.test(p.get('year') ?? '') ? p.get('year')! : '',
    format: p.get('format') ?? '',
    status: STATUSES.find((s) => s === p.get('status')) ?? '',
    text: p.get('q') ?? '',
  }
}

export function filterToParams(f: Filter): URLSearchParams {
  const p = new URLSearchParams()
  if (f.kind) p.set('kind', f.kind)
  if (f.subject) p.set('unit', f.subject)
  if (f.topic) p.set('chapter', f.topic)
  if (f.point) p.set('topic', f.point)
  if (f.year) p.set('year', f.year)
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
 * The filter with its unit and chapter filled in from the topic or chapter it names: a link may carry only
 * "topic=15.12". What the bank does not know is taken out, so that a wrong link shows questions and not an empty list.
 */
export function placed(bank: BankIndex, f: Filter): Filter {
  const at = bank.point(f.point)
  const chapter = bank.chapter(at ? at.topic.id : f.topic)
  return {
    ...f,
    point: at ? f.point : '',
    topic: chapter ? chapter.topic.id : '',
    subject: chapter ? chapter.unit.id : bank.subjectById.has(f.subject) ? f.subject : '',
    year: bank.yearsAsc.includes(Number(f.year)) ? f.year : '',
    format: bank.formatById.has(f.format) ? f.format : '',
  }
}

/**
 * Text as search sees it: lower case, no markup, accents and punctuation dropped, so "no-confidence",
 * "no confidence" and "noconfidence" can all be found.
 */
export function searchable(s: string): string {
  let text = s.toLowerCase()
  if (text.includes('<')) text = text.replace(/<[^>]+>/g, '')
  if (!NO_ACCENTS.test(text)) text = text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  return (text.match(/[a-z0-9]+/g) ?? []).join(' ')
}
/** Plain letters, dashes, quotes and the rupee sign. Most texts are, and the first search goes through all of them. */
const NO_ACCENTS = /^[\0-\x7f\u2010-\u2027\u20b9]*$/

const textCache = new WeakMap<Question, { own: string; ownTight: string; more: string; moreTight: string }>()

function textOf(q: Question) {
  let t = textCache.get(q)
  if (!t) {
    const own = searchable(q.stem + ' ' + Object.values(q.options).join(' '))
    const more = searchable(q.explanation ?? '')
    t = { own, ownTight: own.split(' ').join(''), more, moreTight: more.split(' ').join('') }
    textCache.set(q, t)
  }
  return t
}

/** Gets the texts ready for the first search, a few at a time, while the student is still typing. */
export function prepareSearch(questions: Question[]) {
  let i = 0
  const some = () => {
    const end = performance.now() + 8
    while (i < questions.length && performance.now() < end) textOf(questions[i++])
    if (i < questions.length) setTimeout(some)
  }
  setTimeout(some)
}

/** Words of a search, normalised; a year typed in the box ("2019 governor") also matches the paper's year. */
export function searchWords(text: string): string[] {
  // "no-confidence" is one word to look for: as two, the "no" would match almost everything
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
  const t = textOf(q)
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
    if (f.point && q.point !== f.point) return false
    if (f.year && String(q.year) !== f.year) return false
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
      } else if (f.status === 'unattempted') {
        // one that UPSC dropped has no answer to give, so it is never "still to do"
        if (st !== 'unattempted' || !isScorable(q)) return false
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
