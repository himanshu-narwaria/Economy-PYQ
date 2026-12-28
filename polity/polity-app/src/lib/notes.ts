import type { ChapterNotes, NoteChange, Progress, Question, Subject, Topic } from '../types'
import { newestFirst, type BankIndex } from './bank'
import { blanks, pieces, plain } from './blanks'
import { searchable } from './filters'
import { actions } from './store'

export { blanks, pieces, plain, type Piece } from './blanks'

/** The notes of the chapters: finding them, what recall mode hides, what is learnt, what changed, and search. */

export interface Chapter {
  id: string
  subject: Subject
  topic: Topic
  notes: ChapterNotes | undefined
}

const chaptersOf = new WeakMap<BankIndex, Chapter[]>()

/** Every chapter in the order of the units, with its notes if they are written. */
export function chapters(bank: BankIndex): Chapter[] {
  let list = chaptersOf.get(bank)
  if (!list) {
    const notes = bank.bank.notes ?? {}
    list = bank.subjects.flatMap((subject) =>
      subject.topics.map((topic) => {
        const n = notes[topic.id]
        // a list that a chapter has nothing for may be left out of its file
        const full = n && { ...n, points: n.points ?? [], tables: n.tables ?? [], traps: n.traps ?? [], changes: n.changes ?? [], cards: n.cards ?? [] }
        return { id: topic.id, subject, topic, notes: full }
      }),
    )
    chaptersOf.set(bank, list)
  }
  return list
}

export const chapterById = (bank: BankIndex, id: string): Chapter | undefined => chapters(bank).find((c) => c.id === id)

/** The address of one place in a chapter's notes: a key point, table, trap, change or card. It opens there, outlined. */
export const placeLink = (chapterId: string, placeId: string): string => `/chapter/${chapterId}?at=${placeId}`

export const chapterLink = (id: string, tab?: 'topics' | 'questions'): string => `/chapter/${id}${tab ? `?tab=${tab}` : ''}`

// ---------------------------------------------------------------- opened and learnt

/**
 * A chapter's own record in the saved progress. It is kept with the questions' records, so that export, import,
 * two open tabs and reset need nothing more. `first` is when the notes were first opened, `mastered` the
 * student's own "I have learnt this".
 */
export const chapterKey = (id: string): string => 'ch' + id

export const openedAt = (p: Progress, id: string): number | undefined => p.q[chapterKey(id)]?.first
export const isLearnt = (p: Progress, id: string): boolean => !!p.q[chapterKey(id)]?.mastered

export function markOpened(p: Progress, id: string): void {
  if (openedAt(p, id) === undefined) actions.changeRecord(chapterKey(id), (was) => ({ first: was.first ?? Date.now() }))
}

export function setLearnt(id: string, learnt: boolean): void {
  actions.changeRecord(chapterKey(id), (was) => ({ mastered: learnt, first: was.first ?? Date.now() }))
}

/** The next chapter to learn: the one UPSC asks most among those with notes that are not ticked as learnt. */
export function nextToLearn(bank: BankIndex, p: Progress): { chapter: Chapter; asked: number; opened: boolean; learnt: number; total: number } | null {
  const all = chapters(bank).filter((c) => c.notes)
  const left = all.filter((c) => !isLearnt(p, c.id))
  if (!left.length) return null
  const asked = (c: Chapter) => bank.topicCount(c.subject.id, c.id)
  // sort() keeps the order of the units where two chapters are asked equally often
  const chapter = [...left].sort((a, b) => asked(b) - asked(a))[0]
  return { chapter, asked: asked(chapter), opened: openedAt(p, chapter.id) !== undefined, learnt: all.length - left.length, total: all.length }
}

/** The ticks of the "Last day" list: a chapter gone through once more before the exam. */
const lastDayKey = (id: string): string => 'last' + id
export const lastDayDone = (p: Progress, id: string): boolean => !!p.q[lastDayKey(id)]?.mastered
export const setLastDayDone = (id: string, done: boolean): void => actions.changeRecord(lastDayKey(id), () => ({ mastered: done }))

/** The notes come in order of value: the first ones are what most often decides a question. */
export const FIRST_POINTS = 4
export const FIRST_TRAPS = 2

/** The keys of all that recall mode hides: the blanks of the points, table cells after the first, the truth behind each trap. */
export function hiddenKeys(n: Pick<ChapterNotes, 'points' | 'tables' | 'traps'>): string[] {
  return [
    ...n.points.flatMap((p) => [...blanks(p.text)].map((i) => `${p.id}:${i}`)),
    ...n.tables.flatMap((t) => t.rows.flatMap((row, r) => row.flatMap((cell, c) => (c > 0 && cell.trim() ? [`${t.id}:${r}:${c}`] : [])))),
    ...n.traps.map((x) => x.id),
  ]
}

