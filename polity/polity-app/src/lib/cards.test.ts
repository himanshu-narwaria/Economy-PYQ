import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Progress, QState } from '../types'
import { indexBank } from './bank'
import { allCards, cardState, cardsToday, drillFromParams, drillLink, dueCards, isCardId, makeRound, missedIn, NEW_PER_DAY, playRound, ROUND, scheduleCard, tallyCards, todaysCards, type Drill } from './cards'
import { bankWithNotes } from './noteFixtures'
import { cleanProgress, emptyProgress, mergeProgress } from './progressData'
import { dayNumber } from './srs'
import { streak } from './today'

// The store as a second tab would run it: fresh modules over the same storage.
const shared = vi.hoisted(() => ({ ls: new Map<string, string>(), idb: new Map<string, unknown>() }))
vi.mock('idb-keyval', () => ({
  get: (k: string) => Promise.resolve(structuredClone(shared.idb.get(k))),
  set: (k: string, v: unknown) => Promise.resolve(void shared.idb.set(k, structuredClone(v))),
  del: (k: string) => Promise.resolve(void shared.idb.delete(k)),
}))
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k: string) => shared.ls.get(k) ?? null, setItem: (k: string, v: string) => void shared.ls.set(k, String(v)), removeItem: (k: string) => void shared.ls.delete(k) },
})

const DAY = 86_400_000
const START = new Date(2026, 11, 26, 10).getTime()
const TODAY = dayNumber(START)
const EXAM = dayNumber(new Date(2027, 4, 23, 10).getTime())
const bank = indexBank(bankWithNotes())
const cards = allCards(bank)
const withCards = (q: Record<string, QState>): Progress => ({ ...emptyProgress(), q })
const answered = (box: number, due: number, on = START, first = on): QState => ({ srs: { box, due }, first, u: on, at: { srs: on } })

beforeEach(() => {
  shared.ls.clear()
  shared.idb.clear()
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(START)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function openTab() {
  vi.resetModules()
  const on: Record<string, ((e: unknown) => void)[]> = {}
  const addEventListener = (type: string, fn: (e: unknown) => void) => void (on[type] ??= []).push(fn)
  vi.stubGlobal('window', { addEventListener })
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener })
  const store = await import('./store')
  await store.loadProgress()
  const own = { ...(await import('./cards')), ...(await import('./notes')) }
  /** the browser tells this tab what another one has saved */
  const hear = () => {
    const key = [...shared.ls.keys()].find((k) => k.startsWith('polity-progress'))!
    for (const fn of on.storage ?? []) fn({ key, newValue: shared.ls.get(key) })
  }
  return { ...store, ...own, hear }
}

describe('when a card comes back', () => {
  it('a new card known at once is looked at in a week, one not known tomorrow', () => {
    expect(scheduleCard({}, true, TODAY, EXAM)).toEqual({ srs: { box: 2, due: TODAY + 7 }, mastered: false })
    expect(scheduleCard({}, false, TODAY, EXAM)).toEqual({ srs: { box: 0, due: TODAY + 1 }, mastered: false })
  })

  it('a card missed and then known in the same round still comes back tomorrow', () => {
    const missed = scheduleCard({}, false, TODAY, EXAM)
    expect(scheduleCard(missed, true, TODAY, EXAM).srs).toEqual({ box: 0, due: TODAY + 1 })
  })

  it('climbs 1, 3, 7, 21, 60 days, is then retired, and stays so while it is known', () => {
    let s: QState = scheduleCard({}, false, TODAY)
    const gaps = []
    for (let day = TODAY; s.srs; ) {
      gaps.push(s.srs.due - day)
      day = s.srs.due
      s = scheduleCard(s, true, day)
    }
    expect(gaps).toEqual([1, 3, 7, 21, 60])
    expect(s.mastered).toBe(true)
    expect(scheduleCard(s, true, TODAY)).toEqual({ srs: undefined, mastered: true })
    expect(scheduleCard(s, false, TODAY).srs).toEqual({ box: 0, due: TODAY + 1 })
  })

  it('never after the exam', () => {
    for (let left = 2; left < 70; left++)
      for (let box = 0; box < 5; box++) {
        const today = EXAM - left
        const { srs } = scheduleCard({ srs: { box, due: today } }, true, today, EXAM)
        if (srs) expect(srs.due).toBeLessThan(EXAM)
      }
  })

  it('new, not yet and known are told apart', () => {
    expect(cardState(undefined)).toBe('new')
    expect(cardState({ note: 'x' })).toBe('new')
    expect(cardState({ srs: { box: 0, due: 1 } })).toBe('again')
    expect(cardState({ srs: { box: 2, due: 1 } })).toBe('known')
    expect(cardState({ mastered: true })).toBe('known')
    expect(['c13-4', 'c5-12'].every(isCardId)).toBe(true)
    expect(['ch13', 'last13', 'n13-4', '2024-gs-011', 'unseen-1'].some(isCardId)).toBe(false)
  })
})

