import { describe, expect, it } from 'vitest'
import type { Attempt, MockSession, Progress } from '../types'
import { cleanProgress, countNew, emptyProgress, hasMore, mergeProgress, workPrint } from './progressData'
import { replaySrs } from './srs'

const att = (qid: string, t: number, extra: Partial<Attempt> = {}): Attempt => ({
  qid,
  t,
  choice: 'a',
  correct: true,
  confidence: 'sure',
  mode: 'practice',
  ...extra,
})
const mock = (id: string, extra: Partial<MockSession> = {}): MockSession => ({
  id,
  paperKey: '2024-gs',
  startedAt: 1000,
  durationMs: 7_200_000,
  answers: {},
  confidence: {},
  review: {},
  cursor: 0,
  ...extra,
})
const prog = (p: Partial<Progress>): Progress => ({ ...emptyProgress(), ...p })

describe('cleanProgress', () => {
  it('rejects things that are not progress files', () => {
    expect(cleanProgress(null)).toBeNull()
    expect(cleanProgress({})).toBeNull()
    expect(cleanProgress({ version: 2, attempts: [], q: {} })).toBeNull()
    expect(cleanProgress([1, 2])).toBeNull()
  })

  it('drops damaged records one by one instead of crashing later', () => {
    const report = { dropped: 0 }
    const p = cleanProgress(
      {
        version: 1,
        attempts: [att('x', 2), null, { qid: 'y' }, att('z', 1)],
        q: { ok: { bookmarked: true, u: 5 }, bad: null, alsoBad: 'yes' },
        mocks: [mock('m1'), { id: 'm2' }, null],
        settings: { dailyGoal: 'lots', examDate: 'soon', recall: true },
      },
      report,
    )!
    expect(p.attempts.map((a) => a.qid)).toEqual(['z', 'x'])
    expect(Object.keys(p.q)).toEqual(['ok'])
    expect(p.mocks.map((m) => m.id)).toEqual(['m1'])
    expect(p.settings).toEqual({ recall: true })
    expect(report.dropped).toBe(6)
  })

  it('repairs a mock with no answers instead of letting it crash the mocks page', () => {
    const p = cleanProgress({ version: 1, attempts: [], q: {}, mocks: [{ id: 'm', paperKey: '2024-gs', startedAt: 5 }] })!
    expect(p.mocks[0].answers).toEqual({})
    expect(p.mocks[0].review).toEqual({})
  })

  it('keeps only valid letters and confidences', () => {
    const p = cleanProgress({
      version: 1,
      attempts: [att('q', 1, { choice: 'e' as never, confidence: 'certain' as never, mode: 'cheat' as never })],
      q: {},
      mocks: [mock('m', { answers: { a: 'b', b: 'z' } as never })],
    })!
    expect(p.attempts[0]).toMatchObject({ choice: null, confidence: null, mode: 'practice' })
    expect(p.mocks[0].answers).toEqual({ a: 'b' })
  })
})

