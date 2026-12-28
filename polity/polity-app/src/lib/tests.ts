import type { MockSession, Progress, Question } from '../types'
import { isExtra, newestFirst, type BankIndex } from './bank'
import { CUTOFF_AVERAGE, GS_CUTOFF } from './cutoffs'
import { isScorable, MARK, scoreMock, type MockScore, type ScoreBucket } from './scoring'
import { shownOnly, summarize, unseenKey } from './store'

/**
 * Timed tests at UPSC's pace, marked the UPSC way:
 *
 * - mixed: 25 questions from the seven units, by how often UPSC asks each
 * - unit: 25 on one unit
 * - upsc: 25 of UPSC's own questions not tried yet
 * - year: UPSC's own polity questions of one paper
 * - unseen: 25 questions that are shown nowhere else before (see Question.held)
 *
 * The store keeps a test as a "mock" (see MockSession), the name it has in the Prelims PYQ app; its `paperKey` is the
 * test's `key` here.
 */
export interface TestPlan {
  key: string
  kind: 'mixed' | 'unit' | 'upsc' | 'year' | 'unseen'
  /** the unit it is on; null for the others */
  unit: string | null
  year?: number
  paper?: 1 | 2
  title: string
  /** one line for its card */
  blurb: string
}

export const TEST_SIZE = 25
/** UPSC's pace: 100 questions of GS Paper 1 in two hours. */
export const SECONDS_PER_QUESTION = 72

export function testPlans(bank: BankIndex): TestPlan[] {
  return [
    { key: 'mixed', kind: 'mixed', unit: null, title: 'Mixed test', blurb: 'All seven units, more from those UPSC asks more' },
    { key: 'upsc', kind: 'upsc', unit: null, title: 'UPSC only', blurb: 'UPSC’s own questions you have not tried yet' },
    ...bank.subjects.map((s) => ({ key: `unit-${s.id}`, kind: 'unit' as const, unit: s.id, title: `${s.short} test`, blurb: `Unit ${s.id}: ${s.name}` })),
    ...[...bank.yearsAsc].reverse().map((year) => ({
      key: `year-${year}`,
      kind: 'year' as const,
      unit: null,
      year,
      title: `UPSC ${year}`,
      blurb: `The polity questions of the ${year} paper`,
    })),
    ...([1, 2] as const)
      .filter((paper) => bank.held(paper).length > 0)
      .map((paper) => ({
        key: unseenKey(paper),
        kind: 'unseen' as const,
        unit: null,
        paper,
        title: `Unseen paper ${paper}`,
        blurb: `Best kept for ${paper === 1 ? 'April' : 'May'}`,
      })),
  ]
}

/** Every question a test can draw from. */
export function testPool(bank: BankIndex, plan: TestPlan): Question[] {
  const from = plan.paper ? bank.held(plan.paper) : bank.questions
  return from.filter(
    (q) =>
      isScorable(q) &&
      (plan.kind !== 'unit' || q.subject === plan.unit) &&
      ((plan.kind !== 'upsc' && plan.kind !== 'year') || q.kind === 'upsc') &&
      (plan.kind !== 'year' || q.year === plan.year),
  )
}

/** What a test would be like if it were started now. */
export function testOffer(bank: BankIndex, progress: Progress, plan: TestPlan): { size: number; minutes: number; untried: number; total: number } {
  const pool = testPool(bank, plan)
  const met = metAt(progress)
  const untried = pool.filter((q) => met(q) === undefined).length
  const size = plan.kind === 'year' || plan.kind === 'unseen' ? pool.length : Math.min(TEST_SIZE, plan.kind === 'upsc' && untried ? untried : pool.length)
  return { size, minutes: testDurationMs(size) / 60_000, untried, total: pool.length }
}