describe('what is asked today', () => {
  it('at most fifteen new cards a day, from every chapter in turn, the opened chapter first', () => {
    const start = todaysCards(bank, emptyProgress(), TODAY)
    expect(start.due).toEqual([])
    expect(start.fresh).toHaveLength(NEW_PER_DAY)
    // UPSC asks chapter 15 more than 13; the third card of 13 is its last
    expect(start.fresh.slice(0, 7).map((c) => c.id)).toEqual(['c15-1', 'c13-1', 'c15-2', 'c13-2', 'c15-3', 'c13-3', 'c15-4'])
    expect(todaysCards(bank, withCards({ ch13: { first: START } }), TODAY).fresh.slice(0, 4).map((c) => c.id)).toEqual(['c13-1', 'c13-2', 'c13-3', 'c15-1'])
  })

  it('what was new today is taken off the limit, whatever the answer; what was new before is not', () => {
    const p = withCards({ 'c15-1': answered(2, TODAY + 7), 'c15-2': answered(0, TODAY + 1), 'c15-3': answered(3, TODAY + 21, START, START - 9 * DAY), 'c15-4': answered(0, TODAY, START - DAY) })
    expect(cardsToday(p, TODAY)).toEqual({ done: 3, fresh: 2 })
    const { due, fresh } = todaysCards(bank, p, TODAY)
    expect(due.map((c) => c.id)).toEqual(['c15-4'])
    expect(fresh).toHaveLength(NEW_PER_DAY - 2)
    // tomorrow the full number again
    expect(cardsToday(p, TODAY + 1)).toEqual({ done: 0, fresh: 0 })
  })

  it('due cards come first, the most overdue for its step before the others', () => {
    const p = withCards({ 'c15-1': answered(3, TODAY - 3, START - 30 * DAY), 'c15-2': answered(0, TODAY - 1, START - 2 * DAY), 'c15-3': answered(2, TODAY + 2, START - DAY) })
    expect(dueCards(cards, p, TODAY).map((c) => c.id)).toEqual(['c15-2', 'c15-1'])
    const round = makeRound(bank, p, { kind: 'today' }, TODAY)
    expect(round).toHaveLength(ROUND)
    expect(round.slice(0, 2)).toEqual(['c15-2', 'c15-1'])
    expect(round).not.toContain('c15-3')
  })

  it('drills: by kind, unit, chapter and those not yet known', () => {
    const p = withCards({ 'c15-1': answered(0, TODAY + 1), 'c13-2': answered(2, TODAY + 7), 'c13-3': answered(3, TODAY + 3, START - DAY) })
    // not yet known today, then new, then known: soonest back first
    expect(makeRound(bank, p, { kind: 'type', type: 'article' }, TODAY)).toEqual(['c15-1', 'c13-3', 'c13-2'])
    expect(makeRound(bank, p, { kind: 'again' }, TODAY)).toEqual(['c15-1'])
    expect(makeRound(bank, p, { kind: 'type', type: 'where' }, TODAY)).toEqual(['c15-3'])
    // a chapter's drill is the whole chapter, also when that is more than a round
    expect(makeRound(bank, p, { kind: 'chapter', chapter: '15' }, TODAY)).toHaveLength(18)
    expect(makeRound(bank, p, { kind: 'unit', unit: bank.chapter('15')!.unit.id }, TODAY)).toHaveLength(ROUND)
    expect(makeRound(bank, p, { kind: 'chapter', chapter: '8' }, TODAY)).toEqual([])
    const t = tallyCards(cards, p, TODAY)
    expect(t).toEqual({ total: 21, known: 2, again: 1, due: 0 })
  })

  it('a drill is kept in the address', () => {
    const all: Drill[] = [{ kind: 'today' }, { kind: 'again' }, { kind: 'type', type: 'where' }, { kind: 'unit', unit: '4' }, { kind: 'chapter', chapter: '15' }]
    for (const d of all) expect(drillFromParams(new URLSearchParams(drillLink(d).split('?')[1] ?? ''))).toEqual(d)
    expect(drillFromParams(new URLSearchParams('type=nonsense'))).toEqual({ kind: 'today' })
  })

  it('no notes at all: no cards, no error', () => {
    const none = indexBank(bankWithNotes(undefined as never))
    const empty = indexBank({ ...none.bank, notes: undefined })
    expect(allCards(empty)).toEqual([])
    expect(todaysCards(empty, emptyProgress(), TODAY)).toEqual({ due: [], fresh: [] })
    expect(makeRound(empty, emptyProgress(), { kind: 'today' }, TODAY)).toEqual([])
  })
})