describe('mergeProgress', () => {
  it('keeps answers from both tabs (the two-tab data loss)', () => {
    const tabA = prog({ attempts: [att('q1', 10), att('q2', 11), att('q3', 12)], savedAt: 12 })
    const tabB = prog({ attempts: [], settings: { dailyGoal: 30 }, settingsAt: 13, savedAt: 13 })
    const m = mergeProgress(tabB, tabA)
    expect(m.attempts.map((a) => a.qid)).toEqual(['q1', 'q2', 'q3'])
    expect(m.settings?.dailyGoal).toBe(30)
  })

  it('does not double-count an answer present in both copies', () => {
    const a = prog({ attempts: [att('q1', 10), att('q2', 20)] })
    const b = prog({ attempts: [att('q1', 10), att('q3', 30)] })
    expect(mergeProgress(a, b).attempts).toHaveLength(3)
  })

  it('keeps the newer version of each question record, including a removal', () => {
    const a = prog({ q: { x: { bookmarked: true, u: 100 }, y: { note: 'old', u: 50 } } })
    const b = prog({ q: { x: { u: 200, at: { bookmarked: 200 } }, y: { note: 'new', u: 60 } } })
    const m = mergeProgress(a, b)
    expect(m.q.x.bookmarked).toBeUndefined()
    expect(m.q.y.note).toBe('new')
  })

  it('a note and a bookmark made on one device survive a later answer on another (22 December 2026)', () => {
    // records as saved before the parts had stamps of their own, and as saved since
    const old = prog({ q: { x: { note: 'mine', bookmarked: true, u: 100 } }, attempts: [att('x', 100)] })
    const now = prog({ q: { x: { note: 'mine', bookmarked: true, u: 100, at: { note: 90, bookmarked: 95, srs: 100 } } }, attempts: [att('x', 100)] })
    for (const phone of [old, now]) {
      for (const laptop of [prog({ q: { x: { u: 200 } }, attempts: [att('x', 200)] }), prog({ q: { x: { u: 200, at: { srs: 200 } } }, attempts: [att('x', 200)] })]) {
        for (const m of [mergeProgress(laptop, phone), mergeProgress(phone, laptop), mergeProgress(laptop, phone, { ignoreEpoch: true })]) {
          expect(m.q.x).toMatchObject({ note: 'mine', bookmarked: true, u: 200 })
          expect(m.attempts).toHaveLength(2)
        }
      }
    }
  })

  it('works revision out again when each device answered without the other: a wrong answer stays in the queue', () => {
    const t0 = Date.UTC(2026, 11, 20, 10)
    const wrong = att('x', t0, { correct: false, confidence: 'sure' })
    const right = att('x', t0 + 3_600_000, { correct: true, confidence: 'sure' })
    const phone = prog({ q: { x: { srs: { box: 0, due: 20_808, hot: true }, u: wrong.t, at: { srs: wrong.t } } }, attempts: [wrong] })
    const laptop = prog({ q: { x: { u: right.t, at: { srs: right.t } } }, attempts: [right] })
    const m = mergeProgress(laptop, phone, { ignoreEpoch: true })
    expect(m.q.x.srs).toEqual(replaySrs([wrong, right]).srs)
    expect(m.q.x.srs).toMatchObject({ box: 0, hot: true })
    expect(mergeProgress(phone, laptop, { ignoreEpoch: true }).q.x.srs).toEqual(m.q.x.srs)
    // a device that knew of both answers is right as it is
    const both = prog({ q: { x: { srs: { box: 3, due: 20_900 }, u: right.t, at: { srs: right.t } } }, attempts: [wrong, right] })
    expect(mergeProgress(both, phone).q.x.srs).toEqual({ box: 3, due: 20_900 })
    expect(mergeProgress(phone, both).q.x.srs).toEqual({ box: 3, due: 20_900 })
  })

  it('merging a backup keeps two different notes, once each; between tabs the newer one stands', () => {
    const here = prog({ q: { x: { note: 'CRR is kept as cash', u: 200, at: { note: 200 } }, y: { u: 300, at: { note: 300 } } } })
    const file = prog({ q: { x: { note: 'SLR: gold too', u: 100, at: { note: 100 } }, y: { note: 'removed here since', u: 100, at: { note: 100 } } } })
    const m = mergeProgress(here, file, { ignoreEpoch: true })
    expect(m.q.x.note).toBe('CRR is kept as cash\n\nSLR: gold too')
    expect(mergeProgress(m, file, { ignoreEpoch: true }).q.x.note).toBe(m.q.x.note)
    expect(mergeProgress(m, here, { ignoreEpoch: true }).q.x.note).toBe(m.q.x.note)
    expect(m.q.y.note).toBeUndefined()
    expect(mergeProgress(here, file).q.x.note).toBe('CRR is kept as cash')
    // another open tab takes the joined note
    expect(hasMore(m, here)).toBe(true)
  })

  it('whatever two devices did and in whatever order, a merge loses nothing and both end up the same', () => {
    let s = 7
    const rnd = (n: number) => (s = (s * 48_271) % 2_147_483_647) % n
    for (let round = 0; round < 300; round++) {
      const make = (parity: number) => {
        const p = prog({ q: {}, attempts: [] })
        for (let k = 0; k < 8; k++) {
          const id = 'q' + rnd(3)
          const t = 20_000 * 86_400_000 + rnd(40) * 86_400_000 + k * 2 + parity
          const was = p.q[id] ?? {}
          const what = rnd(5)
          const at = { ...was.at }
          if (what === 0) p.q[id] = { ...was, note: 'n' + t, at: { ...at, note: t }, u: Math.max(was.u ?? 0, t) }
          else if (what === 1) p.q[id] = { ...was, bookmarked: true, at: { ...at, bookmarked: t }, u: Math.max(was.u ?? 0, t) }
          else if (what === 2) {
            p.q[id] = { ...was, at: { ...at, bookmarked: t }, u: Math.max(was.u ?? 0, t) }
            delete p.q[id].bookmarked
          } else {
            p.attempts.push(att(id, t, { correct: what === 3, confidence: 'sure' }))
            p.attempts.sort((x, y) => x.t - y.t)
            const { srs } = replaySrs(p.attempts.filter((x) => x.qid === id))
            p.q[id] = { ...was, srs, at: { ...at, srs: t }, u: Math.max(was.u ?? 0, t) }
            if (!srs) delete p.q[id].srs
          }
        }
        return p
      }
      const a = make(0)
      const b = make(1)
      const ab = mergeProgress(a, b)
      const ba = mergeProgress(b, a)
      expect(ab.q).toEqual(ba.q)
      expect(ab.attempts).toEqual(ba.attempts)
      for (const one of [a, b]) {
        expect(hasMore(one, ab)).toBe(false)
        expect(mergeProgress(ab, one).q).toEqual(ab.q)
        for (const [id, rec] of Object.entries(one.q)) {
          if (rec.note) expect(ab.q[id].note).toBeDefined()
          // the revision state of a question follows from all its answers
          const all = ab.attempts.filter((x) => x.qid === id)
          if (all.length) expect(ab.q[id].srs).toEqual(replaySrs(all).srs)
        }
      }
    }
  })

  it('does not bring back a deleted mock or its answers', () => {
    const a = prog({ mocks: [mock('m1'), mock('m2')], attempts: [att('q', 1, { mockId: 'm1', mode: 'mock' })] })
    const b = prog({ mocks: [mock('m2')], deletedMocks: ['m1'] })
    const m = mergeProgress(a, b)
    expect(m.mocks.map((x) => x.id)).toEqual(['m2'])
    expect(m.attempts).toHaveLength(0)
  })

  it('prefers the submitted copy of a mock, then the one with more work', () => {
    const running = mock('m', { answers: { a: 'a', b: 'b' } })
    const submitted = mock('m', { answers: { a: 'a' }, submittedAt: 99 })
    expect(mergeProgress(prog({ mocks: [running] }), prog({ mocks: [submitted] })).mocks[0].submittedAt).toBe(99)
    const more = mock('m', { answers: { a: 'a', b: 'b', c: 'c' } })
    expect(Object.keys(mergeProgress(prog({ mocks: [running] }), prog({ mocks: [more] })).mocks[0].answers)).toHaveLength(3)
  })

  it('lets a reset or a replacing import win over an older tab', () => {
    const old = prog({ attempts: [att('q1', 10)], epoch: undefined })
    const reset = prog({ attempts: [], epoch: 500 })
    expect(mergeProgress(old, reset).attempts).toHaveLength(0)
    expect(mergeProgress(reset, old).attempts).toHaveLength(0)
  })

  it('merges across epochs when asked to (import and merge)', () => {
    const here = prog({ attempts: [att('q1', 10)], epoch: 1 })
    const file = prog({ attempts: [att('q2', 20)], epoch: 2 })
    expect(mergeProgress(here, file, { ignoreEpoch: true }).attempts).toHaveLength(2)
  })

  it('takes the newer settings', () => {
    const a = prog({ settings: { dailyGoal: 10 }, settingsAt: 5 })
    const b = prog({ settings: { dailyGoal: 50 }, settingsAt: 9 })
    expect(mergeProgress(a, b).settings?.dailyGoal).toBe(50)
    expect(mergeProgress(b, a).settings?.dailyGoal).toBe(50)
  })

  it('counts what an import would add', () => {
    const here = prog({ attempts: [att('q1', 10)], mocks: [mock('m1')] })
    const file = prog({ attempts: [att('q1', 10), att('q2', 20)], mocks: [mock('m1'), mock('m2')] })
    expect(countNew(here, file)).toEqual({ attempts: 1, mocks: 1 })
  })
})

