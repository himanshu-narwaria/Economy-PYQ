import { createContext, useContext } from 'react'
import type { Bank, Format, Question, QuestionKind, Subject, Topic } from '../types'
import type { Heat } from './subjects'

export interface BankIndex {
  bank: Bank
  questions: Question[]
  byId: Map<string, Question>
  subjects: Subject[]
  subjectById: Map<string, Subject>
  formats: Format[]
  formatById: Map<string, Format>
  topic(subjectId: string, topicId: string): Topic | undefined
  topicName(subjectId: string, topicId: string): string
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

/**
 * index.html loads data/bank.js with a script tag before the app's own script, which works even when the app
 * is opened straight from a folder.
 */
export async function loadBank(): Promise<BankIndex> {
  const preloaded = (window as { __ECO_BANK__?: Bank }).__ECO_BANK__
  if (!preloaded) throw new Error('The question bank file (data/bank.js) did not load.')
  return indexBank(preloaded)
}

export function indexBank(bank: Bank): BankIndex {
  const subjects = bank.taxonomy.subjects
  const subjectById = new Map(subjects.map((s) => [s.id, s]))
  const upsc = bank.questions.filter((q) => q.kind === 'upsc')
  const yearsAsc = [...new Set(upsc.map((q) => q.year!))].sort((a, b) => a - b)

  const key = (s: string, t: string) => s + '/' + t
  const byTopic = new Map<string, Question[]>()
  for (const s of subjects) for (const t of s.topics) byTopic.set(key(s.id, t.id), [])
  for (const q of bank.questions) byTopic.get(key(q.subject, q.topic))?.push(q)

  const asked = new Map<string, number[]>()
  for (const [k, list] of byTopic) {
    const years = yearsAsc.map(() => 0)
    for (const q of list) if (q.kind === 'upsc') years[yearsAsc.indexOf(q.year!)]++
    asked.set(k, years)
  }
  const sum = (list: number[] | undefined) => (list ?? []).reduce((a, b) => a + b, 0)

  // the heat level comes from a chapter's rank; chapters asked equally often get the same level
  const heatOf = new Map<string, Heat>()
  const counts = [...asked].map(([k, years]) => ({ k, n: sum(years) }))
  for (const { k, n } of counts) {
    const rank = counts.filter((x) => x.n > n).length / Math.max(counts.length, 1)
    heatOf.set(k, n === 0 ? 0 : rank < 0.15 ? 3 : rank < 0.4 ? 2 : rank < 0.7 ? 1 : 0)
  }

  const topic = (s: string, t: string) => subjectById.get(s)?.topics.find((x) => x.id === t)
  return {
    bank,
    questions: bank.questions,
    byId: new Map(bank.questions.map((q) => [q.id, q])),
    subjects,
    subjectById,
    formats: bank.taxonomy.formats,
    formatById: new Map(bank.taxonomy.formats.map((f) => [f.id, f])),
    topic,
    topicName: (s, t) => topic(s, t)?.name ?? t,
    inTopic: (s, t) => byTopic.get(key(s, t)) ?? [],
    topicCount: (s, t) => sum(asked.get(key(s, t))),
    topicByYear: (s, t) => asked.get(key(s, t)) ?? yearsAsc.map(() => 0),
    heat: (s, t) => heatOf.get(key(s, t)) ?? 0,
    yearsAsc,
    total: (kind) => bank.questions.filter((q) => q.kind === kind).length,
  }
}

export const BankContext = createContext<BankIndex | null>(null)

export function useBank(): BankIndex {
  const b = useContext(BankContext)
  if (!b) throw new Error('Bank not loaded')
  return b
}

/** "UPSC 2024 · Q11", or "New question" for one UPSC never asked. */
export function sourceLabel(q: Question): string {
  return q.kind === 'upsc' ? `UPSC ${q.year} · Q${q.number}` : 'New question'
}

/** UPSC questions first, newest paper first; then the new ones, in the order they were numbered. */
export function newestFirst(a: Question, b: Question): number {
  return (b.year ?? 0) - (a.year ?? 0) || (a.number ?? 0) - (b.number ?? 0) || a.id.localeCompare(b.id, 'en', { numeric: true })
}

/** The scanned page a UPSC question was printed on. */
export function pageImageUrl(q: Question): string {
  return assetUrl(`pages/${q.year}-gs/p${String(q.page).padStart(2, '0')}.webp`)
}
