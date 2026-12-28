import { createContext, useContext } from 'react'
import type { Bank, Format, IndexPoint, Question, QuestionKind, Subject, Topic } from '../types'
import { usePapersTaken } from './store'
import type { Heat } from './subjects'

export interface BankIndex {
  bank: Bank
  /** the questions a student may meet now: those kept back for an unseen paper are left out until it is taken */
  questions: Question[]
  /** every question, also the ones kept back */
  byId: Map<string, Question>
  /** the questions kept back for an unseen paper, taken or not */
  held(paper: 1 | 2): Question[]
  subjects: Subject[]
  subjectById: Map<string, Subject>
  formats: Format[]
  formatById: Map<string, Format>
  topic(subjectId: string, topicId: string): Topic | undefined
  topicName(subjectId: string, topicId: string): string
  /** a chapter by its own number alone: "15" is in only one unit */
  chapter(topicId: string): { unit: Subject; topic: Topic } | undefined
  /** one topic of a chapter ("15.12"), with the chapter it is in */
  point(pointId: string | undefined): { unit: Subject; topic: Topic; point: IndexPoint } | undefined
  /** every question of a chapter, UPSC's and new ones */
  inTopic(subjectId: string, topicId: string): Question[]
  /** how many times UPSC has asked from a chapter: new questions are never counted here */
  topicCount(subjectId: string, topicId: string): number
  /** UPSC questions per year for a chapter, oldest year first (same order as yearsAsc) */
  topicByYear(subjectId: string, topicId: string): number[]
  /** 0 to 3: how heavily UPSC asks this chapter, ranked among all the chapters */
  heat(subjectId: string, topicId: string): Heat
  /** the UPSC years in the bank, oldest first */
  yearsAsc: number[]
  /** how many questions there are of each kind */
  total(kind: QuestionKind): number
}

export function assetUrl(path: string): string {
  return import.meta.env.BASE_URL + path
}

/** The long texts of the questions: for each chapter two pieces of JSON, by question id, that hold the fields in `names`. */
export interface BankTexts {
  names: string[][]
  chapters: Record<string, string[]>
}

/**
 * Gives the questions their long texts (the question itself, its options, the explanation, the facts), which bank.js keeps
 * apart (`bankFile` in scripts/build-bank.mjs). A chapter's texts are read when one of them is first asked for, so a bank of
 * any size opens at once. To the rest of the app they are fields like all others; only `{ ...question }` leaves them out.
 */
export function unpack(bank: Bank, { names, chapters }: BankTexts): Bank {
  const read = new Map<string, Record<string, Record<string, unknown>>>()
  const textsOf = (q: Question, part: number) => {
    const key = `${q.topic}/${part}`
    let all = read.get(key)
    if (!all) read.set(key, (all = JSON.parse(chapters[q.topic][part]) as Record<string, Record<string, unknown>>))
    return all[q.id]
  }
  const whole = {}
  names.forEach((list, part) => {
    for (const name of list)
      Object.defineProperty(whole, name, {
        get(this: Question) {
          return textsOf(this, part)[name]
        },
      })
  })
  return { ...bank, questions: bank.questions.map((q) => Object.assign(Object.create(whole) as Question, q)) }
}

/**
 * index.html loads data/bank.js with a script tag before the app's own script, which works even when the app
 * is opened straight from a folder.
 */
export async function loadBank(): Promise<BankIndex> {
  const { __POLITY_BANK__: bank, __POLITY_TEXTS__: texts } = window as { __POLITY_BANK__?: Bank; __POLITY_TEXTS__?: BankTexts }
  if (!bank) throw new Error('The question bank file (data/bank.js) did not load.')
  return indexBank(texts ? unpack(bank, texts) : bank)
}

