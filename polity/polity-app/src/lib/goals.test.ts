import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Progress, Question } from '../types'
import { indexBank, isExtra, isKept } from './bank'
import { fullBank, realBank, withExtra, wrongOf } from './fixtures'
import { extraAhead, goalText } from './goals'
import { planOf } from './plan'
import { emptyProgress } from './progressData'
import { dayNumber, parseDay, SWEEP_DAYS } from './srs'
import { applyAnswer } from './store'
import { dayOf, GOAL_CHOICES } from './today'

const START = new Date(2026, 11, 26, 10)
const TODAY = dayNumber(START.getTime())
const EXAM = parseDay('2027-05-23')!
const DAY = 86_400_000
const everything = indexBank(withExtra(realBank))
const firstRound = everything.questions.filter((q) => !isExtra(q) && q.answer)
const extras = everything.questions.filter(isExtra)
const line = (goal: number, p: Progress = emptyProgress(), today = TODAY, bank = everything) => goalText(bank, p, goal, today)
const answer = (qs: Question[], p = emptyProgress(), t = START.getTime() - DAY) => {
  vi.useFakeTimers({ now: t })
  return qs.reduce((acc, q) => applyAnswer(acc, q, q.answer!, 'sure', 'practice', t), p)
}
afterEach(() => void vi.useRealTimers())

/** A student who does the day's set every day until the last three weeks. Says how many extra ones came after day `from`. */
function course(goal: number, right: number, rightAgain: number, from: number) {
  let seed = 11
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  let p = emptyProgress()
  let guess = 0
  let had = 0
  const met = () => new Set(p.attempts.map((a) => a.qid)).size
  const given = () => new Set(p.attempts.map((a) => a.qid).filter((id) => isExtra(everything.byId.get(id)!))).size
  for (let d = 0; TODAY + d < EXAM - SWEEP_DAYS; d++) {
    const t = new Date(2026, 11, 26 + d, 10).getTime()
    vi.useFakeTimers({ now: t })
    if (d === from) {
      guess = extraAhead(everything, p, goal, TODAY + d)
      had = given()
    }
    const { mission } = dayOf(everything, p, goal, TODAY + d)
    for (const q of [...mission.due, ...mission.fresh]) {
      const ok = random() < (p.q[q.id]?.srs ? rightAgain : right)
      const c = random()
      p = applyAnswer(p, q, ok ? q.answer! : wrongOf(q), c < 0.35 ? 'sure' : c < 0.75 ? 'fair' : 'guess', 'practice', t)
    }
  }
  return { guess, came: given() - had, met: met() }
}

describe('what a daily goal brings by the exam', () => {
  it.each([
    [20, 0.65, 0.85, 0],
    [30, 0.65, 0.85, 0],
    [30, 0.55, 0.75, 30],
    [20, 0.55, 0.75, 30],
  ])('is about what a course of %i a day brings (%d right at first, %d in revision, seen from day %i)', (goal, right, again, from) => {
    const { guess, came } = course(goal, right, again, from)
    expect(Math.abs(guess - came), `${Math.round(guess)} said, ${came} came`).toBeLessThan(130)
  })

  it('says in one line each what the first round needs and how many extra questions come', () => {
    for (const goal of GOAL_CHOICES) expect(line(goal), String(goal)).toMatch(/^(not the whole first round by 10 April\. UPSC’s own questions come first\.|the first round by 10 April(, (and hardly any|then about \d+|then nearly all) extra questions(, about \d+)?)?\.)$/)
    expect(line(5)).toBe('not the whole first round by 10 April. UPSC’s own questions come first.')
    // a higher goal never brings fewer
    const all = GOAL_CHOICES.map((goal) => extraAhead(everything, emptyProgress(), goal, TODAY))
    expect(all).toEqual([...all].sort((a, b) => a - b))
    // and none brings more than Today can give: every tenth is left to the tests
    expect(extraAhead(everything, emptyProgress(), 500, TODAY)).toBe(extras.filter((q) => !isKept(q)).length)
  })

  it('follows the size of the bank, and says nothing of extra questions where there are none', () => {
    const planned = fullBank()
    expect(line(50, emptyProgress(), TODAY, indexBank(planned))).toBe('the first round by 10 April.')
    const more = indexBank(withExtra(planned))
    const open = more.questions.filter((q) => isExtra(q) && !isKept(q)).length
    expect(line(50, emptyProgress(), TODAY, more)).toBe(`the first round by 10 April, then nearly all extra questions, about ${Math.round(open / 100) * 100}.`)
  })

  it('goes on after the first round, and is silent in the last three weeks', () => {
    const done = answer(firstRound)
    expect(planOf(everything, done, TODAY).left).toBe(0)
    expect(line(50, done)).toMatch(/^revision first, then (about \d+|nearly all) extra questions/)
    expect(line(50, answer(extras.slice(0, 5), done))).toMatch(/^revision first, then (about \d+ more|nearly all the other) extra questions/)
    expect(line(20, answer(extras, done))).toBe('revision.')
    for (const day of [EXAM - SWEEP_DAYS, EXAM - 1, EXAM, EXAM + 3]) expect(GOAL_CHOICES.map((goal) => line(goal, done, day)).join('')).toBe('')
  })
})
