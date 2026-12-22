import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildBank } from '../../scripts/build-bank.mjs'
import type { Choice, MockSession, Progress, Question } from '../types'
import { indexBank } from './bank'
import { CUTOFF_AVERAGE, CUTOFF_YEARS } from './cutoffs'
import { testInsight } from './insights'
import { emptyProgress } from './progressData'
import { isScorable, scoreMock } from './scoring'
import { applyAnswer } from './store'
import { buildTest, markResultSeen, seenBefore, TEST_SIZE, testDurationMs, testMark, testPlans, testQuestions, unseenTimedOut } from './tests'

const { bank } = buildBank()
const index = indexBank(bank)
const plans = testPlans(index)
const NOW = new Date(2026, 11, 21, 10).getTime()
const DAY = 86_400_000
const wrongOf = (q: Question) => (['a', 'b', 'c', 'd'] as const).find((c) => c !== q.answer && !q.alsoAccepted?.includes(c))!
const answerAll = (qs: Question[], t: (i: number) => number, p: Progress = emptyProgress()) =>
  qs.reduce((acc, q, i) => applyAnswer(acc, q, q.answer!, 'sure', 'practice', t(i)), p)
const session = (over: Partial<MockSession> = {}): MockSession => ({
  id: 't1',
  paperKey: 'mixed',
  startedAt: NOW,
  durationMs: testDurationMs(TEST_SIZE),
  answers: {},
  confidence: {},
  review: {},
  cursor: 0,
  ...over,
})

describe('the tests on offer', () => {
  it('are one mixed test and one for each pillar', () => {
    expect(plans.map((p) => p.pillar)).toEqual([null, '1', '2', '3', '4', '5', '6'])
    expect(new Set(plans.map((p) => p.key)).size).toBe(7)
  })
  it('run at UPSC’s pace: 100 questions in two hours', () => {
    expect(testDurationMs(100)).toBe(2 * 60 * 60_000)
    expect(testDurationMs(TEST_SIZE)).toBe(30 * 60_000)
  })
})

describe('the questions of a test', () => {
  it('are 25 different scorable questions of its own pillar', () => {
    for (const plan of plans) {
      const qs = buildTest(index, emptyProgress(), plan, 7)
      expect(new Set(qs.map((q) => q.id)).size).toBe(TEST_SIZE)
      expect(qs.every(isScorable)).toBe(true)
      if (plan.pillar) expect(new Set(qs.map((q) => q.subject))).toEqual(new Set([plan.pillar]))
    }
  })

  it('come from every pillar in the mixed test, by the size of each', () => {
    const qs = buildTest(index, emptyProgress(), plans[0], 7)
    const scorable = index.questions.filter(isScorable)
    for (const s of index.subjects) {
      const share = (scorable.filter((q) => q.subject === s.id).length / scorable.length) * TEST_SIZE
      const got = qs.filter((q) => q.subject === s.id).length
      expect(got).toBeGreaterThanOrEqual(Math.floor(share))
      expect(got).toBeLessThanOrEqual(Math.ceil(share))
    }
  })

  it('follow from the seed, and differ with another one', () => {
    const ids = (seed: number) => buildTest(index, emptyProgress(), plans[0], seed).map((q) => q.id)
    expect(ids(7)).toEqual(ids(7))
    expect(ids(7)).not.toEqual(ids(8))
  })

  it('are ones not tried yet while enough of them are left', () => {
    const pool = index.questions.filter((q) => q.subject === '6' && isScorable(q))
    const tried = pool.slice(0, pool.length - 30)
    const qs = buildTest(index, answerAll(tried, () => NOW), plans[6], 7)
    expect(qs).toHaveLength(TEST_SIZE)
    expect(qs.some((q) => tried.includes(q))).toBe(false)
  })

  it('are filled with the ones tried longest ago when too few are left', () => {
    const pool = index.questions.filter((q) => q.subject === '6' && isScorable(q))
    const fresh = pool.slice(-10)
    const tried = pool.slice(0, -10)
    const qs = buildTest(index, answerAll(tried, (i) => NOW - (tried.length - i) * DAY), plans[6], 7)
    expect(new Set(qs)).toEqual(new Set([...fresh, ...tried.slice(0, 15)]))
  })

  it('are not ones whose answer has been shown, while enough others are left', () => {
    const pool = index.questions.filter((q) => q.subject === '6' && isScorable(q))
    const looked = pool.slice(0, pool.length - 25)
    const p: Progress = {
      ...emptyProgress(),
      attempts: looked.map((q, i) => ({ qid: q.id, t: NOW + i, choice: null, correct: null, confidence: null, mode: 'practice', seen: true })),
    }
    expect(new Set(buildTest(index, p, plans[6], 7))).toEqual(new Set(pool.slice(-25)))
    expect(seenBefore(pool, p, NOW + 3)).toEqual(new Set(looked.slice(0, 3).map((q) => q.id)))
  })

  it('leave out the ones in a test that is still running', () => {
    const first = buildTest(index, emptyProgress(), plans[1], 7)
    const p = { ...emptyProgress(), mocks: [session({ ids: first.map((q) => q.id) })] }
    expect(buildTest(index, p, plans[1], 7).some((q) => first.includes(q))).toBe(false)
  })

  it('are found again from the saved test, without any that left the bank', () => {
    const [a, b] = index.questions
    expect(testQuestions(index, session({ ids: [a.id, 'gone', b.id] }))).toEqual([a, b])
  })
})