// ---------------------------------------------------------------------------------------------------
// Third review, December 2026 (stream "data")

describe('revision dates that cannot be right', () => {
  const TODAY = 20_800 // a day in December 2026
  const DAY = 86_400_000
  // a history of answers on the three days before TODAY, plus `ahead` answers dated a year later
  const history = (ahead = 0) => [
    ...[3, 2, 1].map((d) => att('h' + d, (TODAY - d) * DAY)),
    ...Array.from({ length: ahead }, (_, i) => att('f' + i, (TODAY + 365) * DAY + i)),
  ]
  const withDue = (box: number, due: number, today?: number, attempts: Attempt[] = history()) =>
    cleanProgress({ version: 1, attempts, mocks: [], q: { x: { srs: { box, due } } } }, undefined, today)!.q.x.srs!

  it('an absurd date from a damaged file becomes a real day, due now (it showed as "Invalid Date" on Revise)', () => {
    for (const due of [1e12, -1e12, 1, 1e300]) {
      const s = withDue(3, due, TODAY)
      expect(s.due).toBe(TODAY)
      expect(Number.isNaN(new Date(s.due * 86_400_000).getTime())).toBe(false)
    }
    // and without being told the day, it is still a real day in the past (so: due)
    expect(withDue(3, 1e12).due).toBeLessThan(TODAY)
    expect(Number.isNaN(new Date(withDue(3, 1e12).due * 86_400_000).getTime())).toBe(false)
  })

  it('a date further off than one step of the ladder (a device clock that was ahead) is pulled back to one step from today', () => {
    expect(withDue(0, TODAY + 366, TODAY).due).toBe(TODAY + 1)
    expect(withDue(1, TODAY + 366, TODAY).due).toBe(TODAY + 7)
    expect(withDue(2, TODAY + 61, TODAY).due).toBe(TODAY + 42)
  })

  it('a question saved on one of the old steps (1, 3, 7, 21, 60 days) keeps its date and goes on from the last step; a card keeps its own', () => {
    const saved = (id: string, box: number, due: number) =>
      cleanProgress({ version: 1, attempts: history(), mocks: [], q: { [id]: { srs: { box, due, hot: true } } } }, undefined, TODAY)!.q[id].srs!
    for (const [box, now] of [
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 2],
      [4, 2],
    ])
      expect(saved('x', box, TODAY + 1)).toEqual({ box: now, due: TODAY + 1, hot: true })
    expect(saved('x', 3, TODAY - 5).due).toBe(TODAY - 5)
    expect(saved('c13-4', 4, TODAY + 60)).toEqual({ box: 4, due: TODAY + 60, hot: true })
    // reading it again changes nothing more
    const once = saved('x', 4, TODAY + 60)
    expect(saved('x', once.box, once.due)).toEqual(once)
  })

  it('still pulls it back when a few answers are themselves dated next year (made on that day)', () => {
    expect(withDue(0, TODAY + 366, TODAY, history(2)).due).toBe(TODAY + 1)
  })

  it('does not pull dates back when most answers are dated after "today": the clock has been set back, not forward', () => {
    // a laptop whose clock battery died opens in 2020: the whole queue must not come due at once
    const in2020 = 18_300
    for (const [box, due] of [
      [0, TODAY + 1],
      [1, TODAY + 7],
      [2, TODAY + 42],
    ]) {
      expect(withDue(box, due, in2020).due).toBe(due)
    }
    // nor when there is no history to judge the clock by
    expect(withDue(0, TODAY + 366, TODAY, []).due).toBe(TODAY + 366)
    // an absurd date is made a real day all the same
    expect(withDue(3, 1e12, in2020).due).toBe(in2020)
  })

  it('leaves every date the app can have set itself alone', () => {
    for (const [box, due] of [
      [0, TODAY + 1],
      [1, TODAY + 7],
      [2, TODAY + 42],
      [1, TODAY],
      [2, TODAY - 400],
    ]) {
      expect(withDue(box, due, TODAY).due).toBe(due)
      expect(withDue(box, due).due).toBe(due)
    }
    // whole days only
    expect(withDue(1, TODAY + 2.7, TODAY).due).toBe(TODAY + 2)
  })
})

