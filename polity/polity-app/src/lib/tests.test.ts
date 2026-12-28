import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Choice, Confidence, MockSession, Progress, Question } from '../types'
import { indexBank, isExtra } from './bank'
import { fullBank, realBank, upscBank, withExtra, wrongOf } from './fixtures'
import { CUTOFF_AVERAGE, CUTOFF_YEARS } from './cutoffs'
import { testInsight } from './insights'
import { emptyProgress } from './progressData'
import { isScorable, scoreMock } from './scoring'
import { applyAnswer } from './store'
import {
  buildTest,
  canJudge,
  cutoffYear,
  guessAdvice,
  markResultSeen,
  seenBefore,
  TEST_SIZE,
  testDurationMs,
  testMark,
  testOffer,
  testPlans,
  testQuestions,
  tooShort,
  unseenTimedOut,
} from './tests'

/** UPSC's questions and 18 made-up ones in each chapter, 25 of them kept back for each unseen paper */
const bank = fullBank(18, 25)
const index = indexBank(bank)
const plans = testPlans(index)
const plan = (key: string) => plans.find((p) => p.key === key)!
const unit6 = plan('unit-6')
const NOW = new Date(2026, 11, 21, 10).getTime()
const DAY = 86_400_000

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
  it('are a mixed one, one of UPSC’s own, one for each unit and each year, and two unseen papers', () => {
    expect(plans.map((p) => p.key)).toEqual([
      'mixed',
      'upsc',
      ...['1', '2', '3', '4', '5', '6', '7'].map((u) => 'unit-' + u),
      ...[2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016].map((y) => 'year-' + y),
      'unseen-1',
      'unseen-2',
    ])
  })
  it('have no unseen paper when no question is kept back', () => {
    expect(testPlans(indexBank(upscBank)).some((p) => p.kind === 'unseen')).toBe(false)
  })
  it('say how many questions and minutes they will really have', () => {
    const p = emptyProgress()
    for (const b of [index, indexBank(realBank), indexBank(upscBank)]) {
      for (const one of testPlans(b)) {
        const offer = testOffer(b, p, one)
        expect(buildTest(b, p, one, 7)).toHaveLength(offer.size)
        expect(offer.minutes).toBe(Math.round(offer.size * 1.2))
        expect(offer.size).toBeGreaterThan(0)
      }
    }
  })
  it('run at UPSC’s pace: 100 questions in two hours', () => {
    expect(testDurationMs(100)).toBe(2 * 60 * 60_000)
    expect(testDurationMs(TEST_SIZE)).toBe(30 * 60_000)
  })
})