/** When a question was last answered or its answer shown; undefined if never. */
function metAt(progress: Progress): (q: Question) => number | undefined {
  const summary = summarize(progress)
  const shown = shownOnly(progress)
  return (q) => summary.get(q.id)?.last.t ?? shown.get(q.id)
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

/** One question on each topic before a second one on any of them; otherwise the order stays. */
function topicsInTurn(list: Question[]): Question[] {
  const had = new Map<string, number>()
  return list
    .map((q) => {
      const turn = had.get(q.point ?? '') ?? 0
      had.set(q.point ?? '', turn + 1)
      return { q, turn }
    })
    .sort((a, b) => a.turn - b.turn)
    .map((x) => x.q)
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

/** The same, but no group gets more than it has: its other places go to the groups that still have some. */
function splitWithin(weight: Map<string, number>, has: Map<string, number>, places: number): Map<string, number> {
  const out = new Map([...has.keys()].map((k) => [k, 0]))
  let left = Math.min(places, [...has.values()].reduce((n, v) => n + v, 0))
  while (left > 0) {
    const open = [...has].filter(([k, n]) => out.get(k)! < n).map(([k]) => k)
    // (groups without any weight get a turn only when the others are used up)
    const weighted = open.filter((k) => (weight.get(k) ?? 0) > 0)
    const share = split(new Map(weighted.length ? weighted.map((k) => [k, weight.get(k)!]) : open.map((k) => [k, 1])), left)
    for (const [k, n] of share) {
      const more = Math.min(n, has.get(k)! - out.get(k)!)
      out.set(k, out.get(k)! + more)
      left -= more
    }
  }
  return out
}

/**
 * The questions of a new test. Questions not tried yet, and whose answer was never shown, are used while there
 * are enough of them: in the mixed test by how often UPSC asks each unit, else spread over the chapters by how many
 * each has left. When they run out, the ones tried or shown longest ago fill the test. A question that is in a test
 * still running is not given again.
 *
 * A mixed or unit test takes extra questions first, from the first day on: the first round is there to learn with,
 * chapter by chapter, and stays whole; UPSC's own have tests of their own. So a test measures what was learnt on
 * questions that are new, also after a unit has been practised to its end.
 *
 * A year's test is that year's questions in the order of the paper, and an unseen paper is always the same 25.
 */
export function buildTest(bank: BankIndex, progress: Progress, plan: TestPlan, seed: number = Date.now()): Question[] {
  const all = testPool(bank, plan)
  if (plan.kind === 'year') return all.sort(newestFirst)
  const random = randomFrom(seed)
  if (plan.kind === 'unseen') return shuffled(all, random)

  const running = new Set(progress.mocks.filter((m) => !m.submittedAt).flatMap((m) => m.ids ?? []))
  const pool = shuffled(
    all.filter((q) => !running.has(q.id)),
    random,
  )
  const lastMet = metAt(progress)
  const fresh = pool.filter((q) => lastMet(q) === undefined)
  if (plan.kind === 'upsc' && fresh.length > 0 && fresh.length < TEST_SIZE) return fresh
  if (fresh.length < TEST_SIZE) {
    const oldestFirst = pool.filter((q) => lastMet(q) !== undefined).sort((a, b) => lastMet(a)! - lastMet(b)!)
    return shuffled([...fresh, ...oldestFirst.slice(0, TEST_SIZE - fresh.length)], random)
  }
  const grouped = (list: Question[]) => {
    const groups = new Map<string, Question[]>()
    for (const q of list) {
      const key = plan.unit === null ? q.subject : q.topic
      groups.set(key, [...(groups.get(key) ?? []), q])
    }
    return groups
  }
  const sizes = (groups: Map<string, Question[]>) => new Map([...groups].map(([k, list]) => [k, list.length]))
  // (without the turns a unit's test had up to seven questions on one topic, while most of its topics were not in it)
  const extra = topicsInTurn(fresh.filter(isExtra))
  const others = topicsInTurn(fresh.filter((q) => !isExtra(q)))
  const out: Question[] = []
  if (plan.kind === 'mixed') {
    const asked = new Map(bank.subjects.map((s) => [s.id, s.topics.reduce((n, t) => n + bank.topicCount(s.id, t.id), 0)]))
    const units = grouped([...extra, ...others])
    const places = splitWithin(asked, sizes(units), TEST_SIZE)
    for (const [k, list] of units) out.push(...list.slice(0, places.get(k)))
  } else {
    for (const groups of [grouped(extra), grouped(others)]) {
      const places = splitWithin(sizes(groups), sizes(groups), TEST_SIZE - out.length)
      for (const [k, list] of groups) out.push(...list.slice(0, places.get(k)))
    }
  }
  return shuffled(out, random)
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

/** The paper a test is made of ("year-2024"), when its cut-off is out; undefined for every other test. */
export function cutoffYear(test: MockSession): number | undefined {
  const year = Number(/^year-(\d{4})$/.exec(test.paperKey)?.[1])
  return GS_CUTOFF[year] ? year : undefined
}

/**
 * What a score is held against: the average of the last five GS cut-offs, or that of one year, as the same share of
 * this test's marks.
 */
export function testMark(max: number, year?: number): number {
  return Math.round(((year ? GS_CUTOFF[year] : CUTOFF_AVERAGE) / 200) * max * 100) / 100
}

/** On fewer questions than this, one lucky answer moves the score across the cut-off. */
export const MIN_TO_JUDGE = 10

/** Under a fifth of the test answered: its score says nothing about the exam. */
export const tooShort = (s: ScoreBucket) => s.counted === 0 || (s.correct + s.wrong) / s.counted < 0.2

/** Whether a score may be held against the cut-off at all, on the result page and in the list of tests. */
export const canJudge = (s: ScoreBucket) => !tooShort(s) && s.counted >= MIN_TO_JUDGE

/**
 * One piece of advice from the marks by confidence. With a third taken off, guessing breaks even when one in four is
 * right, which is what blind chance gives; ruling out one option is what makes it pay.
 */
export function guessAdvice(by: MockScore['byConfidence']): string {
  const { guess, sure, fair, unmarked } = by
  const n = guess.correct + guess.wrong
  const marks = (v: number) => `${Math.abs(Math.round(v * 100) / 100)} marks`
  if (n > 0) {
    const right = `${guess.correct} of ${n} right`
    if (guess.score > 0.005)
      return `Guessing gained you ${marks(guess.score)} (${right}): it pays when more than one in four is right, so keep guessing where you can rule out an option.`
    if (guess.score < -0.005)
      return `Guessing cost you ${marks(guess.score)} (${right}): it only pays when more than one in four is right, so guess only where you can rule out at least one option, and leave the rest blank.`
    return `Guessing neither gained nor cost you anything (${right}): it starts to pay when you can rule out at least one option first.`
  }
  const sureOf = sure.correct + sure.wrong
  if (sure.wrong >= 2 && sure.correct / sureOf < 0.8)
    return `You were sure ${sureOf} times and right ${sure.correct} times: each of those ${sure.wrong} cost you ${marks(MARK / 3)} and comes back first in revision.`
  if (fair.correct + fair.wrong > 0 && fair.score < 0)
    return `“Fairly sure” cost you ${marks(fair.score)} here: check each statement once more before you choose, or leave the question blank.`
  if (sureOf + fair.correct + fair.wrong > 0) return 'You did not guess at all: where you can rule out one option, a guess pays on average.'
  return unmarked.counted ? 'Mark how sure you are in the next test: it shows whether guessing pays for you.' : ''
}

/** The questions of a test that had been answered, or whose answer had been shown, before it began. */
export function seenBefore(questions: Question[], progress: Progress, before: number): Set<string> {
  const ids = new Set(questions.map((q) => q.id))
  return new Set(progress.attempts.filter((a) => a.t < before && (a.choice || a.seen) && ids.has(a.qid)).map((a) => a.qid))
}

export const scoreOf = (bank: BankIndex, test: MockSession) => scoreMock(testQuestions(bank, test), test.answers, test.confidence)

// ---------------------------------------------------------------- a test that ran out of time while the student was away

const KEY = 'polity-test-results-seen'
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