describe('workPrint: has anything been done since?', () => {
  const full = (): Progress =>
    prog({
      attempts: [att('q1', 10, { why: 'misread', wu: 12, marks: { '1': 't', '2': 'f' } }), att('q2', 20, { mode: 'mock', mockId: 'm1' }), att('q3', 30, { skipped: true, choice: null, correct: null })],
      q: { q1: { note: 'n', bookmarked: true, flag: { text: 'f', t: 9 }, srs: { box: 1, due: 20_800, hot: true }, u: 12 }, q2: { u: 5 } },
      mocks: [mock('m1', { answers: { q2: 'a' }, confidence: { q2: 'sure' }, review: { q2: true }, marks: { q2: { '1': 't' } }, timeOn: { q2: 900 }, u: 20, submittedAt: 25 })],
      deletedMocks: ['gone'],
      settings: { dailyGoal: 20 },
      settingsAt: 3,
      savedAt: 40,
      epoch: 2,
    })
  const print = (p: Progress) => workPrint(p)

  it('is the same for the same work whatever the order of records and keys, and after a save and reload', () => {
    const p = full()
    const shuffled = prog({
      ...p,
      attempts: [...p.attempts].reverse(),
      q: { q2: p.q.q2, q1: { u: 12, srs: { hot: true, due: 20_800, box: 1 }, flag: { t: 9, text: 'f' }, bookmarked: true, note: 'n' } },
    })
    expect(print(shuffled)).toBe(print(p))
    expect(print(cleanProgress(JSON.parse(JSON.stringify(p)))!)).toBe(print(p))
    // what cleaning drops on reload does not count as a difference
    const loose = full()
    loose.mocks[0].review = { q2: true, q9: false }
    loose.mocks[0].marks = { q2: { '1': 't' }, q9: {} }
    expect(print(loose)).toBe(print(p))
  })

  it('leaves out settings and save stamps', () => {
    expect(print({ ...full(), settings: { dailyGoal: 50, lastBackup: 99 }, settingsAt: 77, savedAt: 1234, epoch: 9 })).toBe(print(full()))
  })

  const changes: [string, (p: Progress) => void][] = [
    ['a new answer', (p) => void p.attempts.push(att('q9', 5))],
    ['a new skip', (p) => void p.attempts.push(att('q9', 5, { skipped: true, choice: null, correct: null }))],
    ['a reason set on an old answer', (p) => void (p.attempts[1] = { ...p.attempts[1], why: 'slip', wu: 50 })],
    ['a reason cleared', (p) => void (p.attempts[0] = att('q1', 10, { wu: 13, marks: { '1': 't', '2': 'f' } }))],
    ['a note changed', (p) => void (p.q.q1 = { ...p.q.q1, note: 'changed' })],
    ['a note changed with the clock set back', (p) => void (p.q.q1 = { ...p.q.q1, note: 'changed', u: 1 })],
    ['a bookmark taken off', (p) => void (p.q.q1 = { ...p.q.q1, bookmarked: undefined })],
    ['a new bookmark', (p) => void (p.q.q7 = { bookmarked: true, u: 1 })],
    ['an error report', (p) => void (p.q.q2 = { ...p.q.q2, flag: { text: 'wrong', t: 1 } })],
    ['a revision step', (p) => void (p.q.q1 = { ...p.q.q1, srs: { box: 2, due: 20_800, hot: true } })],
    ['a mock started', (p) => void p.mocks.push(mock('m2'))],
    ['a mock answer', (p) => void (p.mocks[0] = { ...p.mocks[0], answers: { q2: 'b' } })],
    ['a mock question marked for review', (p) => void (p.mocks[0] = { ...p.mocks[0], review: { q2: true, q3: true } })],
    ['time spent in a mock', (p) => void (p.mocks[0] = { ...p.mocks[0], timeOn: { q2: 901 } })],
    ['a mock deleted', (p) => void (p.deletedMocks = ['gone', 'm1'])],
  ]
  it.each(changes)('changes with %s', (_name, change) => {
    const p = full()
    change(p)
    expect(print(p)).not.toBe(print(full()))
  })
})

