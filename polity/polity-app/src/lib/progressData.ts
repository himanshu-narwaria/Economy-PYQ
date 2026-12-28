import type { Attempt, Choice, Confidence, Mark, MockSession, Mode, Progress, QPart, QState, Settings, WhyWrong } from '../types'
import { examDay, INTERVALS, movesRevision, parseDay, replaySrs, stepsOf } from './srs'

/**
 * Pure helpers for the saved progress: cleaning untrusted data (storage, imported files) and merging
 * two copies (two open tabs, or a backup from another device). No browser APIs here, so all of it is
 * unit-tested.
 */

export function emptyProgress(): Progress {
  return { version: 1, attempts: [], q: {}, mocks: [], settings: {} }
}

const CHOICES = new Set(['a', 'b', 'c', 'd'])
const CONFIDENCES = new Set(['sure', 'fair', 'guess'])
const MODES = new Set(['practice', 'mock', 'revision'])
const WHYS = new Set(['unknown', 'confused', 'misread', 'overthought', 'slip'])

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)

function cleanAttempt(v: unknown): Attempt | null {
  if (!isObj(v)) return null
  const qid = str(v.qid)
  const t = num(v.t)
  if (!qid || t === undefined) return null
  const a: Attempt = {
    qid,
    t,
    choice: CHOICES.has(v.choice as string) ? (v.choice as Choice) : null,
    correct: typeof v.correct === 'boolean' ? v.correct : null,
    confidence: CONFIDENCES.has(v.confidence as string) ? (v.confidence as Confidence) : null,
    mode: MODES.has(v.mode as string) ? (v.mode as Mode) : 'practice',
  }
  const mockId = str(v.mockId)
  if (mockId) a.mockId = mockId
  if (isObj(v.marks)) {
    const marks: Record<string, Mark> = {}
    for (const [k, m] of Object.entries(v.marks)) if (m === 't' || m === 'f') marks[k] = m
    if (Object.keys(marks).length) a.marks = marks
  }
  if (v.skipped === true) a.skipped = true
  if (v.seen === true && a.choice === null) a.seen = true
  if (v.blank === true && a.choice === null) a.blank = true
  if (typeof v.why === 'string' && WHYS.has(v.why)) a.why = v.why as WhyWrong
  if (num(v.wu) !== undefined) a.wu = v.wu as number
  return a
}

/** Day numbers outside 1 January 2020 to about the year 2500 are not days this app can have set. */
const MIN_DAY = 18_262
const MAX_DAY = 200_000

/**
 * A revision date made safe. A date that is not a real day (a damaged file) becomes "due now". With `pull`,
 * a date is also never later than one full step from today: a question cannot be due later than that unless
 * the device's clock was ahead when it was answered, and it must still come back.
 */
export function cleanDue(due: number, box: number, today?: number, pull = false, steps: number[] = INTERVALS): number {
  let d = Math.floor(due)
  if (d < MIN_DAY || d > MAX_DAY) d = today ?? MIN_DAY
  if (pull && today !== undefined) d = Math.min(d, today + steps[box])
  return d
}

/**
 * Whether the device's clock can be taken as right for pulling revision dates back to today: only when
 * most answers are dated before today. If most are dated after it, the clock has more likely been set back
 * (a laptop whose clock battery died starts in some past year), and pulling every date back to that "today"
 * would bring the whole revision queue due at once.
 */
export function clockLooksRight(attempts: { t: number }[], today?: number): boolean {
  if (today === undefined) return false
  const limit = (today + 2) * 86_400_000
  let after = 0
  for (const a of attempts) if (a.t > limit) after++
  return after * 2 < attempts.length
}