describe('one round', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
  /** plays a round to its end; `knows` says whether a card is known at its n-th showing */
  const play = (list: string[], knows: (id: string, n: number) => boolean) => {
    const answers: { id: string; knew: boolean }[] = []
    const seen = new Map<string, number>()
    for (;;) {
      const v = playRound(list, answers)
      if (v.id === null) return { order: answers.map((a) => a.id).join(''), answers, view: v }
      seen.set(v.id, (seen.get(v.id) ?? 0) + 1)
      expect(v.repeat).toBe(seen.get(v.id)! > 1)
      answers.push({ id: v.id, knew: knows(v.id, seen.get(v.id)!) })
      if (answers.length > 100) throw new Error('the round never ends')
    }
  }

  it('a card not known comes again after four others', () => {
    const r = play(ids, (id, n) => id !== 'b' || n > 1)
    expect(r.order).toBe('abcdefbg')
    expect(missedIn(r.answers)).toEqual(['b'])
    expect(r.view).toEqual({ id: null, repeat: false, done: 7, total: 7 })
  })

  it('near the end it comes as late as it can, and a card is shown at most three times', () => {
    expect(play(['a', 'b'], () => false).order).toBe('ababab')
    expect(play(['a'], () => false).order).toBe('aaa')
    expect(play(ids, () => true).order).toBe('abcdefg')
  })

  it('counts a card as done only when it will not come again', () => {
    expect(playRound(ids, [])).toEqual({ id: 'a', repeat: false, done: 0, total: 7 })
    expect(playRound(ids, [{ id: 'a', knew: false }])).toMatchObject({ id: 'b', done: 0 })
    expect(playRound(ids, [{ id: 'a', knew: true }])).toMatchObject({ id: 'b', done: 1 })
    expect(playRound([], [])).toEqual({ id: null, repeat: false, done: 0, total: 0 })
  })
})