// ---------------------------------------------------------------- what changed after the book

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

/**
 * The day a change is from, as a number that sorts: 20251120, or 20251100 when only the month is given, 20250000 when
 * only the year is. Of several dates the latest one up to `until` counts: 'future' when all of them are later, and
 * 0 when the text names none.
 */
export function changeDate(text: string, until: Date): number | 'future' {
  const found: number[] = []
  const add = (y: string, m: number, d: string | undefined) => found.push(Number(y) * 10000 + (m + 1) * 100 + Number(d ?? 0))
  for (const m of text.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)) add(m[1], Number(m[2]) - 1, m[3])
  for (const m of text.matchAll(/(?:\b(\d{1,2})(?:st|nd|rd|th)?\s+)?\b([A-Z][a-z]+)\.?,?\s+(20\d\d)\b/g)) {
    const month = MONTHS.findIndex((x) => x === m[2].toLowerCase() || (m[2].length >= 3 && x.startsWith(m[2].toLowerCase())))
    if (month >= 0) add(m[3], month, m[1])
  }
  if (!found.length) for (const m of text.matchAll(/\b(20\d\d)\b/g)) found.push(Number(m[1]) * 10000)
  if (!found.length) return 0
  const last = until.getFullYear() * 10000 + (until.getMonth() + 1) * 100 + until.getDate()
  const past = found.filter((x) => x <= last)
  return past.length ? Math.max(...past) : 'future'
}

export interface Change {
  chapter: Chapter
  note: NoteChange
  day: number | 'future'
}

/** Every change named in the notes: newest first, then those without a date, and at the end what is still to come. */
export function allChanges(bank: BankIndex): Change[] {
  // as of the day the notes were built into the app, not of today: nobody has checked since whether it came true
  const until = new Date(bank.bank.builtAt)
  const place = (c: Change) => (c.day === 'future' ? -1 : c.day)
  return chapters(bank)
    .flatMap((chapter) => (chapter.notes?.changes ?? []).map((note) => ({ chapter, note, day: changeDate(note.date, until) })))
    .sort((a, b) => place(b) - place(a))
}

/** A past UPSC question whose explanation says what has changed since the paper. */
export interface PastChange {
  question: Question
  chapter: Chapter
  text: string
  /** the text says what the answer would be today, which may differ from UPSC's key */
  today: boolean
}

const SINCE = /^\s*\*\*What changed since:\*\*\s*(.+)$/m

/** First those with an answer for today, then the newest papers. */
export function pastChanges(bank: BankIndex): PastChange[] {
  const byId = new Map(chapters(bank).map((c) => [c.id, c]))
  return bank.questions
    .filter((q) => q.kind === 'upsc')
    .flatMap((question) => {
      const chapter = byId.get(question.topic)
      const text = question.explanation?.match(SINCE)?.[1].trim()
      return chapter && text ? [{ question, chapter, text, today: /\bif asked today\b/i.test(text) }] : []
    })
    .sort((a, b) => Number(b.today) - Number(a.today) || newestFirst(a.question, b.question))
}

// ---------------------------------------------------------------- search

export type HitKind = 'chapter' | 'topic' | 'point' | 'table' | 'trap' | 'change' | 'card'
export const HIT_LABEL: Record<HitKind, string> = {
  chapter: 'Chapter',
  topic: 'Topic',
  point: 'Key point',
  table: 'Table',
  trap: 'Trap',
  change: 'What changed',
  card: 'Card',
}

interface Entry {
  kind: HitKind
  /** the words of its heading: the name of a chapter or table, the bold words a key point begins with */
  head: string[]
  chapter: Chapter
  /** the id of the place in the chapter's page */
  id: string
  title: string
  /** what is shown under the title; the first one that holds a word of the search */
  lines: string[]
  words: string[]
  tight: string
}

export interface Hit {
  kind: HitKind
  chapter: Chapter
  id: string
  title: string
  line: string
  link: string
}

const entriesOf = new WeakMap<BankIndex, Entry[]>()