describe('the questions of a test', () => {
  it('are 25 different scorable questions of its own unit', () => {
    for (const one of plans.filter((p) => p.kind !== 'year')) {
      const qs = buildTest(index, emptyProgress(), one, 7)
      expect(new Set(qs.map((q) => q.id)).size).toBe(TEST_SIZE)
      expect(qs.every(isScorable)).toBe(true)
      if (one.unit) expect(new Set(qs.map((q) => q.subject))).toEqual(new Set([one.unit]))
    }
  })

  const askedOf = (subject: string) => bank.questions.filter((q) => q.kind === 'upsc' && q.subject === subject).length

  it('come from every unit in the mixed test, by how often UPSC asks it', () => {
    const qs = buildTest(index, emptyProgress(), plan('mixed'), 7)
    const all = bank.questions.filter((q) => q.kind === 'upsc').length
    for (const s of index.subjects) {
      const share = (askedOf(s.id) / all) * TEST_SIZE
      const got = qs.filter((q) => q.subject === s.id).length
      expect(got).toBeGreaterThanOrEqual(Math.floor(share))
      expect(got).toBeLessThanOrEqual(Math.ceil(share))
    }
  })

  it('give the places of a unit with too few untried questions to the other units', () => {
    const most = index.subjects.map((s) => s.id).sort((a, b) => askedOf(b) - askedOf(a))[0]
    const own = index.questions.filter((q) => q.subject === most && isScorable(q))
    const qs = buildTest(index, answerAll(own.slice(1), () => NOW), plan('mixed'), 7)
    expect(qs).toHaveLength(TEST_SIZE)
    expect(qs.filter((q) => q.subject === most)).toEqual([own[0]])
  })

  it('are UPSC’s own only in the UPSC test: 25 untried ones, or the fewer that are left', () => {
    const upsc = index.questions.filter((q) => q.kind === 'upsc' && isScorable(q))
    const some = buildTest(index, answerAll(upsc.slice(0, 60), () => NOW), plan('upsc'), 7)
    expect(some).toHaveLength(TEST_SIZE)
    expect(some.every((q) => upsc.slice(60).includes(q))).toBe(true)
    const last = answerAll(upsc.slice(0, -6), () => NOW)
    expect(new Set(buildTest(index, last, plan('upsc'), 7))).toEqual(new Set(upsc.slice(-6)))
    expect(testOffer(index, last, plan('upsc'))).toMatchObject({ size: 6, minutes: 7, untried: 6 })
    // none left: the 25 met longest ago
    const all = answerAll(upsc, (i) => NOW + i)
    expect(new Set(buildTest(index, all, plan('upsc'), 7))).toEqual(new Set(upsc.slice(0, 25)))
  })

  it('are extra ones in the mixed test and that of a unit, from the first day on, and in no other', () => {
    const more = indexBank(withExtra(bank))
    const offered = (key: string, p = emptyProgress(), seed = 7) => buildTest(more, p, testPlans(more).find((x) => x.key === key)!, seed)
    for (const key of ['mixed', 'unit-1', 'unit-6']) expect(offered(key).every(isExtra), key).toBe(true)
    for (const key of ['upsc', 'year-2024', 'unseen-1']) expect(offered(key).some(isExtra), key).toBe(false)
    // the units of the mixed test stay those of UPSC's papers
    const units = (qs: Question[]) => more.subjects.map((s) => qs.filter((q) => q.subject === s.id).length)
    expect(units(offered('mixed'))).toEqual(units(buildTest(index, emptyProgress(), plan('mixed'), 7)))
    // when few are left, they come first and the first round fills the test
    const extras = more.questions.filter((q) => isExtra(q) && q.subject === '6')
    const p = answerAll(extras.slice(0, -5), () => NOW)
    const last = offered('unit-6', p)
    expect(last).toHaveLength(TEST_SIZE)
    expect(new Set(last.filter(isExtra))).toEqual(new Set(extras.slice(-5)))
    expect(testOffer(more, p, unit6).untried).toBeGreaterThan(TEST_SIZE)
  })

  it('are on as many topics as there are, in a test of one unit: none twice while another has not come', () => {
    const more = indexBank(withExtra(bank))
    for (const unit of more.subjects.map((s) => s.id)) {
      const qs = buildTest(more, emptyProgress(), testPlans(more).find((x) => x.key === 'unit-' + unit)!, 7)
      for (const chapter of new Set(qs.map((q) => q.topic))) {
        const times = new Map(more.questions.filter((q) => isExtra(q) && q.topic === chapter).map((q) => [q.point, 0]))
        for (const q of qs.filter((x) => x.topic === chapter)) times.set(q.point, times.get(q.point)! + 1)
        const left = [...times].filter(([, n]) => n === 0).length
        if (left) expect(Math.max(...times.values()), chapter).toBe(1)
      }
    }
  })

  it('are all of one year, in the order of the paper, however often they were met', () => {
    const own = bank.questions.filter((q) => q.year === 2024 && isScorable(q)).sort((a, b) => a.number! - b.number!)
    expect(buildTest(index, emptyProgress(), plan('year-2024'), 7)).toEqual(own)
    expect(buildTest(index, answerAll(own, () => NOW), plan('year-2024'), 8)).toEqual(own)
    // one that UPSC dropped is not in the test of its year
    const dropped = bank.questions.filter((q) => q.kind === 'upsc' && !isScorable(q))
    expect(dropped.length).toBeGreaterThan(0)
    for (const q of dropped) expect(buildTest(index, emptyProgress(), plan(`year-${q.year}`), 7)).not.toContain(q)
  })

  it('are kept back everywhere else until their unseen paper is taken', () => {
    const first = buildTest(index, emptyProgress(), plan('unseen-1'), 7)
    expect(new Set(first)).toEqual(new Set(bank.questions.filter((q) => q.held === 1)))
    for (const one of plans.filter((p) => p.kind !== 'unseen')) expect(buildTest(index, emptyProgress(), one, 9).some((q) => q.held)).toBe(false)
    expect(index.questions.some((q) => q.held)).toBe(false)
    const after = indexBank(bank, '1')
    expect(after.questions.filter((q) => q.held).every((q) => q.held === 1)).toBe(true)
    expect(after.questions.length).toBe(index.questions.length + 25)
  })

  it('follow from the seed, and differ with another one', () => {
    const ids = (seed: number) => buildTest(index, emptyProgress(), plan('mixed'), seed).map((q) => q.id)
    expect(ids(7)).toEqual(ids(7))
    expect(ids(7)).not.toEqual(ids(8))
  })

  it('are ones not tried yet while enough of them are left', () => {
    const pool = index.questions.filter((q) => q.subject === '6' && isScorable(q))
    const tried = pool.slice(0, pool.length - 30)
    const qs = buildTest(index, answerAll(tried, () => NOW), unit6, 7)
    expect(qs).toHaveLength(TEST_SIZE)
    expect(qs.some((q) => tried.includes(q))).toBe(false)
  })

  it('are filled with the ones tried longest ago when too few are left', () => {
    const pool = index.questions.filter((q) => q.subject === '6' && isScorable(q))
    const fresh = pool.slice(-10)
    const tried = pool.slice(0, -10)
    const qs = buildTest(index, answerAll(tried, (i) => NOW - (tried.length - i) * DAY), unit6, 7)
    expect(new Set(qs)).toEqual(new Set([...fresh, ...tried.slice(0, 15)]))
  })

  it('are not ones whose answer has been shown, while enough others are left', () => {
    const pool = index.questions.filter((q) => q.subject === '6' && isScorable(q))
    const looked = pool.slice(0, pool.length - 25)
    const p: Progress = {
      ...emptyProgress(),
      attempts: looked.map((q, i) => ({ qid: q.id, t: NOW + i, choice: null, correct: null, confidence: null, mode: 'practice', seen: true })),
    }
    expect(new Set(buildTest(index, p, unit6, 7))).toEqual(new Set(pool.slice(-25)))
    expect(seenBefore(pool, p, NOW + 3)).toEqual(new Set(looked.slice(0, 3).map((q) => q.id)))
  })

  it('leave out the ones in a test that is still running', () => {
    const first = buildTest(index, emptyProgress(), unit6, 7)
    const p = { ...emptyProgress(), mocks: [session({ ids: first.map((q) => q.id) })] }
    expect(buildTest(index, p, unit6, 7).some((q) => first.includes(q))).toBe(false)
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

  it('is that year’s own cut-off for a paper whose cut-off is out', () => {
    expect(cutoffYear(session({ paperKey: 'year-2023' }))).toBe(2023)
    expect(testMark(200, 2023)).toBeCloseTo(75.41, 2)
    expect(cutoffYear(session({ paperKey: 'year-2026' }))).toBeUndefined()
    expect(cutoffYear(session({ paperKey: 'unit-6' }))).toBeUndefined()
  })

  it('is nothing at all for a test too short to judge: under a fifth answered, or fewer than ten questions', () => {
    const score = (size: number, answered: number) => {
      const qs = index.questions.filter(isScorable).slice(0, size)
      return scoreMock(qs, Object.fromEntries(qs.slice(0, answered).map((q) => [q.id, q.answer!])))
    }
    expect([score(25, 25), score(25, 5), score(10, 10)].map(canJudge)).toEqual([true, true, true])
    expect([score(25, 4), score(25, 0), score(9, 9), score(0, 0)].map(canJudge)).toEqual([false, false, false, false])
    expect(tooShort(score(9, 9))).toBe(false)
  })

  it('says which questions had been answered before the test began', () => {
    const [a, b, c] = index.questions.filter(isScorable)
    const p = answerAll([a, b], (i) => (i ? NOW + 1 : NOW - 1))
    expect([...seenBefore([a, b, c], p, NOW)]).toEqual([a.id])
  })
})

describe('the advice after a test', () => {
  const qs = index.questions.filter(isScorable).slice(0, 12)
  /** e.g. { guess: [2, 6] }: 2 right and 6 wrong guesses */
  const advice = (given: Partial<Record<Confidence, [number, number]>>) => {
    const answers: Record<string, Choice> = {}
    const confidence: Record<string, Confidence> = {}
    let i = 0
    for (const [level, [right, wrong]] of Object.entries(given) as [Confidence, [number, number]][]) {
      for (let k = 0; k < right + wrong; k++) {
        const q = qs[i++]
        answers[q.id] = k < right ? q.answer! : wrongOf(q)
        confidence[q.id] = level
      }
    }
    return guessAdvice(scoreMock(qs, answers, confidence).byConfidence)
  }
  it('says what guessing gained or lost at a third off', () => {
    expect(advice({ guess: [3, 3] })).toMatch(/^Guessing gained you 4 marks \(3 of 6 right\)/)
    expect(advice({ guess: [1, 6] })).toMatch(/^Guessing cost you 2 marks \(1 of 7 right\)/)
    expect(advice({ guess: [1, 3] })).toMatch(/^Guessing neither gained nor cost you anything \(1 of 4 right\)/)
  })
  it('speaks of the sure answers when nothing was guessed, and never of nothing', () => {
    expect(advice({ sure: [4, 4] })).toMatch(/^You were sure 8 times and right 4 times/)
    expect(advice({ sure: [8, 0] })).toMatch(/^You did not guess at all/)
    expect(advice({})).toBe('')
  })
})

describe('what a test says', () => {
  const qs = buildTest(index, emptyProgress(), plan('mixed'), 7)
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
    expect([...stored.keys()].every((k) => k.startsWith('polity-'))).toBe(true)
  })
  it('is not news when it was submitted in time, is still running, or is two weeks old', () => {
    expect(unseenTimedOut(p({ submittedAt: end - 1 }), end)).toBeNull()
    expect(unseenTimedOut(p({}), end)).toBeNull()
    expect(unseenTimedOut(p({ submittedAt: end }), end + 15 * DAY)).toBeNull()
  })
})