function cleanQState(v: unknown, today?: number, pull = false, steps: number[] = INTERVALS): QState | null {
  if (!isObj(v)) return null
  const s: QState = {}
  if (str(v.note)?.trim()) s.note = v.note as string
  if (v.bookmarked === true) s.bookmarked = true
  if (isObj(v.flag) && str(v.flag.text) !== undefined) s.flag = { text: v.flag.text as string, t: num(v.flag.t) ?? 0 }
  if (isObj(v.srs) && num(v.srs.box) !== undefined && num(v.srs.due) !== undefined) {
    // questions once had five steps: one saved on a step that is gone stands on the last, and keeps its date
    const box = Math.max(0, Math.min(steps.length - 1, Math.floor(v.srs.box as number)))
    s.srs = { box, due: cleanDue(v.srs.due as number, box, today, pull, steps) }
    if (v.srs.hot === true) s.srs.hot = true
  }
  if (v.mastered === true) s.mastered = true
  if (num(v.first) !== undefined) s.first = v.first as number
  if (num(v.u) !== undefined) s.u = v.u as number
  if (isObj(v.at)) {
    const at: QState['at'] = {}
    for (const part of Q_PARTS) if (num(v.at[part]) !== undefined) at[part] = v.at[part] as number
    if (Object.keys(at).length) s.at = at
  }
  return s
}

// ---------------------------------------------------------------- the parts of a question's record

export const Q_PARTS: QPart[] = ['note', 'bookmarked', 'flag', 'srs']

/** When a part of a record last changed; -1 when nothing is known of it. */
export function partStamp(s: QState | undefined, part: QPart): number {
  if (!s) return -1
  const own = s.at?.[part]
  if (own !== undefined) return own
  // a record from before the parts had their own stamps: `u` stands for what it holds. A note that is not
  // there may have been removed or may never have been written; not knowing which, it does not remove one.
  if (part === 'srs') return s.at ? -1 : (s.u ?? 0)
  return s[part] === undefined ? -1 : (s.u ?? 0)
}

const sameRevision = (x: QState, y: QState) =>
  x.srs?.box === y.srs?.box && x.srs?.due === y.srs?.due && !!x.srs?.hot === !!y.srs?.hot && !!x.mastered === !!y.mastered

/**
 * Two copies of one question's record as one, each part from the copy that changed it last. `revision` says how
 * to settle two different revision states. With `joinNotes` (a backup is being merged in) two different notes
 * are both kept, one under the other.
 */
function mergeRecord(x: QState, y: QState, revision: () => Pick<QState, 'srs' | 'mastered'>, joinNotes: boolean): QState {
  const out: QState = {}
  const stamps: Partial<Record<QPart, number>> = {}
  const newer = (part: QPart) => (partStamp(y, part) >= partStamp(x, part) ? y : x)
  for (const part of Q_PARTS) stamps[part] = Math.max(partStamp(x, part), partStamp(y, part))

  const from = newer('note')
  if (from.note !== undefined) out.note = from.note
  const other = (from === y ? x : y).note
  if (joinNotes && from.note !== undefined && other !== undefined && !from.note.includes(other.trim())) {
    out.note = other.includes(from.note.trim()) ? other : `${from.note.trimEnd()}\n\n${other}`
    // newer than both, so that other open tabs take it
    stamps.note = stamps.note! + 1
  }
  if (newer('bookmarked').bookmarked) out.bookmarked = true
  const flag = newer('flag').flag
  if (flag) out.flag = flag
  const { srs, mastered } = sameRevision(x, y) ? y : revision()
  if (srs) out.srs = srs
  if (mastered) out.mastered = true
  const first = Math.min(x.first ?? Infinity, y.first ?? Infinity)
  if (first !== Infinity) out.first = first
  if (x.u !== undefined || y.u !== undefined) out.u = Math.max(x.u ?? 0, y.u ?? 0)

  // only the stamps that `u` does not already say
  const at: QState['at'] = {}
  if (x.at || y.at || Q_PARTS.some((part) => partStamp(out, part) !== stamps[part])) {
    for (const part of Q_PARTS) if (stamps[part]! >= 0) at[part] = stamps[part]
  }
  if (Object.keys(at).length) out.at = at
  return out
}

function cleanChoiceMap<T extends string>(v: unknown, allowed: Set<string>): Record<string, T> {
  const out: Record<string, T> = {}
  if (!isObj(v)) return out
  for (const [k, x] of Object.entries(v)) if (typeof x === 'string' && allowed.has(x)) out[k] = x as T
  return out
}