describe('what a score is held against', () => {
  it('is the average of the last five cut-offs, as the same share of the marks', () => {
    expect(CUTOFF_YEARS).toBe('2021 to 2025')
    expect(CUTOFF_AVERAGE).toBeCloseTo(86.362, 3)
    expect(testMark(200)).toBeCloseTo(86.36, 2)
    expect(testMark(50)).toBeCloseTo(21.59, 2)
  })

  it('says which questions had been answered before the test began', () => {
    const [a, b, c] = index.questions.filter(isScorable)
    const p = answerAll([a, b], (i) => (i ? NOW + 1 : NOW - 1))
    expect([...seenBefore([a, b, c], p, NOW)]).toEqual([a.id])
  })
})

describe('what a test says', () => {
  const qs = buildTest(index, emptyProgress(), plans[0], 7)
  const answers: Record<string, Choice> = {}
  qs.slice(0, 10).forEach((q) => (answers[q.id] = q.answer!))
  qs.slice(10, 16).forEach((q) => (answers[q.id] = wrongOf(q)))
  const confidence = { [qs[0].id]: 'guess', [qs[10].id]: 'guess', [qs[11].id]: 'guess' } as const
  const timeOn = Object.fromEntries(qs.map((q, i) => [q.id, i === 3 ? 200_000 : 40_000]))
  const test = session({ ids: qs.map((q) => q.id), answers, confidence, timeOn })
  const a = testInsight(qs, test)

  it('the question types add up to the score', () => {
    const score = scoreMock(qs, answers).score
    expect(score).toBeCloseTo(20 - 6 * (2 / 3), 6)
    expect(a.byFormat.reduce((n, r) => n + r.net, 0)).toBeCloseTo(score, 6)
    expect(a.byFormat.reduce((n, r) => n + r.correct + r.wrong + r.blank, 0)).toBe(TEST_SIZE)
  })
  it('the score without the guesses', () => {
    expect(a.guesses).toBe(3)
    expect(a.withoutGuesses).toBeCloseTo(18 - 4 * (2 / 3), 6)
  })
  it('the pace, and the questions over three minutes', () => {
    expect(a.timing).toMatchObject({ answeredAvgSec: 50, targetSec: 72 })
    expect(a.timing!.slow.map((x) => [x.n, x.sec, x.result])).toEqual([[4, 200, 'right']])
    expect(testInsight(qs, { ...test, timeOn: undefined }).timing).toBeNull()
  })
})

describe('a test that ran out of time while the student was away', () => {
  const stored = new Map<string, string>()
  beforeEach(() => {
    stored.clear()
    vi.stubGlobal('localStorage', { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) })
  })
  afterEach(() => vi.unstubAllGlobals())
  const end = NOW + testDurationMs(TEST_SIZE)
  const p = (over: Partial<MockSession>): Progress => ({ ...emptyProgress(), mocks: [session(over)] })

  it('is news until its result is opened', () => {
    const ran = p({ submittedAt: end })
    expect(unseenTimedOut(ran, end + DAY)?.id).toBe('t1')
    markResultSeen('t1')
    expect(unseenTimedOut(ran, end + DAY)).toBeNull()
    expect([...stored.keys()].every((k) => k.startsWith('eco-'))).toBe(true)
  })
  it('is not news when it was submitted in time, is still running, or is two weeks old', () => {
    expect(unseenTimedOut(p({ submittedAt: end - 1 }), end)).toBeNull()
    expect(unseenTimedOut(p({}), end)).toBeNull()
    expect(unseenTimedOut(p({ submittedAt: end }), end + 15 * DAY)).toBeNull()
  })
})
