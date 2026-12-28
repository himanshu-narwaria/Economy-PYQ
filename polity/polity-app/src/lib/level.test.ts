import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Progress, Question } from '../types'
import { fullBank, withExtra, wrongOf } from './fixtures'
import { levelOf } from './level'
import { emptyProgress } from './progressData'
import { doneText, tallyOf } from './stats'
import { applyAnswer, applyUnknown } from './store'

const chapter = fullBank().questions.filter((q) => q.kind === 'new' && q.topic === '3').slice(0, 10)
const START = new Date(2027, 0, 4, 9).getTime()
const DAY = 86_400_000

function answer(p: Progress, qs: Question[], right: boolean, day: number): Progress {
  vi.useFakeTimers({ now: START + day * DAY })
  return qs.reduce((acc, q) => applyAnswer(acc, q, right ? q.answer! : wrongOf(q), 'sure', 'practice', Date.now()), p)
}
afterEach(() => void vi.useRealTimers())

describe('the label of a chapter', () => {
  it('starts at "not started" and is strong after most first tries were right', () => {
    expect(levelOf(chapter, emptyProgress())).toBe('new')
    expect(levelOf([], emptyProgress())).toBe('new')
    expect(levelOf(chapter, answer(emptyProgress(), chapter.slice(0, 2), true, 0))).toBe('learning')
    expect(levelOf(chapter, answer(emptyProgress(), chapter.slice(0, 8), true, 0))).toBe('strong')
  })

  it('takes the first round as the whole: extra questions not tried do not hold it back, those tried count', () => {
    const extras = withExtra({ ...fullBank(), questions: chapter }).questions
    expect(extras).toHaveLength(20)
    const p = answer(emptyProgress(), chapter, true, 0)
    expect(levelOf(extras, p)).toBe('strong')
    expect(levelOf(extras, answer(p, extras.slice(10), false, 1))).toBe('learning')
    expect(doneText(tallyOf(extras, p))).toBe('10 of 10 done')
    expect(tallyOf(extras, answer(p, extras.slice(10, 13), false, 1))).toEqual({ total: 10, done: 10, extra: 3, judged: 13, correct: 10 })
    expect(doneText(tallyOf(extras, answer(emptyProgress(), extras.slice(8, 13), true, 1)), 'questions')).toBe('2 of 10 questions + 3 extra')
  })

  it('does not stick at "needs work": revision leads through recovering to strong', () => {
    let p = answer(emptyProgress(), chapter, false, 0)
    expect(levelOf(chapter, p)).toBe('shaky')
    // right on the next day: put right, but not yet known after some days
    p = answer(p, chapter, true, 1)
    expect(levelOf(chapter, p)).toBe('recovering')
    p = answer(p, chapter, true, 8)
    expect(levelOf(chapter, p)).toBe('strong')
  })

  it('goes down again when revision goes wrong, however good the first tries were', () => {
    const p = answer(answer(emptyProgress(), chapter, true, 0), chapter.slice(0, 6), false, 30)
    expect(levelOf(chapter, p)).toBe('shaky')
  })

  it('does not count a question whose answer was looked at first as known', () => {
    let p = emptyProgress()
    vi.useFakeTimers({ now: START })
    for (const q of chapter) p = applyUnknown(p, q, { mode: 'practice', seen: true }, START)
    expect(levelOf(chapter, p)).toBe('new')
    expect(levelOf(chapter, answer(p, chapter, true, 1))).toBe('recovering')
  })
})
