import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildBank } from '../../scripts/build-bank.mjs'
import type { Choice, MockSession, Progress, Question } from '../types'

// The store itself, run as several "tabs" (fresh module instances) over shared stand-ins for
// localStorage and IndexedDB. Each test here is a bug found in a review (November and December 2026).
//
// What the stand-ins model:
// - IndexedDB: one map shared by every tab. `shared.idbBroken` makes it behave like a browser with no
//   IndexedDB at all, where idb-keyval throws on the spot instead of returning a failed promise.
// - localStorage: by default one map that every tab reads and writes directly. With `separateProcesses()`
//   each tab gets its own view, as tabs in different browser processes have: a tab sees its own writes at
//   once and other tabs' writes only when `deliver()` hands them over. That is how two tabs each save "at
//   the same moment" without seeing the other's save.
// - the `storage` event: every write is queued, and `deliver()` hands each one to the other tabs (the event
//   carries the text that was written, as in a browser), until no tab has anything more to write.
// - time: Date and timers are both fake; `later(ms)` moves both, so delayed saves and mock clocks run.

interface Tab {
  view: Map<string, string>
  on: Record<string, ((e: unknown) => void)[]>
  doc: { visibilityState: 'visible' | 'hidden'; addEventListener(type: string, fn: (e: unknown) => void): void }
  win: { addEventListener(type: string, fn: (e: unknown) => void): void }
}
const shared = vi.hoisted(() => ({
  idb: new Map<string, unknown>(),
  idbBroken: false,
  ls: new Map<string, string>(),
  /** localStorage.setItem throws, as when storage is full */
  lsFull: false,
  split: false,
  active: null as null | { view: Map<string, string> },
  queue: [] as { key: string; value: string; from: unknown }[],
}))
vi.mock('idb-keyval', () => {
  const guard = () => {
    if (shared.idbBroken) throw new TypeError("Cannot read properties of undefined (reading 'open')")
  }
  return {
    get: (k: string) => (guard(), Promise.resolve(structuredClone(shared.idb.get(k)))),
    set: (k: string, v: unknown) => (guard(), Promise.resolve(void shared.idb.set(k, structuredClone(v)))),
    del: (k: string) => (guard(), Promise.resolve(void shared.idb.delete(k))),
  }
})
const viewNow = () => (shared.split && shared.active ? shared.active.view : shared.ls)
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => viewNow().get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (shared.lsFull) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
      viewNow().set(k, String(v))
      shared.queue.push({ key: k, value: String(v), from: shared.split ? shared.active : null })
    },
    removeItem: (k: string) => void viewNow().delete(k),
  },
})

type Store = typeof import('./store')
type OpenTab = Store & Tab & { health: typeof import('./storageHealth') }
const tabs: OpenTab[] = []

const { bank } = buildBank()
const byId = new Map(bank.questions.map((q) => [q.id, q]))
/** what the app gives the store at start-up: the questions of a mock or timed test */
const questionsOf = (m: MockSession) => (m.ids ? m.ids.map((id) => byId.get(id)!).filter(Boolean) : bank.questions)

/**
 * Open the app in a new tab: fresh modules, the progress loaded, the mock clocks started (the Tests screen will do this).
 * `clocks: false` leaves the clocks off, so that only a mock's own page files it (the app before December 2026).
 */
async function openTab({ clocks = true } = {}): Promise<OpenTab> {
  vi.resetModules()
  const on: Tab['on'] = {}
  const addEventListener = (type: string, fn: (e: unknown) => void) => void (on[type] ??= []).push(fn)
  const tab: Tab = { view: new Map(shared.ls), on, doc: { visibilityState: 'visible', addEventListener }, win: { addEventListener } }
  vi.stubGlobal('window', tab.win)
  vi.stubGlobal('document', tab.doc)
  shared.active = tab
  const m = (await import('./store')) as Store
  const health = await import('./storageHealth')
  await m.loadProgress()
  if (clocks) m.startMockClocks(questionsOf)
  const open = Object.assign({ ...m }, tab, { health })
  tabs.push(open)
  return open
}

/** Run something as a given tab (needed with separate processes, so its reads and writes use its own view). */
function inTab<T>(tab: OpenTab, fn: () => T): T {
  const before = shared.active
  shared.active = tab
  vi.stubGlobal('document', tab.doc)
  try {
    return fn()
  } finally {
    shared.active = before
  }
}

/** From here on each tab has its own view of localStorage, as tabs in separate browser processes do. */
function separateProcesses() {
  shared.split = true
  for (const t of tabs) {
    t.view.clear()
    for (const [k, v] of shared.ls) t.view.set(k, v)
  }
}

/**
 * Hand every queued write to the other tabs, in the order the browser committed them, and keep going while
 * tabs answer with writes of their own. Returns how many writes were handed over; fails if tabs never settle.
 */
function deliver(): number {
  let n = 0
  while (shared.queue.length) {
    if (++n > 200) throw new Error('the tabs keep answering each other and never settle')
    const w = shared.queue.shift()!
    if (shared.split) shared.ls.set(w.key, w.value)
    for (const t of tabs) {
      if (shared.split && t.view === (w.from as Tab | null)?.view) continue
      // a tab with a later save of its own still on its way keeps seeing its own value (as Chrome does)
      const ownPending = shared.split && shared.queue.some((x) => x.key === w.key && (x.from as Tab | null)?.view === t.view)
      if (shared.split && !ownPending) t.view.set(w.key, w.value)
      inTab(t, () => (t.on.storage ?? []).forEach((fn) => fn({ key: w.key, newValue: w.value })))
    }
  }
  return n
}