function entries(bank: BankIndex): Entry[] {
  let list = entriesOf.get(bank)
  if (list) return list
  list = []
  const add = (kind: HitKind, chapter: Chapter, id: string, title: string, lines: string[], head = '') => {
    const words = searchable([title, ...lines].join(' ')).split(' ')
    list!.push({ kind, chapter, id, head: searchable(head).split(' '), title: plain(title), lines: lines.map(plain), words, tight: words.join('') })
  }
  for (const c of chapters(bank)) {
    add('chapter', c, '', c.topic.name, [], c.topic.name)
    for (const t of c.topic.points) add('topic', c, 'topic-' + t.id, t.title, [])
    const topicName = new Map(c.topic.points.map((t) => [t.id, t.title]))
    const n = c.notes
    if (!n) continue
    for (const p of n.points) {
      const [first] = pieces(p.text)
      add('point', c, p.id, topicName.get(p.point) ?? '', [p.text], first?.bold ? first.text : '')
    }
    for (const t of n.tables) add('table', c, t.id, t.title, [t.columns.filter(Boolean).join(' · '), ...t.rows.map((r) => r.filter(Boolean).join(' · '))], t.title)
    for (const x of n.traps) add('trap', c, x.id, x.wrong, [x.right])
    for (const g of n.changes) add('change', c, g.id, g.now, [`Before: ${g.before}`])
    for (const k of n.cards) add('card', c, k.id, k.front, [k.back])
  }
  entriesOf.set(bank, list)
  return list
}

/** The words of a search, or none when there is too little to look for. */
export function noteWords(text: string): string[] {
  const words = searchable(text).split(' ').filter(Boolean)
  return words.join('').length >= 2 ? words : []
}

/**
 * Whether a word of the text is what a word of the search means: "sitting" finds "sittings", but 262 finds only
 * 262 (and 262A), not 1262.
 */
export function wordFits(word: string, want: string): boolean {
  if (!word.startsWith(want)) return false
  return !/^\d+$/.test(want) || !/^\d/.test(word.slice(want.length))
}

const ORDER: HitKind[] = ['chapter', 'topic', 'point', 'table', 'trap', 'change', 'card']

/** Everything in the notes that holds all the words: those with the words in their heading first, then those with them side by side. */
export function searchNotes(bank: BankIndex, text: string): Hit[] {
  const want = noteWords(text)
  if (!want.length) return []
  const fits = (words: string[], tight: string, w: string) => words.some((x) => wordFits(x, w)) || (w.length >= 8 && tight.includes(w))
  // "Article 262" side by side, also as "Articles 262"
  const together = (words: string[]) => want.length > 1 && words.some((_, i) => want.every((w, k) => i + k < words.length && wordFits(words[i + k], w)))
  const scored = []
  for (const e of entries(bank)) {
    if (!want.every((w) => fits(e.words, e.tight, w))) continue
    const holds = (words: string[]) => want.every((w) => words.some((x) => wordFits(x, w)))
    scored.push({ e, score: (holds(e.head) ? 8 : 0) + (together(e.words) ? 4 : 0) + (holds(searchable(e.title).split(' ')) ? 2 : 0) })
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      ORDER.indexOf(a.e.kind) - ORDER.indexOf(b.e.kind) ||
      bank.topicCount(b.e.chapter.subject.id, b.e.chapter.id) - bank.topicCount(a.e.chapter.subject.id, a.e.chapter.id),
  )
  return scored.map(({ e }) => {
    const has = (line: string) => {
      const words = searchable(line).split(' ')
      return want.filter((w) => words.some((x) => wordFits(x, w))).length
    }
    const line = e.lines.reduce((best, x) => (has(x) > has(best) ? x : best), e.lines[0] ?? '')
    const at = new URLSearchParams({ ...(e.kind === 'topic' ? { tab: 'topics' } : {}), at: e.id, q: text.trim() })
    return { kind: e.kind, chapter: e.chapter, id: e.id, title: e.title, line, link: `/chapter/${e.chapter.id}${e.id ? '?' + at : ''}` }
  })
}

/** A text cut into parts that hold a word of the search and parts that do not, to mark the first kind. */
export function markWords(text: string, want: string[]): { text: string; hit: boolean }[] {
  if (!want.length) return [{ text, hit: false }]
  return text
    .split(/([\p{L}\p{N}]+)/u)
    .filter(Boolean)
    .reduce<{ text: string; hit: boolean }[]>((out, t) => {
      const hit = /[\p{L}\p{N}]/u.test(t) && searchable(t).split(' ').some((x) => want.some((w) => wordFits(x, w)))
      const last = out[out.length - 1]
      if (last && last.hit === hit) last.text += t
      else out.push({ text: t, hit })
      return out
    }, [])
}
