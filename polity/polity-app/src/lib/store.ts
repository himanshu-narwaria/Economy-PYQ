import { useSyncExternalStore } from 'react'
import type {
  Attempt,
  Choice,
  Confidence,
  Mark,
  MockSession,
  WhyWrong,
  Mode,
  Progress,
  QState,
  QStatus,
  Question,
  Settings,
} from '../types'
import { del, get, set } from './kv'
import { cleanProgress, emptyProgress, hasMore, mergeProgress, partStamp, Q_PARTS, workPrint, type CleanReport } from './progressData'
import { isScorable, judge, MOCK_DURATION_MS } from './scoring'
import { capDue, dayNumber, examDay, nextSrs, queueAs, replaySrs, unknownSrs } from './srs'
import { setPersisted, storageHealth } from './storageHealth'
import { createTabStore } from './tabStore'

export { useStorageHealth, type StorageHealth } from './storageHealth'

const KEY = 'polity-progress-v1'
/** the progress as it was just before the last import or reset, so it can be undone once */
const UNDO_KEY = 'polity-progress-before-import'

/** The saved progress: a localStorage copy and an IndexedDB copy, kept safe across tabs (see tabStore.ts). */
const disk = createTabStore<Progress>({
  key: KEY,
  empty: emptyProgress,
  clean: (data) => cleanProgress(data, undefined, dayNumber()),
  merge: mergeProgress,
  hasMore,
})
const mutate = disk.mutate
const saveIdb = disk.saveIdb
/** If another tab saved since this tab last looked, fold its work into ours first. */
const syncFromDisk = disk.sync

export async function loadProgress(): Promise<void> {
  await disk.load()
  if (typeof window === 'undefined') return
  // ask the browser not to clear this site's data when disk space runs low
  try {
    void navigator.storage
      ?.persist?.()
      .then(setPersisted)
      .catch(() => setPersisted(false))
  } catch {
    setPersisted(false)
  }
}

/** The test key of an unseen paper. */
export const unseenKey = (paper: 1 | 2) => `unseen-${paper}`

/** The unseen papers that have been taken, as "", "1", "2" or "12": their questions are then like any other. */
export function papersTaken(p: Progress): string {
  return ([1, 2] as const).filter((n) => p.mocks.some((m) => m.submittedAt && m.paperKey === unseenKey(n))).join('')
}

/** The same for a screen, which is drawn again only when it changes. */
export function usePapersTaken(): string {
  const now = () => papersTaken(disk.get())
  return useSyncExternalStore(disk.subscribe, now)
}

/** Accepts anything and returns a usable, crash-proof Progress, or null if it is not a progress file. */
export function parseProgress(data: unknown, report?: CleanReport): Progress | null {
  return cleanProgress(data, report, dayNumber())
}

export function getProgress(): Progress {
  return disk.get()
}

export function useProgress(): Progress {
  return useSyncExternalStore(disk.subscribe, disk.get)
}

function patchQ(q: Progress['q'], qid: string, patch: Partial<Omit<QState, 'u' | 'at' | 'first'>>, t: number = Date.now()): Progress['q'] {
  const was = q[qid]
  // each part keeps the stamp of its own last change, so that merging with another tab or device neither
  // loses the other parts nor brings back what was removed here
  const at: QState['at'] = {}
  for (const part of Q_PARTS) if (partStamp(was, part) >= 0) at[part] = partStamp(was, part)
  for (const k of Object.keys(patch) as (keyof typeof patch)[]) at[k === 'mastered' ? 'srs' : k] = t
  const next: QState = { ...was, ...patch, at, u: Math.max(was?.u ?? 0, t) }
  for (const k of Object.keys(next) as (keyof QState)[]) {
    if (next[k] === undefined || next[k] === false || next[k] === '') delete next[k]
  }
  return { ...q, [qid]: next }
}

/** Apply one answer to a Progress value. Pure, so it can be tested and batched. */
export function applyAnswer(
  p: Progress,
  q: Question,
  choice: Choice | null,
  confidence: Confidence | null,
  mode: Mode,
  t: number,
  mockId?: string,
  marks?: Record<string, Mark>,
): Progress {
  const correct = judge(q, choice)
  const attempt: Attempt = { qid: q.id, t, choice, correct, confidence, mode }
  if (mockId) attempt.mockId = mockId
  if (marks && Object.keys(marks).length) attempt.marks = marks
  let qmap = p.q
  if (correct !== null) {
    const state = p.q[q.id] ?? {}
    const { srs, mastered } = nextSrs(state, correct, queueAs(state, mode, correct, confidence), dayNumber(), examDay(p.settings))
    qmap = patchQ(p.q, q.id, { srs, mastered }, t)
  }
  return { ...p, attempts: [...p.attempts, attempt], q: qmap }
}

