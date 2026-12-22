import type { MockSession, Progress, Question } from '../types'
import type { BankIndex } from './bank'
import { CUTOFF_AVERAGE } from './cutoffs'
import { isScorable, scoreMock } from './scoring'
import { shownOnly, summarize } from './store'

/**
 * Timed tests: 25 questions at UPSC's pace, marked the UPSC way, one for each pillar and one mixed. The store
 * keeps a test as a "mock" (see MockSession), the name it has in the Prelims PYQ app; its `paperKey` is the
 * test's `key` here.
 */
export interface TestPlan {
  key: string
  /** the pillar it is on; null for the mixed test */
  pillar: string | null
  title: string
  /** one line for its card */
  blurb: string
}

export const TEST_SIZE = 25
/** UPSC's pace: 100 questions of GS Paper 1 in two hours. */
export const SECONDS_PER_QUESTION = 72

export function testPlans(bank: BankIndex): TestPlan[] {
  return [
    { key: 'mixed', pillar: null, title: 'Mixed test', blurb: 'From all six pillars, as in the exam' },
    ...bank.subjects.map((s) => ({ key: `pillar-${s.id}`, pillar: s.id, title: `${s.short} test`, blurb: `Pillar ${s.id}: ${s.name}` })),
  ]
}

/** Numbers from 0 to 1 that follow from the seed, so that a test can be made again the same way when it is checked. */
function randomFrom(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffled<T>(list: T[], random: () => number): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Splits `places` over the groups by their size; what is left after rounding down goes to the largest remainders. */
function split(sizes: Map<string, number>, places: number): Map<string, number> {
  const all = [...sizes.values()].reduce((n, v) => n + v, 0)
  if (!all) return new Map()
  const shares = [...sizes].map(([k, n]) => ({ k, exact: (n / all) * places }))
  const out = new Map(shares.map((x) => [x.k, Math.floor(x.exact)]))
  let left = places - [...out.values()].reduce((n, v) => n + v, 0)
  for (const x of shares.sort((a, b) => (b.exact % 1) - (a.exact % 1))) {
    if (left-- <= 0) break
    out.set(x.k, out.get(x.k)! + 1)
  }
  return out
}

/**
 * The questions of a new test. Questions not tried yet, and whose answer was never shown, are used while there
 * are enough of them, spread over the chapters (or, in the mixed test, the pillars) by how many each has left.
 * When they run out, the ones tried or shown longest ago fill the test. A question that is in a test still running is not given again.
 */
export function buildTest(bank: BankIndex, progress: Progress, plan: TestPlan, seed: number = Date.now()): Question[] {
  const summary = summarize(progress)
  const running = new Set(progress.mocks.filter((m) => !m.submittedAt).flatMap((m) => m.ids ?? []))
  const random = randomFrom(seed)
  const pool = shuffled(
    bank.questions.filter((q) => isScorable(q) && (plan.pillar === null || q.subject === plan.pillar) && !running.has(q.id)),
    random,
  )
  const shown = shownOnly(progress)
  const lastMet = (q: Question) => summary.get(q.id)?.last.t ?? shown.get(q.id)
  const fresh = pool.filter((q) => lastMet(q) === undefined)
  if (fresh.length < TEST_SIZE) {
    const oldestFirst = pool.filter((q) => lastMet(q) !== undefined).sort((a, b) => lastMet(a)! - lastMet(b)!)
    return shuffled([...fresh, ...oldestFirst.slice(0, TEST_SIZE - fresh.length)], random)
  }
  const groupOf = (q: Question) => (plan.pillar === null ? q.subject : q.topic)
  const groups = new Map<string, Question[]>()
  for (const q of fresh) groups.set(groupOf(q), [...(groups.get(groupOf(q)) ?? []), q])
  const places = split(new Map([...groups].map(([k, list]) => [k, list.length])), TEST_SIZE)
  return shuffled(
    [...groups].flatMap(([k, list]) => list.slice(0, places.get(k) ?? 0)),
    random,
  )
}

/** The time a test is given: UPSC's pace, in whole minutes. */
export function testDurationMs(count: number): number {
  return Math.round((count * SECONDS_PER_QUESTION) / 60) * 60_000
}

/** The questions of a test, in order. One that has since left the bank is passed over. */
export function testQuestions(bank: BankIndex, test: MockSession): Question[] {
  return (test.ids ?? []).map((id) => bank.byId.get(id)).filter((q): q is Question => !!q)
}

export function testTitle(test: MockSession): string {
  return test.title ?? 'Timed test'
}

/** What a score is held against: the average of the last five GS cut-offs, as the same share of this test's marks. */
export function testMark(max: number): number {
  return Math.round((CUTOFF_AVERAGE / 200) * max * 100) / 100
}

/** The questions of a test that had been answered, or whose answer had been shown, before it began. */
export function seenBefore(questions: Question[], progress: Progress, before: number): Set<string> {
  const ids = new Set(questions.map((q) => q.id))
  return new Set(progress.attempts.filter((a) => a.t < before && (a.choice || a.seen) && ids.has(a.qid)).map((a) => a.qid))
}

export const scoreOf = (bank: BankIndex, test: MockSession) => scoreMock(testQuestions(bank, test), test.answers, test.confidence)

// ---------------------------------------------------------------- a test that ran out of time while the student was away

const KEY = 'eco-test-results-seen'
/** older than this, a result is history, not news */
const NEWS_DAYS = 14

function seenIds(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** The result page of this test has been opened here. */
export function markResultSeen(id: string): void {
  const ids = seenIds()
  if (ids.includes(id)) return
  try {
    localStorage.setItem(KEY, JSON.stringify([...ids, id].slice(-50)))
  } catch {
    /* the notice then shows again next time: harmless */
  }
}

/** The latest test that ran to the end of its time and whose result has not been opened yet; null if none. */
export function unseenTimedOut(progress: Progress, now: number = Date.now()): MockSession | null {
  const seen = new Set(seenIds())
  let found: MockSession | null = null
  for (const m of progress.mocks) {
    if (!m.submittedAt || seen.has(m.id)) continue
    if (m.submittedAt < m.startedAt + m.durationMs || now - m.submittedAt > NEWS_DAYS * 86_400_000) continue
    if (!found || m.submittedAt > found.submittedAt!) found = m
  }
  return found
}