function cleanMock(v: unknown): MockSession | null {
  if (!isObj(v)) return null
  const id = str(v.id)
  const paperKey = str(v.paperKey)
  const startedAt = num(v.startedAt)
  if (!id || !paperKey || startedAt === undefined) return null
  const review: Record<string, boolean> = {}
  if (isObj(v.review)) for (const [k, x] of Object.entries(v.review)) if (x === true) review[k] = true
  const m: MockSession = {
    id,
    paperKey,
    startedAt,
    durationMs: num(v.durationMs) ?? 2 * 60 * 60 * 1000,
    answers: cleanChoiceMap<Choice>(v.answers, CHOICES),
    confidence: cleanChoiceMap<Confidence>(v.confidence, CONFIDENCES),
    review,
    cursor: Math.max(0, Math.floor(num(v.cursor) ?? 0)),
  }
  if (isObj(v.timeOn)) {
    const timeOn: Record<string, number> = {}
    for (const [k, x] of Object.entries(v.timeOn)) if (num(x) !== undefined && (x as number) >= 0) timeOn[k] = x as number
    m.timeOn = timeOn
  }
  if (isObj(v.marks)) {
    const marks: Record<string, Record<string, Mark>> = {}
    for (const [qid, mm] of Object.entries(v.marks)) {
      if (!isObj(mm)) continue
      const one: Record<string, Mark> = {}
      for (const [k, x] of Object.entries(mm)) if (x === 't' || x === 'f') one[k] = x
      if (Object.keys(one).length) marks[qid] = one
    }
    m.marks = marks
  }
  const submittedAt = num(v.submittedAt)
  if (submittedAt !== undefined) m.submittedAt = submittedAt
  if (num(v.u) !== undefined) m.u = v.u as number
  if (Array.isArray(v.ids)) m.ids = v.ids.filter((x): x is string => typeof x === 'string')
  if (str(v.title)) m.title = v.title as string
  return m
}

function cleanSettings(v: unknown): Settings {
  const s: Settings = {}
  if (!isObj(v)) return s
  if (num(v.dailyGoal)) s.dailyGoal = Math.max(1, Math.min(500, Math.floor(v.dailyGoal as number)))
  if (typeof v.recall === 'boolean') s.recall = v.recall
  if (typeof v.recallRevision === 'boolean') s.recallRevision = v.recallRevision
  if (typeof v.shortcuts === 'boolean') s.shortcuts = v.shortcuts
  if (parseDay(v.examDate) !== undefined) s.examDate = v.examDate as string
  if (num(v.lastBackup) !== undefined) s.lastBackup = v.lastBackup as number
  return s
}

export interface CleanReport {
  /** records dropped because they were damaged */
  dropped: number
}

/**
 * Accepts anything and returns a fully usable Progress, or null if it is not a progress file at all.
 * Damaged records are dropped one by one instead of rejecting the whole file, and nothing that comes
 * out of here can make a screen crash. Pass today's day number (the stores do) to also pull back revision
 * dates set while the device's clock was far ahead: see cleanDue and clockLooksRight.
 */
export function cleanProgress(data: unknown, report: CleanReport = { dropped: 0 }, today?: number): Progress | null {
  if (!isObj(data) || data.version !== 1 || !Array.isArray(data.attempts) || !isObj(data.q)) return null
  const attempts: Attempt[] = []
  for (const a of data.attempts) {
    const c = cleanAttempt(a)
    if (c) attempts.push(c)
    else report.dropped++
  }
  attempts.sort((x, y) => x.t - y.t)
  const pull = clockLooksRight(attempts, today)
  const q: Record<string, QState> = {}
  for (const [k, v] of Object.entries(data.q)) {
    const c = cleanQState(v, today, pull, stepsOf(k))
    if (c) q[k] = c
    else report.dropped++
  }
  const mocks: MockSession[] = []
  for (const m of Array.isArray(data.mocks) ? data.mocks : []) {
    const c = cleanMock(m)
    if (c) mocks.push(c)
    else report.dropped++
  }
  const out: Progress = {
    version: 1,
    attempts,
    q,
    mocks,
    savedAt: num(data.savedAt) ?? 0,
    settings: cleanSettings(data.settings),
  }
  if (num(data.settingsAt) !== undefined) out.settingsAt = data.settingsAt as number
  if (num(data.epoch) !== undefined) out.epoch = data.epoch as number
  if (Array.isArray(data.deletedMocks)) out.deletedMocks = data.deletedMocks.filter((x): x is string => typeof x === 'string')
  return out
}