/**
 * Log that a question's answer was not known: it was left blank in a test, or looked at without answering. It comes
 * back for revision the next day. No result is recorded, so it never counts as a wrong answer.
 */
export function applyUnknown(p: Progress, q: Question, how: Pick<Attempt, 'seen' | 'blank' | 'mockId' | 'mode'>, t: number): Progress {
  const attempt: Attempt = { qid: q.id, t, choice: null, correct: null, confidence: null, ...how }
  return { ...p, attempts: [...p.attempts, attempt], q: patchQ(p.q, q.id, unknownSrs(p.q[q.id] ?? {}, dayNumber(), examDay(p.settings)), t) }
}

/**
 * A copy in which nothing is due after the exam. Needed when the exam's date was moved here, and for records that
 * came from a device with another date. With `recount`, questions get the date they would have had with the new exam
 * day all along, so that moving the date forward and back again does no harm.
 */
export function withinExam(p: Progress, recount = false, today: number = dayNumber()): Progress {
  const exam = examDay(p.settings)
  let q = p.q
  const answers = new Map<string, Attempt[]>()
  if (recount) for (const a of p.attempts) if (p.q[a.qid]?.srs) answers.set(a.qid, [...(answers.get(a.qid) ?? []), a])
  for (const [id, s] of Object.entries(p.q)) {
    if (!s.srs) continue
    const again = answers.has(id) ? replaySrs(answers.get(id)!, exam).srs : undefined
    const due = capDue(again?.box === s.srs.box ? again.due : s.srs.due, today, exam)
    if (due !== s.srs.due) q = patchQ(q, id, { srs: { ...s.srs, due } })
  }
  return q === p.q ? p : { ...p, q }
}

/** How long Undo stays on offer after an import or reset. */
export const UNDO_WINDOW_MS = 24 * 60 * 60 * 1000

/**
 * What is kept for one Undo: the progress as it was just before an import or reset, and a print of the work in
 * it just after. Undo stays on offer only while the print still matches, that is, while nothing at all has been
 * done since (an answer, a note, a bookmark, a flag, a test, in any tab). Comparing what is saved, not times,
 * means a wrong or changed device clock cannot keep an Undo on offer that would throw work away.
 */
interface UndoStash {
  at: number
  kind: 'import' | 'reset'
  progress: Progress
  /** workPrint of the progress just after the import or reset */
  after: string
  /** settingsAt just after it: a different value now means a setting was changed since */
  settingsAt?: number
}

/** Imports, resets and their Undo take turns, so one never reads the undo copy while another is writing it. */
let undoTurn: Promise<unknown> = Promise.resolve()
function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  const run = undoTurn.then(fn, fn)
  undoTurn = run.catch(() => undefined)
  return run
}

/** Drop the undo copy (the progress from before the last import or reset). */
async function forgetUndoCopy() {
  try {
    await del(UNDO_KEY)
  } catch {
    /* ignore */
  }
}

