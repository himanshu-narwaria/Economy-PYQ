import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildBank } from '../../scripts/build-bank.mjs'
import type { Attempt, Choice, Progress, Question } from '../types'
import { indexBank } from './bank'
import { emptyProgress } from './progressData'
import { isScorable } from './scoring'
import { applyAnswer } from './store'
import { dayNumber } from './srs'
import { buildMission, quickSet, setShape, streak } from './today'

const { bank } = buildBank()
/** the UPSC questions alone, so that the numbers below stay the same whatever is written later */
const index = indexBank({ ...bank, questions: bank.questions.filter((q) => q.kind === 'upsc') })
const everything = indexBank(bank)
const scorable = index.questions.filter(isScorable)
const NOW = new Date(2026, 11, 21, 10).getTime()
const TODAY = dayNumber(NOW)
const DAY = 86_400_000
const wrongOf = (q: Question) => (['a', 'b', 'c', 'd'] as const).find((c) => c !== q.answer && !q.alsoAccepted?.includes(c))!
/** Answer these questions with the device clock at `t` (revision dates are counted from the clock). */
function answerAll(qs: Question[], pick: (q: Question) => Choice, t: number): Progress {
  vi.useFakeTimers({ now: t })
  return qs.reduce((acc, q) => applyAnswer(acc, q, pick(q), 'sure', 'practice', t), emptyProgress())
}
afterEach(() => void vi.useRealTimers())
const key = (q: Question) => q.subject + '/' + q.topic

describe('today’s set', () => {
  it('starts a new student on the chapter UPSC asks most, and fills the goal', () => {
    const m = buildMission(index, emptyProgress(), 20, TODAY)
    expect(m.fresh).toHaveLength(20)
    expect(m.due).toHaveLength(0)
    const counts = index.subjects.flatMap((s) => s.topics.map((t) => index.topicCount(s.id, t.id)))
    expect(index.topicCount(m.focus!.subject, m.focus!.topic)).toBe(Math.max(...counts))
    expect(m.fresh.slice(0, 14).every((q) => key(q) === m.focus!.subject + '/' + m.focus!.topic)).toBe(true)
    expect(m.reason).toMatch(/^UPSC has asked it 17 times since 2016; you have 17 left to try\.$/)
  })

  it('never holds a question twice, a dropped one, or one already tried', () => {
    const p = answerAll(scorable.slice(0, 60), (q) => q.answer!, NOW - 3 * DAY)
    const m = buildMission(index, p, 50, TODAY)
    const ids = [...m.due, ...m.fresh].map((q) => q.id)
    expect(ids).toHaveLength(50)
    expect(new Set(ids).size).toBe(50)
    expect(m.fresh.every((q) => isScorable(q) && !scorable.slice(0, 60).includes(q))).toBe(true)
  })

  it('brings yesterday’s mistakes back first and keeps room for new questions', () => {
    const p = answerAll(scorable.slice(0, 40), wrongOf, NOW - 2 * DAY)
    const m = buildMission(index, p, 20, TODAY)
    expect(m.backlog).toBe(40)
    expect(m.behind).toBe(true)
    expect(m.due).toHaveLength(18)
    expect(m.fresh).toHaveLength(2)
  })

  it('gives the whole day to revision when every question has been tried', () => {
    const p = answerAll(scorable, wrongOf, NOW - 2 * DAY)
    const m = buildMission(index, p, 20, TODAY)
    expect(m.fresh).toHaveLength(0)
    expect(m.due).toHaveLength(20)
    expect(m.focus).toBeNull()
  })

  it('is empty, not broken, when all is done and nothing is due', () => {
    const p = answerAll(scorable, (q) => q.answer!, NOW - 2 * DAY)
    const m = buildMission(index, p, 20, TODAY)
    expect(m.due.length + m.fresh.length).toBe(0)
  })

  it('works the same with the new questions in: a full set, nothing twice, the most asked chapter first', () => {
    const m = buildMission(everything, emptyProgress(), 50, TODAY)
    expect(new Set(m.fresh.map((q) => q.id)).size).toBe(50)
    const counts = everything.subjects.flatMap((s) => s.topics.map((t) => everything.topicCount(s.id, t.id)))
    expect(everything.topicCount(m.focus!.subject, m.focus!.topic)).toBe(Math.max(...counts))
    // in a chapter, UPSC's own questions come before the new ones
    const kinds = m.fresh.filter((q) => key(q) === m.focus!.subject + '/' + m.focus!.topic).map((q) => q.kind)
    expect(kinds).toEqual([...kinds].sort().reverse())
  })

  it('divides the goal', () => {
    expect(setShape(20, 0)).toEqual({ behind: false, revision: 0, fresh: 20 })
    expect(setShape(20, 15)).toEqual({ behind: false, revision: 15, fresh: 5 })
    expect(setShape(20, 200)).toEqual({ behind: true, revision: 18, fresh: 2 })
  })
})

describe('quick 10 and the streak', () => {
  it('prefers untried questions, then falls back to any', () => {
    const tried = answerAll(scorable.slice(0, -10), (q) => q.answer!, NOW)
    expect(quickSet(index.questions, tried).map((q) => q.id).sort()).toEqual(scorable.slice(-10).map((q) => q.id).sort())
    // with only a few left, all of those are in it
    const few = answerAll(scorable.slice(0, -4), (q) => q.answer!, NOW)
    const ids = quickSet(index.questions, few).map((q) => q.id)
    expect(new Set(ids).size).toBe(10)
    expect(ids).toEqual(expect.arrayContaining(scorable.slice(-4).map((q) => q.id)))
    const all = answerAll(scorable, (q) => q.answer!, NOW)
    expect(quickSet(index.questions, all)).toHaveLength(10)
    expect(quickSet(index.inTopic('2', '25'), emptyProgress())).toHaveLength(1)
  })

  it('counts days in a row, ending today or yesterday', () => {
    const on = (d: number): Attempt => ({ qid: 'x', t: NOW - d * DAY, choice: 'a', correct: true, confidence: 'sure', mode: 'practice' })
    expect(streak({ ...emptyProgress(), attempts: [on(2), on(1)] }, TODAY)).toMatchObject({ current: 2, best: 2, today: 0, atRisk: true })
    expect(streak({ ...emptyProgress(), attempts: [on(5), on(4), on(3), on(0)] }, TODAY)).toMatchObject({ current: 1, best: 3, today: 1, atRisk: false })
    expect(streak(emptyProgress(), TODAY)).toMatchObject({ current: 0, best: 0 })
  })
})