const attemptKey = (a: Attempt) => `${a.qid}|${a.t}|${a.mode}|${a.mockId ?? ''}`

function mergeMock(x: MockSession, y: MockSession): MockSession {
  if (x.submittedAt && !y.submittedAt) return x
  if (y.submittedAt && !x.submittedAt) return y
  // both running or both submitted: the copy changed last wins, so a cleared or changed answer stays
  // cleared or changed. Copies saved before mocks carried a stamp fall back to "more recorded work".
  const size = (m: MockSession) => Object.keys(m.answers).length + Object.keys(m.review).length + m.cursor / 1000
  const pick = x.u !== undefined || y.u !== undefined ? ((y.u ?? 0) > (x.u ?? 0) ? y : x) : size(y) > size(x) ? y : x
  if (!x.timeOn && !y.timeOn) return pick
  const timeOn: Record<string, number> = { ...(x.timeOn ?? {}) }
  for (const [k, v] of Object.entries(y.timeOn ?? {})) timeOn[k] = Math.max(timeOn[k] ?? 0, v)
  return { ...pick, timeOn }
}

/**
 * Combine two copies of progress without losing work from either.
 * - Different epochs (one side was reset or replaced by an import): the later epoch wins outright.
 * - Same epoch: answers are a union, each part of a question's record (note, bookmark, flag, revision) comes
 *   from the copy that changed it last, mocks are a union minus deleted ones, and the newer settings win.
 * - A question answered in both copies, each without the other's answer: its revision state is worked out
 *   again from all the answers.
 * Used when another tab has saved, when loading the two stored copies, and for "Import and merge".
 */
