import { describe, expect, it } from 'vitest'
import type { Attempt } from '../types'
import { capDue, examDay, EXAM_DATE, INTERVALS, nextSrs, parseDay, replaySrs, stepsOf, SWEEP_DAYS, unknownSrs } from './srs'

const TODAY = parseDay('2026-12-26')!
const EXAM = parseDay('2027-05-23')!

describe('the exam day', () => {
  it('is 23 May 2027 unless the student sets another', () => {
    expect(EXAM_DATE).toBe('2027-05-23')
    expect(examDay()).toBe(EXAM)
    expect(EXAM - TODAY).toBe(148)
    expect(examDay({ examDate: '2027-06-06' })! - EXAM).toBe(14)
    expect(examDay({ examDate: 'soon' })).toBe(EXAM)
  })
  it('knows a real date', () => {
    for (const bad of ['2027-02-30', '2027-13-01', '27-05-23', '0202-05-23', null, 5]) expect(parseDay(bad)).toBeUndefined()
  })
})

describe('capDue: no revision after the exam', () => {
  it('leaves a date before the exam alone, and every date once the exam is over', () => {
    expect(capDue(TODAY + 60, TODAY, EXAM)).toBe(TODAY + 60)
    expect(capDue(EXAM - 1, TODAY, EXAM)).toBe(EXAM - 1)
    expect(capDue(EXAM + 65, EXAM, EXAM)).toBe(EXAM + 65)
    expect(capDue(EXAM + 65, EXAM + 5, EXAM)).toBe(EXAM + 65)
    expect(capDue(EXAM + 65, TODAY)).toBe(EXAM + 65)
  })
  it('brings any other date before the exam, not earlier than half the time that is left, and within its last three weeks', () => {
    for (let left = 2; left <= 100; left++)
      for (const interval of INTERVALS) {
        const today = EXAM - left
        const due = capDue(today + interval, today, EXAM)
        expect(due).toBeGreaterThan(today)
        expect(due).toBeLessThan(EXAM)
        expect(due).toBeLessThanOrEqual(today + interval)
        if (due !== today + interval) {
          expect(due - today).toBeGreaterThanOrEqual(Math.floor(left / 2))
          expect(EXAM - due).toBeLessThanOrEqual(SWEEP_DAYS)
        }
      }
  })
  it('spreads what was answered on different days: no single day gets it all', () => {
    const days = new Map<number, number>()
    for (let today = EXAM - 59; today < EXAM - 21; today++) {
      const due = capDue(today + 60, today, EXAM)
      days.set(due, (days.get(due) ?? 0) + 1)
    }
    expect(Math.max(...days.values())).toBeLessThanOrEqual(3)
    expect(days.size).toBeGreaterThanOrEqual(15)
  })
})

describe('a right answer that was a guess', () => {
  it('before its day changes nothing: not the date, not the step, not the mark of a misconception', () => {
    const state = { srs: { box: 1, due: TODAY + 4, hot: true } }
    expect(nextSrs(state, true, 'guess', TODAY, EXAM).srs).toEqual(state.srs)
  })
  it('on its day moves up like any other, but a misconception stays marked', () => {
    expect(nextSrs({ srs: { box: 0, due: TODAY, hot: true } }, true, 'guess', TODAY, EXAM).srs).toEqual({ box: 1, due: TODAY + 7, hot: true })
  })
  it('never retires a question: the last step comes once more', () => {
    expect(nextSrs({ srs: { box: 2, due: TODAY } }, true, 'guess', TODAY, EXAM)).toEqual({ srs: { box: 2, due: TODAY + 42 }, mastered: false })
  })
  it('of a question not in revision puts it there, for a look after a week', () => {
    expect(nextSrs({}, true, 'guess', TODAY).srs).toEqual({ box: 1, due: TODAY + 7 })
  })
})

describe('the ladder', () => {
  it('climbs a day, a week and six weeks, and retires', () => {
    let state = nextSrs({}, false, 'sure', TODAY)
    expect(state.srs).toEqual({ box: 0, due: TODAY + 1, hot: true })
    let day = TODAY
    for (const wait of [7, 42]) {
      day = state.srs!.due
      state = nextSrs(state, true, 'sure', day)
      expect(state.srs!.due - day).toBe(wait)
      expect(state.srs!.hot).toBeUndefined()
    }
    expect(nextSrs(state, true, 'sure', state.srs!.due)).toEqual({ srs: undefined, mastered: true })
  })
  it('has its own steps for memory cards, told from questions by their ids', () => {
    expect(stepsOf('c13-4')).toEqual([1, 3, 7, 21, 60])
    for (const id of ['2024-gs-011', 'n13-4', 'ch13']) expect(stepsOf(id)).toBe(INTERVALS)
  })
})

describe('an answer that was not given', () => {
  it('comes back the next day, on the first step; a second look changes nothing', () => {
    const { srs } = unknownSrs({}, TODAY, EXAM)
    expect(srs).toEqual({ box: 0, due: TODAY + 1 })
    expect(unknownSrs({ srs }, TODAY, EXAM).srs).toBe(srs)
    expect(unknownSrs({ srs: { box: 2, due: TODAY, hot: true } }, TODAY, EXAM).srs).toEqual({ box: 0, due: TODAY + 1, hot: true })
  })
  it('is there again when the state is worked out from the log', () => {
    const t = Date.now()
    const log = (x: Partial<Attempt>): Attempt => ({ qid: 'q', t, choice: null, correct: null, confidence: null, mode: 'mock', ...x })
    expect(replaySrs([log({ blank: true })]).srs?.box).toBe(0)
    expect(replaySrs([log({ seen: true })]).srs?.box).toBe(0)
    expect(replaySrs([log({ skipped: true })]).srs).toBeUndefined()
  })
})