/** The tab goes to the background or comes back into view. */
function setVisible(tab: OpenTab, visible: boolean) {
  tab.doc.visibilityState = visible ? 'visible' : 'hidden'
  inTab(tab, () => (tab.on.visibilitychange ?? []).forEach((fn) => fn({})))
}

const saved = (): Progress => JSON.parse(shared.ls.get('polity-progress-v1')!)

const gs = bank.questions.filter((q) => q.answer && q.answerStatus !== 'dropped' && !q.alsoAccepted)
const wrongOf = (q: Question) => (['a', 'b', 'c', 'd'] as const).find((c) => c !== q.answer)!
const rightOf = (q: Question) => q.answer as Choice
const DAY = 86_400_000
const HOUR = 3_600_000

const START = Date.UTC(2026, 10, 21, 10)
beforeEach(() => {
  shared.idb.clear()
  shared.ls.clear()
  shared.queue.length = 0
  shared.idbBroken = false
  shared.lsFull = false
  shared.split = false
  shared.active = null
  tabs.length = 0
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(START)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
/** Time passes: the clock moves on and anything waiting on a timer (the delayed save, a mock's end) runs. */
const later = (ms: number) => vi.advanceTimersByTime(ms)
/** Let the promises of saves already started finish. */
const settle = () => vi.advanceTimersByTimeAsync(0)

describe('Undo after an import or reset', () => {
  const file = (): Progress => ({
    version: 1,
    attempts: [{ qid: gs[9].id, t: START - 5 * DAY, choice: 'a', correct: false, confidence: 'sure', mode: 'practice' }],
    q: {},
    mocks: [],
    savedAt: START - 5 * DAY,
    settings: {},
  })

  it('works straight after an import', async () => {
    const A = await openTab()
    A.actions.answer(gs[0], rightOf(gs[0]), 'sure', 'practice')
    later(1000)
    await A.actions.importProgress(file(), 'merge')
    expect(A.getProgress().attempts).toHaveLength(2)
    expect(await A.undoInfo()).toMatchObject({ kind: 'import' })
    expect(await A.actions.undoImport()).toBe(true)
    expect(A.getProgress().attempts.map((a) => a.qid)).toEqual([gs[0].id])
  })

  it('lapses once anything new is answered, so it can never wipe later work', async () => {
    const A = await openTab()
    await A.actions.importProgress(file(), 'merge')
    later(60_000)
    A.actions.answer(gs[1], rightOf(gs[1]), 'sure', 'practice')
    expect(await A.undoInfo()).toBeNull()
    expect(await A.actions.undoImport()).toBe(false)
    expect(A.getProgress().attempts).toHaveLength(2)
  })

  it('lapses when another tab answers', async () => {
    const A = await openTab()
    const B = await openTab()
    await A.actions.importProgress(file(), 'merge')
    later(60_000)
    B.actions.answer(gs[1], rightOf(gs[1]), 'sure', 'practice')
    expect(await A.actions.undoImport()).toBe(false)
    expect(saved().attempts.some((a) => a.qid === gs[1].id)).toBe(true)
  })

  it('lapses after a day', async () => {
    const A = await openTab()
    await A.actions.resetAll()
    expect(await A.undoInfo()).toMatchObject({ kind: 'reset' })
    later(DAY + 1000)
    expect(await A.undoInfo()).toBeNull()
  })

  it('ignores an undo copy saved by the older version (no date)', async () => {
    shared.idb.set('polity-progress-before-import', { version: 1, attempts: [], q: {}, mocks: [] })
    const A = await openTab()
    expect(await A.undoInfo()).toBeNull()
    expect(shared.idb.has('polity-progress-before-import')).toBe(false)
  })
})

describe('two open tabs', () => {
  it('a reason cleared in one tab stays cleared', async () => {
    const A = await openTab()
    const B = await openTab()
    const q = gs[0]
    A.actions.answer(q, wrongOf(q), 'sure', 'practice')
    A.actions.tagMistake(q.id, 'misread')
    B.actions.toggleBookmark(gs[5].id)
    later(1000)
    A.actions.tagMistake(q.id, null)
    later(1000)
    B.actions.toggleBookmark(gs[6].id)
    A.actions.toggleBookmark(gs[7].id)
    expect(saved().attempts.find((a) => a.qid === q.id)!.why).toBeUndefined()
    expect(B.getProgress().attempts.find((a) => a.qid === q.id)!.why).toBeUndefined()
  })

  it('a reason changed in one tab is the one kept', async () => {
    const A = await openTab()
    const B = await openTab()
    const q = gs[0]
    A.actions.answer(q, wrongOf(q), 'sure', 'practice')
    A.actions.tagMistake(q.id, 'misread')
    B.actions.toggleBookmark(gs[5].id)
    later(1000)
    A.actions.tagMistake(q.id, 'confused')
    later(1000)
    B.actions.toggleBookmark(gs[6].id)
    expect(saved().attempts.find((a) => a.qid === q.id)!.why).toBe('confused')
  })

  it('a mock answer cleared in one tab is not brought back by the other', async () => {
    const A = await openTab()
    const m = A.actions.startMock('2018-gs')
    A.actions.updateMock(m.id, (x) => ({ ...x, answers: { [gs[0].id]: 'a', [gs[1].id]: 'b' } }))
    const B = await openTab()
    later(1000)
    A.actions.updateMock(m.id, (x) => ({ ...x, answers: { [gs[0].id]: 'a' } }))
    later(1000)
    B.actions.updateMock(m.id, (x) => ({ ...x, timeOn: { ...(x.timeOn ?? {}), [gs[2].id]: 5000 } }))
    const mock = saved().mocks[0]
    expect(mock.answers).toEqual({ [gs[0].id]: 'a' })
    expect(mock.timeOn?.[gs[2].id]).toBe(5000)
  })
})

describe('a mock that ran out of time while closed', () => {
  it('does not overwrite answers given after it ended', async () => {
    // filed late by its own page, after other answers (as when those answers arrive from another device)
    const A = await openTab({ clocks: false })
    const q = gs[0]
    const m = A.actions.startMock('2018-gs')
    A.actions.updateMock(m.id, (x) => ({ ...x, answers: { [q.id]: wrongOf(q) } }))
    later(3 * 3600_000) // the mock's two hours are long over
    A.actions.answer(q, rightOf(q), 'sure', 'practice')
    const srsAfterPractice = A.getProgress().q[q.id]?.srs
    later(1000)
    A.actions.submitMock(m.id, bank.questions)
    const p = A.getProgress()
    const ts = p.attempts.map((a) => a.t)
    expect(ts).toEqual([...ts].sort((x, y) => x - y))
    expect(A.statusOf(p, q.id)).toBe('correct')
    expect(A.getProgress().q[q.id]?.srs).toEqual(srsAfterPractice)
    // and the same after a reload
    const B = await openTab()
    expect(B.statusOf(B.getProgress(), q.id)).toBe('correct')
  })
})

describe('skips', () => {
  it('are kept as decisions without changing accuracy or revision', async () => {
    const A = await openTab()
    A.actions.skip(gs[0], 'practice')
    const p = A.getProgress()
    expect(p.attempts).toHaveLength(1)
    expect(A.summarize(p).has(gs[0].id)).toBe(false)
    expect(p.q[gs[0].id]).toBeUndefined()
  })
})

// ---------------------------------------------------------------------------------------------------
// Third review, December 2026 (stream "data")

/** Everything is closed: nothing of the old tabs runs any more. */
function closeAll() {
  const now = Date.now()
  vi.clearAllTimers() // (this also puts the fake clock back to the real time)
  vi.setSystemTime(now)
  tabs.length = 0
  shared.active = null
}
/** Run something that waits (an import, a reset) as a given tab while tabs are in separate processes. */
async function inTabAsync<T>(tab: OpenTab, fn: () => Promise<T>): Promise<T> {
  shared.active = tab
  try {
    return await fn()
  } finally {
    shared.active = null
  }
}
const work = (p: Progress) => ({ attempts: p.attempts, q: p.q, mocks: p.mocks })
const backupFile = (): Progress => ({
  version: 1,
  attempts: [{ qid: gs[9].id, t: START - 5 * DAY, choice: 'a', correct: false, confidence: 'sure', mode: 'practice' }],
  q: {},
  mocks: [],
  savedAt: START - 5 * DAY,
  settings: {},
})

describe('Undo never throws away work done after the import or reset', () => {
  /** Some progress, then "Delete all my progress", then a minute passes. */
  async function afterReset(): Promise<OpenTab> {
    const A = await openTab()
    A.actions.answer(gs[0], wrongOf(gs[0]), 'sure', 'practice')
    later(60_000)
    expect(await A.actions.resetAll()).toBe(true)
    expect(await A.undoInfo()).toMatchObject({ kind: 'reset' })
    later(60_000)
    return A
  }

  const newWork: [string, (A: OpenTab) => void][] = [
    ['a note', (A) => A.actions.setNote(gs[3].id, 'remember this')],
    ['a bookmark', (A) => A.actions.toggleBookmark(gs[3].id)],
    ['an error report', (A) => A.actions.setFlag(gs[3].id, 'the key looks wrong')],
    ['a skipped question', (A) => A.actions.skip(gs[3], 'practice')],
    ['a mock that was started', (A) => void A.actions.startMock('2019-gs')],
  ]
  it.each(newWork)('after a reset, %s takes Undo off the table, and is kept', async (_name, doIt) => {
    const A = await afterReset()
    doIt(A)
    const main = A.getProgress()
    expect(await A.undoInfo()).toBeNull()
    expect(await A.actions.undoImport()).toBe(false)
    expect(A.getProgress()).toBe(main)
  })

  it('a device clock set back an hour does not keep Undo on offer after new answers', async () => {
    const A = await afterReset()
    vi.setSystemTime(Date.now() - HOUR)
    for (const q of gs.slice(1, 4)) A.actions.answer(q, rightOf(q), 'sure', 'practice')
    expect(await A.undoInfo()).toBeNull()
    expect(await A.actions.undoImport()).toBe(false)
    expect(saved().attempts).toHaveLength(3)
  })

  it('with nothing done since, Undo puts everything back exactly, also after a reload', async () => {
    const A = await openTab()
    const [q0, q1, q2] = gs
    A.actions.answer(q0, wrongOf(q0), 'sure', 'practice')
    A.actions.tagMistake(q0.id, 'misread')
    A.actions.setNote(q1.id, 'a note')
    A.actions.toggleBookmark(q1.id)
    A.actions.toggleBookmark(q2.id)
    A.actions.toggleBookmark(q2.id) // off again: an emptied record
    const m = A.actions.startMock('2019-gs')
    A.actions.updateMock(m.id, (x) => ({ ...x, answers: { a1: 'a' }, review: { a1: true, a2: false }, marks: { a1: { '1': 't' }, a2: {} }, timeOn: { a1: 4000 } }))
    later(60_000)
    // "exactly" means as a reload would have shown it (a reload drops empty leftovers such as `review: false`)
    const before = work(A.parseProgress(JSON.parse(JSON.stringify(A.getProgress())))!)

    expect(await A.actions.resetAll()).toBe(true)
    expect(saved().attempts).toHaveLength(0)
    later(1000)
    closeAll()

    const B = await openTab()
    expect(await B.undoInfo()).toMatchObject({ kind: 'reset' })
    expect(await B.actions.undoImport()).toBe(true)
    expect(work(B.getProgress())).toEqual(before)
    expect(await B.undoInfo()).toBeNull()
    // and it is what a reload finds
    later(1000)
    closeAll()
    const C = await openTab()
    expect(C.getProgress().attempts.map((a) => a.qid)).toEqual([q0.id])
  })

  it('a setting changed since does not take Undo away, and is kept', async () => {
    const A = await afterReset()
    A.actions.setSettings({ dailyGoal: 35 })
    expect(await A.undoInfo()).toMatchObject({ kind: 'reset' })
    expect(await A.actions.undoImport()).toBe(true)
    expect(A.getProgress().attempts.map((a) => a.qid)).toEqual([gs[0].id])
    expect(A.getProgress().settings?.dailyGoal).toBe(35)
  })

  it('an undo copy kept by the version before this one (no print of the work) is not trusted', async () => {
    shared.idb.set('polity-progress-before-import', { at: START, kind: 'reset', progress: backupFile() })
    const A = await openTab()
    expect(await A.undoInfo()).toBeNull()
    expect(await A.actions.undoImport()).toBe(false)
    expect(shared.idb.has('polity-progress-before-import')).toBe(false)
  })
})

describe('a mock whose time runs out away from its page', () => {
  const [q0, q1, q2] = gs
  const END = START + 2 * HOUR

  /** A full paper started now with two answers (one right and sure, one wrong), then left. */
  function startAndLeave(A: OpenTab): MockSession {
    const m = A.actions.startMock('2018-gs')
    A.actions.updateMock(m.id, (x) => ({ ...x, answers: { [q0.id]: rightOf(q0), [q1.id]: wrongOf(q1) }, confidence: { [q0.id]: 'sure', [q1.id]: 'sure' } }))
    later(1000)
    return m
  }
  function expectFiled(p: Progress, id: string, end: number) {
    expect(p.mocks.find((m) => m.id === id)?.submittedAt).toBe(end)
    const logged = p.attempts.filter((a) => a.mockId === id)
    expect(logged.map((a) => [a.qid, a.t, a.correct])).toEqual([
      [q0.id, end, true],
      [q1.id, end, false],
    ])
    // the wrong answer has joined revision
    expect(p.q[q1.id]?.srs?.box).toBe(0)
  }

  it('is filed when the app is next opened, as of the moment its time ran out', async () => {
    const A = await openTab()
    const m = startAndLeave(A)
    closeAll()
    vi.setSystemTime(START + 3 * HOUR)
    const B = await openTab()
    expectFiled(B.getProgress(), m.id, END)
    expectFiled(saved(), m.id, END)
    expect(B.statusOf(B.getProgress(), q0.id)).toBe('correct')
  })

  it('so is a timed test', async () => {
    const A = await openTab()
    const t = A.actions.startMock('section-gs', { ids: [q0.id, q1.id, q2.id], title: 'GS mixed test', durationMs: 30 * 60_000 })
    A.actions.updateMock(t.id, (x) => ({ ...x, answers: { [q0.id]: rightOf(q0), [q1.id]: wrongOf(q1) } }))
    later(1000)
    closeAll()
    vi.setSystemTime(START + 2 * DAY)
    const B = await openTab()
    expectFiled(B.getProgress(), t.id, START + 30 * 60_000)
  })

  it('is filed at the end of its time while the app stays open on another page', async () => {
    const A = await openTab()
    const m = startAndLeave(A)
    later(2 * HOUR - 2000) // one second before the end
    expect(A.getProgress().mocks[0].submittedAt).toBeUndefined()
    later(2000) // one second after: the mock's own page, if open, files it itself in this moment
    expect(A.getProgress().mocks[0].submittedAt).toBeUndefined()
    later(2000)
    expectFiled(A.getProgress(), m.id, END)
  })

  it('is filed when the tab comes back into view (the device slept through the end)', async () => {
    const A = await openTab()
    const m = startAndLeave(A)
    setVisible(A, false)
    vi.setSystemTime(START + 5 * HOUR)
    setVisible(A, true)
    expectFiled(A.getProgress(), m.id, END)
  })

  it('two open tabs file it once between them', async () => {
    const A = await openTab()
    const B = await openTab()
    const m = startAndLeave(A)
    deliver()
    later(2 * HOUR + 3000)
    deliver()
    expectFiled(saved(), m.id, END)
    expectFiled(A.getProgress(), m.id, END)
    expectFiled(B.getProgress(), m.id, END)
  })

  it('a copy of the same mock with later answers, from a device that had not synced yet, wins over an automatic filing', async () => {
    const A = await openTab()
    const m = startAndLeave(A)
    const stale = structuredClone(A.getProgress())
    later(60_000)
    A.actions.updateMock(m.id, (x) => ({ ...x, answers: { ...x.answers, [q2.id]: rightOf(q2) } }))
    const fresh = structuredClone(A.getProgress())
    closeAll()
    shared.ls.clear()
    shared.idb.clear()
    // another device holds the older copy and files it on its own when the time is up
    shared.ls.set('polity-progress-v1', JSON.stringify(stale))
    vi.setSystemTime(START + 3 * HOUR)
    const B = await openTab()
    expect(Object.keys(B.getProgress().mocks[0].answers)).toHaveLength(2)
    // then the first device's copy arrives (as a merge does, by sync or by "Import and merge")
    await B.actions.importProgress(fresh, 'merge')
    expect(Object.keys(B.getProgress().mocks[0].answers)).toHaveLength(3)
    expect(B.getProgress().attempts.filter((a) => a.mockId === m.id).map((a) => a.qid).sort()).toEqual([q0.id, q1.id, q2.id].sort())
  })

  it('a backup holding a mock whose time is long over is filed as it comes in, and Undo still works', async () => {
    const A = await openTab()
    const m = startAndLeave(A)
    const file = structuredClone(A.getProgress())
    closeAll()
    shared.ls.clear()
    shared.idb.clear()
    vi.setSystemTime(START + DAY)
    const B = await openTab()
    await B.actions.importProgress(file, 'replace')
    expectFiled(B.getProgress(), m.id, END)
    expect(await B.undoInfo()).toMatchObject({ kind: 'import' })
    expect(await B.actions.undoImport()).toBe(true)
    expect(B.getProgress().mocks).toHaveLength(0)
  })
})

describe('tabs that save at the same moment', () => {
  const qids = (p: { attempts: { qid: string }[] }) => p.attempts.map((a) => a.qid).sort()
  const everyView = (key: string) => tabs.map((t) => t.view.get(key))

  it('two tabs that each save without seeing the other: both answers end up saved', async () => {
    const A = await openTab()
    const B = await openTab()
    separateProcesses()
    inTab(A, () => A.actions.answer(gs[0], rightOf(gs[0]), 'sure', 'practice'))
    inTab(B, () => B.actions.answer(gs[1], rightOf(gs[1]), 'sure', 'practice')) // the same millisecond
    deliver()
    const both = [gs[0].id, gs[1].id].sort()
    expect(qids(saved())).toEqual(both)
    expect(qids(A.getProgress())).toEqual(both)
    expect(qids(B.getProgress())).toEqual(both)
    for (const v of everyView('polity-progress-v1')) expect(qids(JSON.parse(v!))).toEqual(both)
  })

  it('three tabs, eight rounds, every tab answering before any hears of the others: all 24 answers saved', async () => {
    const open = [await openTab(), await openTab(), await openTab()]
    separateProcesses()
    let writes = 0
    for (let round = 0; round < 8; round++) {
      open.forEach((t, i) => inTab(t, () => t.actions.answer(gs[round * 3 + i], rightOf(gs[round * 3 + i]), 'fair', 'practice')))
      writes += deliver()
      if (round % 2) later(700) // sometimes a moment passes between rounds, sometimes not
    }
    expect(saved().attempts).toHaveLength(24)
    expect(new Set(qids(saved())).size).toBe(24)
    for (const t of open) expect(t.getProgress().attempts).toHaveLength(24)
    // and the tabs settle: a few saves per answer, not an endless exchange
    expect(writes).toBeLessThan(24 * 6)
    // the database copy has them all too
    later(1000)
    await settle()
    expect((shared.idb.get('polity-progress-v1') as Progress).attempts).toHaveLength(24)
  })

  it('a tab that closes straight after saving does not take its answer with it', async () => {
    const A = await openTab()
    const B = await openTab()
    separateProcesses()
    inTab(B, () => B.actions.answer(gs[1], rightOf(gs[1]), 'sure', 'practice'))
    inTab(A, () => A.actions.answer(gs[0], rightOf(gs[0]), 'sure', 'practice')) // commits after B's and lacks it
    tabs.splice(tabs.indexOf(B), 1) // B is gone before it hears anything
    deliver()
    expect(qids(saved())).toEqual([gs[0].id, gs[1].id].sort())
  })

  it('a note, a bookmark and a mock answer made in different tabs at once are all kept', async () => {
    const A = await openTab()
    const m = A.actions.startMock('2018-gs')
    later(1000)
    const B = await openTab()
    const C = await openTab()
    separateProcesses()
    inTab(A, () => A.actions.updateMock(m.id, (x) => ({ ...x, answers: { [gs[0].id]: 'a' } })))
    inTab(B, () => B.actions.setNote(gs[1].id, 'from tab B'))
    inTab(C, () => C.actions.toggleBookmark(gs[2].id))
    deliver()
    const p = saved()
    expect(p.mocks[0].answers).toEqual({ [gs[0].id]: 'a' })
    expect(p.q[gs[1].id]?.note).toBe('from tab B')
    expect(p.q[gs[2].id]?.bookmarked).toBe(true)
  })

  it('a reset in one tab at the same moment as an answer in another stands, in every tab', async () => {
    const A = await openTab()
    const B = await openTab()
    A.actions.answer(gs[0], rightOf(gs[0]), 'sure', 'practice')
    deliver()
    later(1000)
    separateProcesses()
    await inTabAsync(A, () => A.actions.resetAll())
    inTab(B, () => B.actions.answer(gs[1], rightOf(gs[1]), 'sure', 'practice')) // has not heard of the reset
    deliver()
    expect(saved().attempts).toHaveLength(0)
    expect(A.getProgress().attempts).toHaveLength(0)
    expect(B.getProgress().attempts).toHaveLength(0)
  })

  it('two versions of one note written in the same millisecond do not set the tabs answering each other for ever', async () => {
    const A = await openTab()
    const B = await openTab()
    separateProcesses()
    inTab(A, () => A.actions.setNote(gs[0].id, 'one'))
    inTab(B, () => B.actions.setNote(gs[0].id, 'two'))
    expect(deliver()).toBeLessThan(8)
    expect(['one', 'two']).toContain(saved().q[gs[0].id].note)
  })

  it('a tab coming back into view saves what storage has lost', async () => {
    const A = await openTab()
    A.actions.answer(gs[0], rightOf(gs[0]), 'sure', 'practice')
    setVisible(A, false)
    // storage is written over with an older copy (a tab restored from a long sleep, say)
    shared.ls.set('polity-progress-v1', JSON.stringify({ version: 1, attempts: [], q: {}, mocks: [], savedAt: START - DAY, settings: {} }))
    setVisible(A, true)
    expect(saved().attempts.map((a) => a.qid)).toEqual([gs[0].id])
  })
})

describe('a browser with no IndexedDB', () => {
  it('works from localStorage alone, with no errors, and makes no promise of an Undo', async () => {
    shared.idbBroken = true
    const A = await openTab()
    expect(A.health.storageHealth().idbFailed).toBe(true)
    A.actions.answer(gs[0], rightOf(gs[0]), 'sure', 'practice')
    later(1000) // the delayed save to the database runs, and fails quietly
    await settle()
    await expect(A.actions.importProgress(backupFile(), 'merge')).resolves.toBe(false)
    expect(A.getProgress().attempts).toHaveLength(2)
    expect(await A.undoInfo()).toBeNull()
    await expect(A.actions.resetAll()).resolves.toBe(false)
    expect(await A.actions.undoImport()).toBe(false)
    expect(saved().attempts).toHaveLength(0)
    A.actions.answer(gs[1], rightOf(gs[1]), 'sure', 'practice')
    later(1000)
    await settle()
    closeAll()
    const B = await openTab()
    expect(B.getProgress().attempts.map((a) => a.qid)).toEqual([gs[1].id])
  })
})

describe('storage that is full', () => {
  it('localStorage full: answers go on being kept in the database, a warning is raised, and a reload has them', async () => {
    const A = await openTab()
    A.actions.answer(gs[0], rightOf(gs[0]), 'sure', 'practice')
    expect(A.health.storageHealth().localFailed).toBe(false)
    shared.lsFull = true
    A.actions.answer(gs[1], rightOf(gs[1]), 'sure', 'practice')
    expect(A.health.storageHealth()).toMatchObject({ localFailed: true, idbFailed: false })
    later(1000)
    await settle()
    expect(saved().attempts).toHaveLength(1)
    closeAll()
    shared.lsFull = false // space was freed
    const B = await openTab()
    expect(B.getProgress().attempts).toHaveLength(2)
    // the quick copy is put right as the app opens, without waiting for the next answer
    expect(saved().attempts).toHaveLength(2)
    expect(B.health.storageHealth().localFailed).toBe(false)
  })

  it('a tab closed before its delayed save to the database ran: the database copy is put right at the next opening', async () => {
    const A = await openTab()
    A.actions.answer(gs[0], rightOf(gs[0]), 'sure', 'practice')
    closeAll() // at once: the save to the database, due 0.4 s later, never runs
    expect(shared.idb.has('polity-progress-v1')).toBe(false)
    await openTab()
    later(1000)
    await settle()
    expect((shared.idb.get('polity-progress-v1') as Progress).attempts).toHaveLength(1)
  })

  it('both stores failing is reported as such: nothing is being kept', async () => {
    const A = await openTab()
    shared.lsFull = true
    shared.idbBroken = true
    A.actions.answer(gs[0], rightOf(gs[0]), 'sure', 'practice')
    later(1000)
    await settle()
    expect(A.health.storageHealth()).toMatchObject({ localFailed: true, idbFailed: true })
    // what this tab holds can still be downloaded
    expect(JSON.parse(A.rawSavedData()).attempts).toHaveLength(1)
  })
})

describe('a device clock that was a year ahead for a day', () => {
  it('a wrong answer made then still comes back for revision soon after the clock is put right', async () => {
    const A = await openTab()
    for (const q of gs.slice(5, 8)) A.actions.answer(q, rightOf(q), 'sure', 'practice')
    vi.setSystemTime(START + 365 * DAY)
    A.actions.answer(gs[0], wrongOf(gs[0]), 'sure', 'practice')
    later(1000)
    closeAll()
    vi.setSystemTime(START + DAY)
    const B = await openTab()
    const today = Math.floor((START + DAY) / DAY)
    expect(B.getProgress().q[gs[0].id].srs!.due).toBeLessThanOrEqual(today + 1)
  })

  it('a clock that has been set back years (a dead clock battery) does not bring the whole revision queue due', async () => {
    const A = await openTab()
    for (const q of gs.slice(0, 6)) A.actions.answer(q, wrongOf(q), 'sure', 'practice')
    const dues = Object.values(A.getProgress().q).map((s) => s.srs!.due)
    later(1000)
    closeAll()
    vi.setSystemTime(Date.UTC(2020, 0, 1, 10))
    const B = await openTab()
    B.actions.toggleBookmark(gs[20].id) // any change saves what this tab holds
    expect(Object.values(saved().q).filter((s) => s.srs).map((s) => s.srs!.due)).toEqual(dues)
  })
})

// ---------------------------------------------------------------------------------------------------
// The review of 22 December 2026

describe('a test that is discarded', () => {
  it('leaves revision as it was before the test, not only without its answers', async () => {
    const A = await openTab()
    const [q, fresh] = gs
    // up the ladder to the last step
    A.actions.answer(q, wrongOf(q), 'sure', 'practice')
    for (const days of [1, 7]) {
      later(days * DAY)
      A.actions.answer(q, rightOf(q), 'sure', 'revision')
    }
    const before = A.getProgress().q[q.id].srs
    expect(before).toMatchObject({ box: 2 })
    later(DAY)
    const m = A.actions.startMock('mixed', { ids: [q.id, fresh.id], title: 'Mixed test', durationMs: 30 * 60_000 })
    A.actions.updateMock(m.id, (x) => ({ ...x, answers: { [q.id]: wrongOf(q), [fresh.id]: wrongOf(fresh) } }))
    later(60_000)
    A.actions.submitMock(m.id, [q, fresh])
    expect(A.getProgress().q[q.id].srs).toMatchObject({ box: 0 })
    A.actions.deleteMock(m.id)
    expect(A.getProgress().q[q.id].srs).toEqual(before)
    expect(A.getProgress().q[fresh.id].srs).toBeUndefined()
    expect(A.getProgress().attempts).toHaveLength(3)
  })
})

describe('an answer key that is corrected', () => {
  const key = (changed: Question) => (id: string) => (id === changed.id ? changed : byId.get(id))

  it('marks the old answers again, and puts revision right', async () => {
    const A = await openTab()
    const [q, other] = gs
    A.actions.answer(q, wrongOf(q), 'sure', 'practice')
    A.actions.answer(other, wrongOf(other), 'sure', 'practice')
    A.actions.setNote(q.id, 'kept')
    closeAll()
    later(DAY)
    // the next version of the app: the option that was chosen is the right one after all
    const B = await openTab()
    B.startGrading(key({ ...q, answer: wrongOf(q) }))
    expect(B.statusOf(B.getProgress(), q.id)).toBe('correct')
    expect(B.getProgress().q[q.id].srs).toBeUndefined()
    expect(B.getProgress().q[q.id].note).toBe('kept')
    expect(B.statusOf(B.getProgress(), other.id)).toBe('wrong')
    expect(B.getProgress().q[other.id].srs).toBeDefined()
    expect(saved().attempts.find((a) => a.qid === q.id)!.correct).toBe(true)
  })

  it('a question that UPSC drops leaves revision and the figures', async () => {
    const A = await openTab()
    A.actions.answer(gs[0], wrongOf(gs[0]), 'sure', 'practice')
    A.startGrading(key({ ...gs[0], answer: null, answerStatus: 'dropped' }))
    expect(A.summarize(A.getProgress()).has(gs[0].id)).toBe(false)
    expect(A.getProgress().q[gs[0].id].srs).toBeUndefined()
  })

  it('a backup from before the correction is marked by the new key as it comes in', async () => {
    const A = await openTab()
    A.startGrading(key({ ...gs[9], answer: 'a' }))
    await A.actions.importProgress(backupFile(), 'merge')
    expect(A.getProgress().attempts[0].correct).toBe(true)
    expect(await A.undoInfo()).toMatchObject({ kind: 'import' })
  })

  it('changes nothing, and saves nothing, when every key is as it was', async () => {
    const A = await openTab()
    A.actions.answer(gs[0], wrongOf(gs[0]), 'sure', 'practice')
    const before = A.getProgress()
    A.startGrading((id) => byId.get(id))
    expect(A.getProgress()).toBe(before)
  })
})

describe('an answer that was shown before the question was answered', () => {
  it('is kept once, and the answer given later is not counted as a first try', async () => {
    const A = await openTab()
    const [q, other] = gs
    A.actions.see(q)
    A.actions.see(q)
    expect(A.getProgress().attempts).toHaveLength(1)
    expect([...A.shownOnly(A.getProgress()).keys()]).toEqual([q.id])
    expect(A.summarize(A.getProgress()).has(q.id)).toBe(false)
    later(DAY)
    A.actions.answer(q, rightOf(q), 'sure', 'practice')
    expect(A.shownOnly(A.getProgress()).size).toBe(0)
    expect(A.summarize(A.getProgress()).get(q.id)).toMatchObject({ firstCorrect: false, seenFirst: true, status: 'correct' })
    // looking at an answered question again does not change that its first try was right
    A.actions.answer(other, rightOf(other), 'sure', 'practice')
    A.actions.see(other)
    expect(A.summarize(A.getProgress()).get(other.id)).toMatchObject({ firstCorrect: true, seenFirst: false, status: 'correct' })
    closeAll()
    const B = await openTab()
    expect(B.summarize(B.getProgress()).get(q.id)).toMatchObject({ seenFirst: true })
  })
})

describe('questions that were not answered come back for revision', () => {
  const today = () => Math.floor(Date.now() / DAY)

  it('"Just show the answer" brings the question back tomorrow, and it is not a wrong answer', async () => {
    const A = await openTab()
    const [q, known] = gs
    A.actions.see(q)
    expect(A.getProgress().q[q.id].srs).toEqual({ box: 0, due: today() + 1 })
    expect(A.getProgress().attempts.some((a) => a.correct === false)).toBe(false)
    expect(A.statusOf(A.getProgress(), q.id)).toBe('unattempted')
    // a question that was right before and is now only looked at: it has been forgotten, so it comes back too
    A.actions.answer(known, rightOf(known), 'sure', 'practice')
    expect(A.getProgress().q[known.id]?.srs).toBeUndefined()
    A.actions.see(known)
    expect(A.getProgress().q[known.id].srs).toEqual({ box: 0, due: today() + 1 })
    expect(A.statusOf(A.getProgress(), known.id)).toBe('correct')
  })

  it('in a test: what was read and left blank comes back tomorrow, what was never reached stays untried', async () => {
    const A = await openTab()
    const [right, blank, never] = gs
    const m = A.actions.startMock('mixed', { ids: [right.id, blank.id, never.id], title: 'Mixed test', durationMs: 30 * 60_000 })
    A.actions.updateMock(m.id, (x) => ({ ...x, answers: { [right.id]: rightOf(right) }, confidence: { [right.id]: 'sure' }, timeOn: { [right.id]: 9000, [blank.id]: 9000 } }))
    later(60_000)
    A.actions.submitMock(m.id, [right, blank, never])
    const p = A.getProgress()
    expect(p.q[blank.id].srs).toEqual({ box: 0, due: today() + 1 })
    expect(p.q[never.id]).toBeUndefined()
    expect(p.q[right.id]?.srs).toBeUndefined()
    // no result is written down for it: accuracy is about answers
    expect(A.summarize(p).has(blank.id)).toBe(false)
    expect(p.attempts.filter((a) => a.blank).map((a) => [a.qid, a.correct])).toEqual([[blank.id, null]])
    // it survives a reload, and it goes when the test is thrown away
    closeAll()
    const B = await openTab()
    expect(B.getProgress().q[blank.id].srs).toBeDefined()
    expect(B.getProgress().attempts.filter((a) => a.blank)).toHaveLength(1)
    B.actions.deleteMock(m.id)
    expect(B.getProgress().q[blank.id].srs).toBeUndefined()
  })

  it('two devices: a blank in a test here and an answer there are both counted when they are merged', async () => {
    const A = await openTab()
    const q = gs[0]
    const m = A.actions.startMock('mixed', { ids: [q.id], title: 'Mixed test', durationMs: 30 * 60_000 })
    A.actions.updateMock(m.id, (x) => ({ ...x, timeOn: { [q.id]: 9000 } }))
    A.actions.submitMock(m.id, [q])
    const file: Progress = {
      ...backupFile(),
      attempts: [{ qid: q.id, t: Date.now() + 1000, choice: rightOf(q), correct: true, confidence: 'sure', mode: 'practice' }],
      q: { [q.id]: { u: Date.now() + 1000, at: { srs: Date.now() + 1000 } } },
    }
    await A.actions.importProgress(file, 'merge')
    // blank first, right a second later: right before its day changes nothing, so it still comes back
    expect(A.getProgress().q[q.id].srs).toMatchObject({ box: 0 })
  })
})

describe('the exam and what is planned for revision', () => {
  const day = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / DAY

  it('nothing is ever planned after the exam, whatever the answers', async () => {
    vi.setSystemTime(Date.UTC(2027, 3, 20, 10)) // 33 days before
    const A = await openTab()
    for (const [i, q] of gs.slice(0, 12).entries()) A.actions.answer(q, i % 2 ? wrongOf(q) : rightOf(q), i % 3 ? 'fair' : 'guess', 'practice')
    for (let n = 0; n < 40; n++) {
      later(DAY)
      for (const q of gs.slice(0, 12)) if ((A.getProgress().q[q.id]?.srs?.due ?? Infinity) <= today()) A.actions.answer(q, rightOf(q), 'sure', 'revision')
      if (today() < day(2027, 5, 22)) for (const s of Object.values(A.getProgress().q)) expect(s.srs?.due ?? 0).toBeLessThan(day(2027, 5, 23))
    }
    // the exam is over: the app goes on working
    A.actions.answer(gs[20], wrongOf(gs[20]), 'sure', 'practice')
    expect(A.getProgress().q[gs[20].id].srs!.due).toBe(today() + 1)
  })
  const today = () => Math.floor(Date.now() / DAY)

  it('an earlier date brings the plan forward, and going back to the later one restores it', async () => {
    const A = await openTab()
    const q = gs[0]
    A.actions.answer(q, wrongOf(q), 'sure', 'practice')
    for (const days of [1, 7]) {
      later(days * DAY)
      A.actions.answer(q, rightOf(q), 'sure', 'revision')
    }
    const planned = A.getProgress().q[q.id].srs!
    expect(planned).toMatchObject({ box: 2, due: today() + 42 })
    const soon = new Date(Date.now() + 12 * DAY).toISOString().slice(0, 10)
    A.actions.setSettings({ examDate: soon })
    expect(A.getProgress().q[q.id].srs!.due).toBeLessThan(today() + 12)
    expect(A.getProgress().q[q.id].srs!.due).toBeGreaterThan(today())
    A.actions.setSettings({ examDate: '2027-05-23' })
    expect(A.getProgress().q[q.id].srs).toEqual(planned)
  })

  it('a backup with dates after this exam is brought within it as it comes in', async () => {
    const A = await openTab()
    A.actions.setSettings({ examDate: '2026-12-10' })
    const due = today() + 60
    await A.actions.importProgress({ ...backupFile(), q: { [gs[9].id]: { srs: { box: 4, due }, u: START, at: { srs: START } } } }, 'merge')
    expect(A.getProgress().q[gs[9].id].srs!.due).toBeLessThan(day(2026, 12, 10))
  })

  it('a date that is not one is not kept', async () => {
    const A = await openTab()
    for (const bad of ['soon', '2027-02-31', '', 5]) expect(A.parseProgress({ ...backupFile(), settings: { examDate: bad } })!.settings!.examDate).toBeUndefined()
    expect(A.parseProgress({ ...backupFile(), settings: { examDate: '2027-06-06' } })!.settings!.examDate).toBe('2027-06-06')
  })
})

describe('a computer clock set back during a test', () => {
  it('the test is closed at the time by its own clock, and later changes still count as later', async () => {
    const A = await openTab()
    const m = A.actions.startMock('mixed', { ids: [gs[0].id], title: 'Mixed test', durationMs: 30 * 60_000 })
    later(20 * 60_000)
    A.actions.updateMock(m.id, (x) => ({ ...x, answers: { [gs[0].id]: rightOf(gs[0]) } }))
    const changed = A.getProgress().mocks[0].u!
    vi.setSystemTime(Date.now() - HOUR)
    A.actions.updateMock(m.id, (x) => ({ ...x, answers: {} }))
    expect(A.getProgress().mocks[0].u).toBeGreaterThan(changed)
    A.actions.submitMock(m.id, [gs[0]], m.startedAt + 25 * 60_000)
    expect(A.getProgress().mocks[0].submittedAt).toBe(m.startedAt + 25 * 60_000)
  })
})