export function mergeProgress(a: Progress, b: Progress, opts: { ignoreEpoch?: boolean } = {}): Progress {
  if (!opts.ignoreEpoch && (a.epoch ?? 0) !== (b.epoch ?? 0)) return (a.epoch ?? 0) > (b.epoch ?? 0) ? a : b

  const deleted = new Set([...(a.deletedMocks ?? []), ...(b.deletedMocks ?? [])])

  const mocks = new Map<string, MockSession>()
  for (const m of [...a.mocks, ...b.mocks]) {
    if (deleted.has(m.id)) continue
    const cur = mocks.get(m.id)
    mocks.set(m.id, cur ? mergeMock(cur, m) : m)
  }

  const byKey = new Map<string, Attempt>()
  for (const x of [...a.attempts, ...b.attempts]) {
    if (x.mockId && deleted.has(x.mockId)) continue
    const k = attemptKey(x)
    const cur = byKey.get(k)
    if (!cur) {
      byKey.set(k, x)
      continue
    }
    // the same answer in both copies: keep the marks either one has, and the reason set or cleared last
    const whyFrom = (x.wu ?? 0) > (cur.wu ?? 0) ? x : (cur.wu ?? 0) > (x.wu ?? 0) ? cur : cur.why ? cur : x
    // One mock filed in two places from two copies of it (each device files a mock whose time ran out), with
    // this answer changed in between: the choice held by the copy of the mock that won above is the one that
    // counts, so the mock's score and the answer log agree. (An answer taken back there is a blank: null.)
    const test = x.mockId ? mocks.get(x.mockId) : undefined
    const held = test ? (test.answers[x.qid] ?? null) : undefined
    const [base, other] = held !== undefined && x.choice === held && cur.choice !== held ? [x, cur] : [cur, x]
    byKey.set(k, { ...other, ...base, blank: base.blank, why: whyFrom.why, wu: whyFrom.wu, marks: base.marks ?? other.marks })
  }
  const attempts = [...byKey.values()].sort((x, y) => x.t - y.t)
  for (const x of attempts) {
    if (x.why === undefined) delete x.why
    if (x.wu === undefined) delete x.wu
    if (x.marks === undefined) delete x.marks
    if (x.blank === undefined) delete x.blank
  }

  const newerSettings = (b.settingsAt ?? 0) > (a.settingsAt ?? 0) ? b : a

  // What each copy holds of a question's answers (and blanks), counted only if two revision states differ. A copy
  // that still has answers of a deleted test does not count as complete: those moved its revision state too.
  const answersOf = (list: Attempt[]) => {
    const m = new Map<string, Attempt[]>()
    for (const x of list) if (movesRevision(x)) m.set(x.qid, [...(m.get(x.qid) ?? []), x])
    return m
  }
  let known: { a: Map<string, Attempt[]>; b: Map<string, Attempt[]>; all: Map<string, Attempt[]> } | undefined
  const settle = (id: string, x: QState, y: QState): Pick<QState, 'srs' | 'mastered'> => {
    known ??= { a: answersOf(a.attempts), b: answersOf(b.attempts), all: answersOf(attempts) }
    const all = known.all.get(id) ?? []
    const complete = (own: Attempt[] = []) => own.length === all.length && !own.some((o) => o.mockId && deleted.has(o.mockId))
    const inA = complete(known.a.get(id))
    const inB = complete(known.b.get(id))
    if (inA && inB) return partStamp(y, 'srs') >= partStamp(x, 'srs') ? y : x
    return inA ? x : inB ? y : replaySrs(all, examDay(newerSettings.settings))
  }
  const q: Record<string, QState> = { ...a.q }
  for (const [k, v] of Object.entries(b.q)) {
    const cur = q[k]
    q[k] = cur ? mergeRecord(cur, v, () => settle(k, cur, v), !!opts.ignoreEpoch) : v
  }

  const out: Progress = {
    version: 1,
    attempts,
    q,
    mocks: [...mocks.values()].sort((x, y) => x.startedAt - y.startedAt),
    savedAt: Math.max(a.savedAt ?? 0, b.savedAt ?? 0),
    settings: { ...newerSettings.settings },
    settingsAt: newerSettings.settingsAt,
    epoch: Math.max(a.epoch ?? 0, b.epoch ?? 0) || undefined,
  }
  if (deleted.size) out.deletedMocks = [...deleted]
  return out
}

/** How many answers a copy holds: skips and questions that were only looked at are not answers. */
export const answerCount = (p: Progress): number => p.attempts.filter((x) => x.choice).length

/** Everything in the copy that is not also in the base: how much an import or merge brings in. */
export function countNew(base: Progress, incoming: Progress): { attempts: number; mocks: number } {
  const have = new Set(base.attempts.map(attemptKey))
  const mocks = new Set(base.mocks.map((m) => m.id))
  return {
    attempts: incoming.attempts.filter((x) => x.choice && !have.has(attemptKey(x))).length,
    mocks: incoming.mocks.filter((m) => !mocks.has(m.id)).length,
  }
}

// ---------------------------------------------------------------- comparing two copies

/**
 * Adds up records into a short print that does not depend on their order or on the order of their keys.
 * Two copies with the same print hold the same records (two 32-bit sums: a chance match is not a concern).
 */
export function printer(): { add(...fields: unknown[]): void; done(): string } {
  let a = 0
  let b = 0
  let n = 0
  return {
    add(...fields) {
      const s = JSON.stringify(fields)
      let x = 0x811c9dc5
      let y = 0x9747b28c
      for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i)
        x = Math.imul(x ^ c, 0x01000193)
        y = Math.imul(y ^ c, 0x5bd1e995)
      }
      a = (a + (x >>> 0)) >>> 0
      b = (b + (y >>> 0)) >>> 0
      n++
    },
    done: () => `${n}.${a.toString(36)}.${b.toString(36)}`,
  }
}

/** A map as sorted pairs, leaving out what cleaning would drop, so the same content always prints the same. */
function pairs<T>(o: Record<string, T> | undefined, keep: (v: T) => boolean = () => true): [string, T][] {
  return Object.keys(o ?? {})
    .sort()
    .filter((k) => keep(o![k]))
    .map((k) => [k, o![k]])
}