async function readUndo(): Promise<UndoStash | null> {
  let raw: unknown
  try {
    raw = await get(UNDO_KEY)
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Partial<UndoStash>
  const today = dayNumber()
  const progress = cleanProgress(s.progress, undefined, today)
  // a copy without a date or a print was kept by an older version: there is no telling what was done since
  if (!progress || typeof s.at !== 'number' || typeof s.after !== 'string' || (s.kind !== 'import' && s.kind !== 'reset')) {
    await forgetUndoCopy()
    return null
  }
  return { at: s.at, kind: s.kind, progress, after: s.after, settingsAt: s.settingsAt }
}

/** Whether an undo copy can no longer be used: a day has passed, or anything has been done since it was kept. */
function lapsed(s: UndoStash): boolean {
  if (Date.now() - s.at > UNDO_WINDOW_MS) return true
  syncFromDisk()
  return workPrint(disk.get()) !== s.after
}

/**
 * The undo on offer, if any. It lapses after a day, and as soon as anything new is done after the import
 * or reset (in any tab): undoing then would silently throw that work away.
 */
export function undoInfo(): Promise<{ at: number; kind: UndoStash['kind'] } | null> {
  return inTurn(async () => {
    const s = await readUndo()
    if (!s) return null
    if (lapsed(s)) {
      await forgetUndoCopy()
      return null
    }
    return { at: s.at, kind: s.kind }
  })
}

/**
 * Replace the progress after keeping it for one Undo. Returns whether the undo copy could be kept: without
 * IndexedDB there is no undo.
 */
function changeWithUndo(
  kind: UndoStash['kind'],
  build: (p: Progress) => Progress,
): Promise<boolean> {
  return inTurn(async () => {
    for (let tries = 0; ; tries++) {
      syncFromDisk()
      const before = disk.get()
      const next = withinExam(regrade(closeExpiredMocks(build(before))))
      const stash: UndoStash = { at: Date.now(), kind, progress: before, after: workPrint(next), settingsAt: next.settingsAt }
      // the copy is put away first, so that closing the tab mid-way cannot leave a reset without its undo
      let kept = await set(UNDO_KEY, stash).then(
        () => true,
        () => false,
      )
      syncFromDisk()
      if (disk.get() !== before) {
        // something was saved while the copy was being put away: take the copy again
        if (tries < 3) continue
        // it keeps changing under us: go ahead with what is here now, without an undo
        await forgetUndoCopy()
        kept = false
        mutate((p) => withinExam(regrade(closeExpiredMocks(build(p)))))
        saveIdb()
        return kept
      }
      mutate(() => next)
      saveIdb()
      return kept
    }
  })
}

// ---------------------------------------------------------------- mocks that run out of time

/** On screen for less than this, on the way to another question, it was not read. */
const READ_MS = 3000

/**
 * Close a mock and log each answered question as an attempt, in a copy, and each one that was read and left blank
 * as a blank, so that it comes back for revision. One that was never reached stays untried. See actions.submitMock.
 * `byStudent` is false when the store files a mock that ran out of time on its own: the mock then keeps its
 * own "last changed" stamp, so that a copy of the same mock with later answers (made on another device
 * before the time ran out, and not yet seen here) still wins when the two are merged.
 */
function fileMock(p: Progress, id: string, questions: Question[], at: number, byStudent: boolean): Progress {
  const mock = p.mocks.find((m) => m.id === id)
  if (!mock || mock.submittedAt) return p
  const now = Math.min(at, mock.startedAt + mock.durationMs)
  const filed = (m: MockSession): MockSession => (byStudent ? { ...m, submittedAt: now, u: at } : { ...m, submittedAt: now })
  let next: Progress = { ...p, mocks: p.mocks.map((m) => (m.id === id ? filed(m) : m)) }
  const answeredSince = new Set(p.attempts.filter((a) => a.t > now && a.correct !== null).map((a) => a.qid))
  const reached = (q: Question) => (mock.timeOn?.[q.id] ?? 0) >= READ_MS || !!mock.review[q.id] || !!mock.marks?.[q.id]
  for (const q of questions) {
    const choice = mock.answers[q.id]
    if (!choice && !(isScorable(q) && reached(q))) continue
    const after = choice
      ? applyAnswer(next, q, choice, mock.confidence[q.id] ?? null, 'mock', now, id, mock.marks?.[q.id])
      : applyUnknown(next, q, { mode: 'mock', mockId: id, blank: true }, now)
    next = answeredSince.has(q.id) ? { ...after, q: next.q } : after
  }
  if (answeredSince.size) next = { ...next, attempts: [...next.attempts].sort((x, y) => x.t - y.t) }
  return next
}

/** Given by the app once the question bank is loaded: the questions of a mock or timed test. */
let questionsOfMock: ((m: MockSession) => Question[]) | null = null
let mockTimer: ReturnType<typeof setTimeout> | undefined
/** The open mock page files its own mock the moment time is up; this is how long the store waits for it. */
const MOCK_GRACE_MS = 2000

const ranOut = (m: MockSession, now: number) => !m.submittedAt && now >= m.startedAt + m.durationMs

/** A copy in which every mock whose time is over has been filed, at the moment its time ran out. */
function closeExpiredMocks(p: Progress, now: number = Date.now()): Progress {
  const resolve = questionsOfMock
  if (!resolve) return p
  let next = p
  for (const m of p.mocks) if (ranOut(m, now)) next = fileMock(next, m.id, resolve(m), now, false)
  return next
}

function fileExpiredMocks() {
  const now = Date.now()
  if (questionsOfMock && disk.get().mocks.some((m) => ranOut(m, now))) mutate((p) => closeExpiredMocks(p))
  armMockTimer()
}

/** Wake up when the next running mock's time is over, even if its page is not the one open. */
function armMockTimer() {
  clearTimeout(mockTimer)
  mockTimer = undefined
  let end = Infinity
  for (const m of disk.get().mocks) if (!m.submittedAt) end = Math.min(end, m.startedAt + m.durationMs)
  if (end === Infinity) return
  mockTimer = setTimeout(fileExpiredMocks, Math.min(Math.max(0, end - Date.now()) + MOCK_GRACE_MS, 2 ** 31 - 1))
  // (under Node, in tests: a waiting timer must not keep the process alive)
  ;(mockTimer as { unref?: () => void }).unref?.()
}

/**
 * Call once the question bank is loaded. From then on a mock or timed test whose time has run out is filed
 * and scored wherever the student is: when the app opens, when its tab comes back into view, and at the
 * moment the time is over. Before this, a mock that ran out while the app was closed stayed "in progress",
 * and its answers were missing from the figures and from revision, until its own page was opened.
 */
export function startMockClocks(questionsOf: (m: MockSession) => Question[]) {
  const first = !questionsOfMock
  questionsOfMock = questionsOf
  fileExpiredMocks()
  if (!first) return
  disk.subscribe(armMockTimer)
  if (typeof document === 'undefined') return
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') fileExpiredMocks()
  })
}