/** `taken` says which unseen papers have been taken ("", "1", "2", "12"): see papersTaken in store.ts. */
export function indexBank(bank: Bank, taken = ''): BankIndex {
  const subjects = bank.taxonomy.subjects
  const subjectById = new Map(subjects.map((s) => [s.id, s]))
  const upsc = bank.questions.filter((q) => q.kind === 'upsc')
  const open = bank.questions.filter((q) => !q.held || taken.includes(String(q.held)))
  const yearsAsc = [...new Set(upsc.map((q) => q.year!))].sort((a, b) => a - b)

  const key = (s: string, t: string) => s + '/' + t
  const byTopic = new Map<string, Question[]>()
  for (const s of subjects) for (const t of s.topics) byTopic.set(key(s.id, t.id), [])
  for (const q of open) byTopic.get(key(q.subject, q.topic))?.push(q)

  const asked = new Map([...byTopic.keys()].map((k) => [k, yearsAsc.map(() => 0)]))
  for (const q of upsc) {
    const years = asked.get(key(q.subject, q.topic))
    if (years) years[yearsAsc.indexOf(q.year!)]++
  }
  const sum = (list: number[] | undefined) => (list ?? []).reduce((a, b) => a + b, 0)

  // the heat level comes from a chapter's rank; chapters asked equally often get the same level
  const heatOf = new Map<string, Heat>()
  const counts = [...asked].map(([k, years]) => ({ k, n: sum(years) }))
  for (const { k, n } of counts) {
    const rank = counts.filter((x) => x.n > n).length / Math.max(counts.length, 1)
    heatOf.set(k, n === 0 ? 0 : rank < 0.15 ? 3 : rank < 0.4 ? 2 : rank < 0.7 ? 1 : 0)
  }

  const chapters = new Map(subjects.flatMap((unit) => unit.topics.map((topic) => [topic.id, { unit, topic }] as const)))
  const points = new Map([...chapters.values()].flatMap((c) => c.topic.points.map((point) => [point.id, { ...c, point }] as const)))

  const topic = (s: string, t: string) => subjectById.get(s)?.topics.find((x) => x.id === t)
  return {
    bank,
    questions: open,
    held: (paper) => bank.questions.filter((q) => q.held === paper),
    byId: new Map(bank.questions.map((q) => [q.id, q])),
    subjects,
    subjectById,
    formats: bank.taxonomy.formats,
    formatById: new Map(bank.taxonomy.formats.map((f) => [f.id, f])),
    topic,
    topicName: (s, t) => topic(s, t)?.name ?? t,
    chapter: (t) => chapters.get(t),
    point: (p) => (p ? points.get(p) : undefined),
    inTopic: (s, t) => byTopic.get(key(s, t)) ?? [],
    topicCount: (s, t) => sum(asked.get(key(s, t))),
    topicByYear: (s, t) => asked.get(key(s, t)) ?? yearsAsc.map(() => 0),
    heat: (s, t) => heatOf.get(key(s, t)) ?? 0,
    yearsAsc,
    total: (kind) => open.filter((q) => q.kind === kind).length,
  }
}

export const BankContext = createContext<BankIndex | null>(null)

let opened = new Map<string, BankIndex>()
let openedFor: Bank | undefined

/** The questions, without those of an unseen paper that has not been taken yet. */
export function useBank(): BankIndex {
  const b = useContext(BankContext)
  if (!b) throw new Error('Bank not loaded')
  const taken = usePapersTaken()
  if (openedFor !== b.bank) {
    openedFor = b.bank
    opened = new Map([['', b]])
  }
  let index = opened.get(taken)
  if (!index) opened.set(taken, (index = indexBank(b.bank, taken)))
  return index
}

/** "UPSC 2024 · Q11", or "New question" for one UPSC never asked. */
export function sourceLabel(q: Question): string {
  return q.kind === 'upsc' ? `UPSC ${q.year} · Q${q.number}` : 'New question'
}

/**
 * An extra question, of the second round. The plan and every "x of y done" count only the others, the first round: UPSC's
 * own and the first new ones. Extra ones come after them, or in timed tests, and are never "left to do".
 */
export const isExtra = (q: Question): boolean => q.round === 2

/** Every tenth extra question is left to the timed tests: Today never brings it, so that a test in May still has new ones. */
export const isKept = (q: Question): boolean => isExtra(q) && q.id.endsWith('0')

const numbers = new Intl.Collator('en', { numeric: true })
/** UPSC questions first, newest paper first; then the new ones, in the order they were numbered, and the extra ones last. */
export function newestFirst(a: Question, b: Question): number {
  return (b.year ?? 0) - (a.year ?? 0) || (a.round ?? 1) - (b.round ?? 1) || (a.number ?? 0) - (b.number ?? 0) || numbers.compare(a.id, b.id)
}

/** The scanned page a UPSC question was printed on. */
export function pageImageUrl(q: Question): string {
  return assetUrl(`pages/${q.year}-gs/p${String(q.page).padStart(2, '0')}.webp`)
}