/**
 * A print of all the work in a copy: answers, question records (notes, bookmarks, flags, revision) and tests. Settings and the save stamps are left out. Used to tell whether anything at all has been
 * done since an import or reset, without trusting the device's clock.
 */
export function workPrint(p: Progress): string {
  const out = printer()
  for (const a of p.attempts) {
    out.add('a', a.qid, a.t, a.mode, a.mockId ?? '', a.choice, a.correct, a.confidence, !!a.skipped, a.why ?? '', a.wu ?? 0, pairs(a.marks))
    // on its own, so that a copy without any prints as it did before these were kept: an undo saved then still fits
    if (a.seen) out.add('seen', a.qid, a.t)
    if (a.blank) out.add('blank', a.qid, a.t)
  }
  for (const [id, s] of Object.entries(p.q)) {
    // a chapter that was only looked at is no work: opening one must not take the offer of an undo away
    if (id.startsWith('ch') && !s.mastered) continue
    const srs = s.srs ? [s.srs.box, s.srs.due, !!s.srs.hot] : null
    out.add('q', id, s.u ?? 0, s.note ?? '', !!s.bookmarked, s.flag ? [s.flag.text, s.flag.t] : null, srs, !!s.mastered)
  }
  for (const m of p.mocks) {
    const marks = pairs(m.marks, (v) => Object.keys(v).length > 0).map(([k, v]) => [k, pairs(v)])
    out.add(
      'm',
      [m.id, m.paperKey, m.ids ?? null, m.title ?? '', m.startedAt, m.durationMs, m.cursor, m.u ?? 0, m.submittedAt ?? 0],
      pairs(m.answers),
      pairs(m.confidence),
      pairs(m.review, (v) => v === true).map(([k]) => k),
      marks,
      pairs(m.timeOn),
    )
  }
  for (const id of new Set(p.deletedMocks ?? [])) out.add('x', id)
  return out.done()
}

/**
 * Whether `mine` holds anything `theirs` lacks: a record that is missing there or strictly newer here.
 * (Two versions of a record with the same stamp count as the same, so two tabs can never keep answering
 * each other.) Used to decide whether a tab must save again after folding in another tab's save.
 */
export function hasMore(mine: Progress, theirs: Progress): boolean {
  const em = mine.epoch ?? 0
  const et = theirs.epoch ?? 0
  if (em !== et) return em > et
  if ((mine.settingsAt ?? 0) > (theirs.settingsAt ?? 0)) return true

  const gone = new Set(theirs.deletedMocks ?? [])
  for (const id of mine.deletedMocks ?? []) if (!gone.has(id)) return true

  for (const [id, s] of Object.entries(mine.q)) {
    const o = theirs.q[id]
    if (!o || Q_PARTS.some((part) => partStamp(s, part) > partStamp(o, part))) return true
  }

  const mocks = new Map(theirs.mocks.map((m) => [m.id, m]))
  const size = (m: MockSession) => Object.keys(m.answers).length + Object.keys(m.review).length + m.cursor / 1000
  for (const m of mine.mocks) {
    if (gone.has(m.id)) continue
    const o = mocks.get(m.id)
    if (!o) return true
    if (!!m.submittedAt !== !!o.submittedAt) {
      if (m.submittedAt) return true
      continue
    }
    if (m.u !== undefined || o.u !== undefined ? (m.u ?? 0) > (o.u ?? 0) : size(m) > size(o)) return true
    for (const [k, v] of Object.entries(m.timeOn ?? {})) if (v > (o.timeOn?.[k] ?? 0)) return true
  }

  const answers = new Map(theirs.attempts.map((a) => [attemptKey(a), a]))
  for (const a of mine.attempts) {
    if (a.mockId && gone.has(a.mockId)) continue
    const o = answers.get(attemptKey(a))
    if (!o || (a.wu ?? 0) > (o.wu ?? 0) || (a.marks && !o.marks)) return true
  }
  return false
}