describe('hasMore: must a tab save again after taking in another tab\'s save?', () => {
  const base = (): Progress =>
    prog({
      attempts: [att('q1', 10), att('q2', 20, { mode: 'mock', mockId: 'm1' })],
      q: { q1: { bookmarked: true, u: 12 } },
      mocks: [mock('m1', { answers: { q2: 'a' }, u: 20 })],
      settingsAt: 3,
    })

  it('no, when it holds nothing the other lacks (also when the other holds more)', () => {
    expect(hasMore(base(), base())).toBe(false)
    const more = base()
    more.attempts.push(att('q3', 30))
    more.q.q5 = { note: 'x', u: 1 }
    expect(hasMore(base(), more)).toBe(false)
  })

  const extra: [string, (p: Progress) => void][] = [
    ['an answer', (p) => void p.attempts.push(att('q3', 30))],
    ['a later reason on an answer', (p) => void (p.attempts[0] = att('q1', 10, { why: 'slip', wu: 40 }))],
    ['a question record', (p) => void (p.q.q5 = { note: 'x', u: 1 })],
    ['a newer question record', (p) => void (p.q.q1 = { u: 13 })],
    ['a mock', (p) => void p.mocks.push(mock('m2'))],
    ['a newer copy of a mock', (p) => void (p.mocks[0] = mock('m1', { answers: {}, u: 21 }))],
    ['a mock submitted', (p) => void (p.mocks[0] = mock('m1', { answers: { q2: 'a' }, u: 20, submittedAt: 30 }))],
    ['more time on a mock question', (p) => void (p.mocks[0] = mock('m1', { answers: { q2: 'a' }, u: 20, timeOn: { q2: 5 } }))],
    ['a deleted mock', (p) => void (p.deletedMocks = ['m9'])],
    ['newer settings', (p) => void (p.settingsAt = 4)],
    ['a later reset or import', (p) => void (p.epoch = 7)],
  ]
  it.each(extra)('yes, when it holds %s the other lacks', (_name, add) => {
    const mine = base()
    add(mine)
    expect(hasMore(mine, base())).toBe(true)
  })

  it('two versions of a record with the same stamp count as the same, so tabs cannot answer each other for ever', () => {
    const a = base()
    const b = base()
    a.q.q1 = { note: 'one', u: 12 }
    b.q.q1 = { note: 'two', u: 12 }
    a.mocks[0] = mock('m1', { answers: { q2: 'b' }, u: 20 })
    for (const [x, y] of [
      [a, b],
      [b, a],
    ]) {
      const merged = mergeProgress(x, y)
      expect(hasMore(merged, x)).toBe(false)
      expect(hasMore(merged, y)).toBe(false)
    }
  })

  it('after a merge, the result never lacks anything either side had', () => {
    const a = base()
    const b = base()
    a.attempts.push(att('q3', 30))
    a.deletedMocks = ['m1']
    b.q.q9 = { bookmarked: true, u: 50 }
    b.mocks[0] = mock('m1', { answers: { q2: 'a' }, u: 25, submittedAt: 30 })
    const merged = mergeProgress(a, b)
    expect(hasMore(a, merged)).toBe(false)
    expect(hasMore(b, merged)).toBe(false)
    expect(hasMore(merged, a)).toBe(true)
    expect(hasMore(merged, b)).toBe(true)
  })

  it('an older epoch never has more than a newer one', () => {
    const old = base()
    old.attempts.push(att('q3', 30))
    expect(hasMore(old, prog({ epoch: 5 }))).toBe(false)
  })
})