// ---------------------------------------------------------------- answer keys that were corrected

/** Given by the app once the question bank is loaded. */
let questionById: ((id: string) => Question | undefined) | null = null

/**
 * A copy in which every saved answer is marked by today's key. Each answer is saved with its result, so when a
 * key is corrected, or UPSC drops a question, the old answers must be marked again, and what they did to
 * revision worked out again. Returns the same object when nothing has changed.
 */
function regrade(p: Progress): Progress {
  const find = questionById
  if (!find) return p
  const changed = new Set<string>()
  const attempts = p.attempts.map((a) => {
    const q = a.choice ? find(a.qid) : undefined
    if (!q) return a
    const correct = judge(q, a.choice)
    if (correct === a.correct) return a
    changed.add(a.qid)
    return { ...a, correct }
  })
  if (!changed.size) return p
  let q = p.q
  for (const id of changed) q = patchQ(q, id, replaySrs(attempts.filter((a) => a.qid === id), examDay(p.settings)))
  return { ...p, attempts, q }
}

/**
 * Call once the question bank is loaded: marks the saved answers by its keys, now and after every import, and brings
 * forward any revision date that is after the exam.
 */
export function startGrading(byId: (id: string) => Question | undefined) {
  questionById = byId
  const putRight = (p: Progress) => withinExam(regrade(p))
  if (putRight(disk.get()) !== disk.get()) mutate(putRight)
}