describe('cards in the saved progress', () => {
  it('are never questions answered: not in the log, not in the figures, not in "answered today"', async () => {
    const A = await openTab()
    A.answerCard('c15-1', true)
    A.answerCard('c15-2', false)
    const p = A.getProgress()
    expect(p.attempts).toEqual([])
    expect(A.summarize(p).size).toBe(0)
    expect(streak(p, TODAY)).toMatchObject({ current: 0, today: 0 })
    expect(A.cardsToday(p, TODAY)).toEqual({ done: 2, fresh: 2 })
    expect(p.q['c15-1']).toMatchObject({ srs: { box: 2, due: TODAY + 7 }, first: START })
  })

  it('ten in a day keep the streak, also after the same cards were answered again the next day', async () => {
    const A = await openTab()
    const ids = cards.map((c) => c.id)
    const nine = ids.slice(0, 9).map((id) => A.answerCard(id, false))
    expect(streak(A.getProgress(), TODAY)).toMatchObject({ current: 0, atRisk: false })
    // the same card twice is one card
    A.answerCard(ids[0], true)
    expect(streak(A.getProgress(), TODAY).current).toBe(0)
    const tenth = A.answerCard(ids[9], true)
    expect(streak(A.getProgress(), TODAY)).toMatchObject({ current: 1, best: 1, today: 0, atRisk: false })
    A.undoCard(tenth)
    expect(streak(A.getProgress(), TODAY).current).toBe(0)
    A.answerCard(ids[9], true)
    // the next day all ten again: yesterday stays a day of study
    vi.setSystemTime(START + DAY)
    expect(streak(A.getProgress(), TODAY + 1)).toMatchObject({ current: 1, atRisk: true })
    for (const { id } of nine) A.answerCard(id, true)
    expect(streak(A.getProgress(), TODAY + 1)).toMatchObject({ current: 1, atRisk: true })
    A.answerCard(ids[9], true)
    A.answerCard(ids[10], true)
    expect(streak(A.getProgress(), TODAY + 1)).toMatchObject({ current: 2, best: 2, today: 0, atRisk: false })
    // a question on the third day goes on with it; a backup and a reload keep it all
    const file = { ...JSON.parse(JSON.stringify(A.getProgress())), attempts: [{ qid: 'x', t: START + 2 * DAY, choice: 'a', correct: true, confidence: 'sure', mode: 'practice' }] }
    expect(streak(cleanProgress(file)!, TODAY + 2)).toMatchObject({ current: 3, today: 1 })
    expect(streak(mergeProgress(emptyProgress(), cleanProgress(file)!), TODAY + 3)).toMatchObject({ current: 3, atRisk: true })
  })

  it('ten in a day on two devices together keep the streak once they are merged', () => {
    const some = (from: number, to: number) => withCards(Object.fromEntries(cards.slice(from, to).map((c) => [c.id, answered(2, TODAY + 7)])))
    expect(streak(some(0, 6), TODAY).current).toBe(0)
    expect(streak(mergeProgress(some(0, 6), some(6, 12)), TODAY).current).toBe(1)
  })

  it('come back when their day has come', async () => {
    const A = await openTab()
    A.answerCard('c15-2', false)
    A.answerCard('c15-1', true)
    vi.setSystemTime(START + DAY)
    expect(dueCards(cards, A.getProgress(), TODAY + 1).map((c) => c.id)).toEqual(['c15-2'])
    A.answerCard('c15-2', true)
    expect(A.getProgress().q['c15-2']).toMatchObject({ srs: { box: 1, due: TODAY + 4 }, first: START })
    // it was new yesterday, so today it takes no place of a new one
    expect(A.cardsToday(A.getProgress(), TODAY + 1)).toEqual({ done: 1, fresh: 0 })
    vi.setSystemTime(START + 7 * DAY)
    expect(dueCards(cards, A.getProgress(), TODAY + 7).map((c) => c.id).sort()).toEqual(['c15-1', 'c15-2'])
  })

  it('undo puts a card back as it was, also one that was new', async () => {
    const A = await openTab()
    const first = A.answerCard('c15-1', false)
    A.undoCard(first)
    expect(cardState(A.getProgress().q['c15-1'])).toBe('new')
    expect(A.cardsToday(A.getProgress(), TODAY)).toEqual({ done: 0, fresh: 0 })
    A.answerCard('c15-1', true)
    vi.setSystemTime(START + 7 * DAY)
    const before = A.getProgress().q['c15-1'].srs
    A.undoCard(A.answerCard('c15-1', false))
    expect(A.getProgress().q['c15-1']).toMatchObject({ srs: before, first: START })
  })

  it('respect the date of the exam the student has set', async () => {
    const A = await openTab()
    A.actions.setSettings({ examDate: '2027-01-02' })
    A.answerCard('c15-1', true)
    expect(A.getProgress().q['c15-1'].srs!.due).toBeLessThan(TODAY + 7)
  })

  it('two copies merged: the newer answer of each card counts, its first day is the earlier one, and nothing is lost', () => {
    const here = withCards({ 'c15-1': answered(2, TODAY + 7, START - 3 * DAY), 'c15-2': answered(0, TODAY + 1, START, START - 5 * DAY), ch15: { first: START - DAY, u: START - DAY } })
    const there = withCards({ 'c15-1': answered(0, TODAY + 1, START, START - 3 * DAY + 5), 'c13-1': answered(2, TODAY + 7), ch15: { first: START - 2 * DAY, mastered: true, u: START, at: { srs: START } } })
    for (const m of [mergeProgress(here, there), mergeProgress(there, here)]) {
      expect(m.q['c15-1']).toMatchObject({ srs: { box: 0, due: TODAY + 1 }, first: START - 3 * DAY })
      expect(m.q['c15-2']).toMatchObject({ srs: { box: 0, due: TODAY + 1 }, first: START - 5 * DAY })
      expect(m.q['c13-1'].srs).toEqual({ box: 2, due: TODAY + 7 })
      expect(m.q.ch15).toMatchObject({ mastered: true, first: START - 2 * DAY })
      expect(m.attempts).toEqual([])
    }
  })

  it('come through export and import whole, and a damaged first day is left out', async () => {
    const A = await openTab()
    A.answerCard('c15-1', true)
    A.markOpened(A.getProgress(), '15')
    A.setLearnt('15', true)
    A.setLastDayDone('13', true)
    const file = JSON.parse(JSON.stringify({ app: 'polity-practice', ...A.getProgress() }))
    await A.actions.resetAll()
    expect(A.getProgress().q).toEqual({})
    await A.actions.importProgress(A.parseProgress(file)!, 'merge')
    const q = A.getProgress().q
    expect(q['c15-1']).toMatchObject({ srs: { box: 2, due: TODAY + 7 }, first: START })
    expect(A.isLearnt(A.getProgress(), '15')).toBe(true)
    expect(A.openedAt(A.getProgress(), '15')).toBe(START)
    expect(A.lastDayDone(A.getProgress(), '13')).toBe(true)
    expect(cleanProgress({ ...emptyProgress(), q: { 'c15-1': { srs: { box: 1, due: TODAY }, first: 'x' } } })!.q['c15-1'].first).toBeUndefined()
  })

  it('two open tabs: cards answered in each are kept in both', async () => {
    const A = await openTab()
    const B = await openTab()
    A.answerCard('c15-1', true)
    B.hear()
    B.answerCard('c13-1', false)
    A.hear()
    for (const t of [A, B]) {
      expect(t.getProgress().q['c15-1'].srs!.box).toBe(2)
      expect(t.getProgress().q['c13-1'].srs!.box).toBe(0)
    }
    // and after a reload
    const C = await openTab()
    expect(Object.keys(C.getProgress().q).sort()).toEqual(['c13-1', 'c15-1'])
  })

  it('a new reading of a chapter does not count as work, a card and a tick do', async () => {
    const { workPrint } = await import('./progressData')
    const p = emptyProgress()
    expect(workPrint(withCards({ ch15: { first: START, u: START } }))).toBe(workPrint(p))
    expect(workPrint(withCards({ ch15: { first: START, mastered: true, u: START } }))).not.toBe(workPrint(p))
    expect(workPrint(withCards({ 'c15-1': answered(2, TODAY + 7) }))).not.toBe(workPrint(p))
  })
})