describe('one mock filed in two places', () => {
  it('the answer log follows the copy of the mock that wins', () => {
    // an older copy, filed on its own by a second device, and the full copy from the device the mock was sat on
    const stale = prog({
      attempts: [att('q1', 100, { mode: 'mock', mockId: 'm1', choice: 'a', correct: false })],
      mocks: [mock('m1', { answers: { q1: 'a' }, u: 40, submittedAt: 100 })],
    })
    const full = prog({
      attempts: [att('q1', 100, { mode: 'mock', mockId: 'm1', choice: 'c', correct: true }), att('q2', 100, { mode: 'mock', mockId: 'm1' })],
      mocks: [mock('m1', { answers: { q1: 'c', q2: 'a' }, u: 90, submittedAt: 100 })],
    })
    for (const merged of [mergeProgress(stale, full), mergeProgress(full, stale)]) {
      expect(merged.mocks[0].answers).toEqual({ q1: 'c', q2: 'a' })
      expect(merged.attempts.map((x) => [x.qid, x.choice, x.correct])).toEqual([
        ['q1', 'c', true],
        ['q2', 'a', true],
      ])
    }
  })
})

describe('an answer that was only shown', () => {
  it('shows in the print of a copy, and leaves the print of a copy without any as it always was', () => {
    const p = prog({ attempts: [att('x', 5)], q: { x: { note: 'n', u: 7 } } })
    // the value the version of 21 December 2026 gave: an undo copy saved by it must still fit
    expect(workPrint(p)).toBe('2.1yax548.1vp2inu')
    const seen = att('y', 6, { choice: null, correct: null, confidence: null, seen: true })
    const { seen: _, ...unmarked } = seen
    expect(workPrint({ ...p, attempts: [...p.attempts, seen] })).not.toBe(workPrint({ ...p, attempts: [...p.attempts, unmarked] }))
    expect(cleanProgress({ ...p, attempts: [...p.attempts, seen] })!.attempts[1].seen).toBe(true)
  })
})