export const actions = {
  answer(q: Question, choice: Choice, confidence: Confidence | null, mode: Mode, marks?: Record<string, Mark>) {
    mutate((p) => applyAnswer(p, q, choice, confidence, mode, Date.now(), undefined, marks))
  },
  /** The student moved past a question without answering it: a decision worth counting. */
  skip(q: Question, mode: Mode) {
    mutate((p) => {
      const t = Date.now()
      return { ...p, attempts: [...p.attempts, { qid: q.id, t, choice: null, correct: null, confidence: null, mode, skipped: true }] }
    })
  },
  /**
   * The answer was looked at without answering ("Just show the answer", or a blank one looked through after a test).
   * The question comes back tomorrow, and if it was never answered, it no longer shows what the student knew.
   */
  see(q: Question) {
    if (!isScorable(q)) return
    const now = disk.get()
    const met = now.attempts.some((a) => a.qid === q.id && (a.seen || a.correct !== null))
    const state = now.q[q.id] ?? {}
    // looked at again, and it is coming back tomorrow already: nothing new
    if (met && state.srs && unknownSrs(state).srs === state.srs) return
    mutate((p) => applyUnknown(p, q, { mode: 'practice', seen: true }, Date.now()))
  },
  /** Tag the latest wrong answer to a question with the reason the student gives. */
  tagMistake(qid: string, why: WhyWrong | null) {
    mutate((p) => {
      let idx = -1
      for (let i = p.attempts.length - 1; i >= 0; i--) {
        if (p.attempts[i].qid === qid && p.attempts[i].correct === false) {
          idx = i
          break
        }
      }
      if (idx < 0) return p
      const attempts = [...p.attempts]
      const a = { ...attempts[idx], wu: Date.now() }
      if (why) a.why = why
      else delete a.why
      attempts[idx] = a
      return { ...p, attempts }
    })
  },
  setNote(qid: string, note: string) {
    mutate((p) => ({ ...p, q: patchQ(p.q, qid, { note: note.trim() ? note : undefined }) }))
  },
  toggleBookmark(qid: string) {
    mutate((p) => ({ ...p, q: patchQ(p.q, qid, { bookmarked: !p.q[qid]?.bookmarked }) }))
  },
  setFlag(qid: string, text: string | null) {
    mutate((p) => ({ ...p, q: patchQ(p.q, qid, { flag: text === null ? undefined : { text, t: Date.now() } }) }))
  },
  removeFromRevision(qid: string) {
    mutate((p) => ({ ...p, q: patchQ(p.q, qid, { srs: undefined }) }))
  },
  /**
   * The record of something that is not a question: a memory card ("c13-4", lib/cards.ts) or a chapter
   * ("ch13", lib/notes.ts). `change` gets the record as it is now and gives its new revision state.
   */
  changeRecord(id: string, change: (was: QState) => Pick<QState, 'srs' | 'mastered' | 'first'>) {
    mutate((p) => {
      const { first, ...revision } = change(p.q[id] ?? {})
      const q = patchQ(p.q, id, revision)
      const { first: _, ...rest } = q[id]
      return { ...p, q: { ...q, [id]: first === undefined ? rest : { ...rest, first } } }
    })
  },

  /** Start a full paper, or (with `test`) a timed test on the given questions. */
  startMock(paperKey: string, test?: Pick<MockSession, 'ids' | 'title' | 'durationMs'>): MockSession {
    const mock: MockSession = {
      id: `${paperKey}-${Date.now().toString(36)}`,
      paperKey,
      startedAt: Date.now(),
      durationMs: MOCK_DURATION_MS,
      ...(test ?? {}),
      answers: {},
      confidence: {},
      review: {},
      cursor: 0,
    }
    mock.u = mock.startedAt
    mutate((p) => ({ ...p, mocks: [...p.mocks, mock] }))
    return mock
  },
  updateMock(id: string, fn: (m: MockSession) => MockSession) {
    mutate((p) => ({ ...p, mocks: p.mocks.map((m) => (m.id === id && !m.submittedAt ? { ...fn(m), u: Math.max(Date.now(), (m.u ?? 0) + 1) } : m)) }))
  },
  /**
   * Close the mock and log every answered question as an attempt. A mock that ran out of time while
   * closed is filed at its end time; answers given elsewhere since then stay the latest result, and
   * do not have their revision step overwritten by the older mock answer. `at` is the time by the test's own
   * clock, which a change of the computer's clock does not move back.
   */
  submitMock(id: string, questions: Question[], at: number = Date.now()) {
    mutate((p) => fileMock(p, id, questions, at, true))
  },
  /** Take a test away with all it did: its answers, and what they changed in revision. */
  deleteMock(id: string) {
    mutate((p) => {
      const attempts = p.attempts.filter((a) => a.mockId !== id)
      let q = p.q
      for (const qid of new Set(p.attempts.filter((a) => a.mockId === id).map((a) => a.qid))) {
        q = patchQ(q, qid, replaySrs(attempts.filter((a) => a.qid === qid), examDay(p.settings)))
      }
      return { ...p, mocks: p.mocks.filter((m) => m.id !== id), attempts, q, deletedMocks: [...new Set([...(p.deletedMocks ?? []), id])] }
    })
  },

  setSettings(patch: Partial<Settings>) {
    mutate((p) => {
      const next = { ...p, settings: { ...p.settings, ...patch }, settingsAt: Date.now() }
      // another day for the exam: the revision that is planned follows it
      return examDay(next.settings) === examDay(p.settings) ? next : withinExam(next, true)
    })
  },

  /**
   * Bring in a backup. 'replace' swaps everything for the file; 'merge' adds the file's work to what is
   * here (the way to combine phone and laptop). Either way the progress is first kept for one Undo.
   * Resolves to whether that undo copy could be kept (not in a browser without IndexedDB).
   */
  importProgress(incoming: Progress, how: 'replace' | 'merge'): Promise<boolean> {
    return changeWithUndo('import', (p) =>
      how === 'merge'
        ? // a test in the file whose time is over is filed first, as its own device would have on opening
          { ...mergeProgress(p, closeExpiredMocks(incoming), { ignoreEpoch: true }), epoch: p.epoch }
        : { ...incoming, epoch: Date.now(), deletedMocks: undefined },
    )
  },
  /**
   * Put the progress back to how it was just before the last import or reset. Refuses (false) if anything
   * has been done since, so it can never throw work away. A setting changed since then is kept as it is now.
   */
  undoImport(): Promise<boolean> {
    return inTurn(async () => {
        const s = await readUndo()
      if (!s) return false
      // checked here, with no pause before the restore: another tab may have done something since the
      // button was shown
      if (lapsed(s)) {
        await forgetUndoCopy()
        return false
      }
      const now = disk.get()
      const settings = now.settingsAt !== s.settingsAt ? { settings: now.settings, settingsAt: now.settingsAt } : {}
      mutate(() => closeExpiredMocks({ ...s.progress, epoch: Date.now(), ...settings }))
      saveIdb()
      await forgetUndoCopy()
      return true
    })
  },
  /**
   * Delete all answers and per-question records (settings stay), keeping them for one Undo.
   * Resolves to whether that undo copy could be kept.
   */
  resetAll(): Promise<boolean> {
    return changeWithUndo('reset', (p) => ({ ...emptyProgress(), settings: p.settings, settingsAt: p.settingsAt, epoch: Date.now() }))
  },
}

/** The raw saved data, for the "download my data" escape hatch when something has gone wrong. */
export function rawSavedData(): string {
  // when localStorage is full its copy is out of date; what this tab holds is newer
  if (storageHealth().localFailed) return JSON.stringify(disk.get())
  try {
    return localStorage.getItem(KEY) ?? JSON.stringify(disk.get())
  } catch {
    return JSON.stringify(disk.get())
  }
}

export interface QSummary {
  attempts: number
  /** the first scored answer to this question: the honest measure of what you knew */
  first: Attempt
  last: Attempt
  /** latest result: what is still to fix */
  status: QStatus
  /** whether the first answer was right, given without having been shown the answer before */
  firstCorrect: boolean
  /** the answer had been shown before the first one was given: that one says nothing about guessing or sureness */
  seenFirst: boolean
}

let summaryFor: Attempt[] | undefined
let summaryCache = new Map<string, QSummary>()
let shownCache = new Map<string, number>()

/**
 * First and latest result, and attempt count, per question. Cached until attempts change.
 */
export function summarize(p: Progress): Map<string, QSummary> {
  if (summaryFor === p.attempts) return summaryCache
  const m = new Map<string, QSummary>()
  const shown = new Map<string, number>()
  for (const a of p.attempts) {
    if (a.seen && !m.has(a.qid) && !shown.has(a.qid)) shown.set(a.qid, a.t)
    if (a.correct === null) continue
    const prev = m.get(a.qid)
    const seenFirst = prev ? prev.seenFirst : shown.has(a.qid)
    m.set(a.qid, {
      attempts: (prev?.attempts ?? 0) + 1,
      first: prev?.first ?? a,
      last: a,
      status: a.correct ? 'correct' : 'wrong',
      firstCorrect: prev ? prev.firstCorrect : a.correct && !seenFirst,
      seenFirst,
    })
  }
  for (const id of m.keys()) shown.delete(id)
  summaryFor = p.attempts
  summaryCache = m
  shownCache = shown
  return m
}

/** Questions whose answer was shown but which were never answered, with when: not answered, and not fresh either. */
export function shownOnly(p: Progress): Map<string, number> {
  summarize(p)
  return shownCache
}

export function statusOf(p: Progress, qid: string): QStatus {
  return summarize(p).get(qid)?.status ?? 'unattempted'
}
