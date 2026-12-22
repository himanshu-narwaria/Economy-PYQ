import type { Progress, Question } from '../types'
import { newestFirst, type BankIndex } from './bank'
import { dueQuestions } from './filters'
import { isScorable } from './scoring'
import { dayNumber } from './srs'
import { shownOnly, summarize } from './store'

export const DEFAULT_GOAL = 20
export const GOAL_CHOICES = [10, 20, 30, 50]
/**
 * New questions in a day's set while revision is behind. Each new question costs about four or five
 * revision answers over the following weeks, so when the queue grows the set slows down on new
 * questions instead of letting mistakes wait for weeks; it never stops them completely.
 */
const MIN_FRESH = 5
const MIN_FRESH_BEHIND = 2
/** revision counts as "behind" once more than this many days of it are waiting */
const BEHIND_DAYS = 2

/** How a day's set of `goal` questions divides between revision and new questions when `due` are waiting. */
export function setShape(goal: number, due: number): { behind: boolean; revision: number; fresh: number } {
  const floor = Math.min(MIN_FRESH, Math.ceil(goal / 2))
  const pace = Math.max(1, goal - floor)
  const behind = due > pace * BEHIND_DAYS
  const minFresh = behind ? Math.min(MIN_FRESH_BEHIND, floor) : floor
  const revision = Math.min(due, Math.max(0, goal - minFresh))
  return { behind, revision, fresh: goal - revision }
}

/** Answers given on each local day (every answer counts, including revision). */
export function activityByDay(progress: Progress): Map<number, number> {
  const m = new Map<number, number>()
  for (const a of progress.attempts) {
    if (!a.choice) continue
    const d = dayNumber(a.t)
    m.set(d, (m.get(d) ?? 0) + 1)
  }
  return m
}

export interface Streak {
  /** consecutive days with at least one answer, ending today or yesterday */
  current: number
  best: number
  today: number
  /** true when nothing has been answered today yet, so the streak ends tonight unless you practise */
  atRisk: boolean
}

export function streak(progress: Progress, today: number = dayNumber()): Streak {
  const days = activityByDay(progress)
  const doneToday = days.get(today) ?? 0
  let current = 0
  for (let d = doneToday ? today : today - 1; days.has(d); d--) current++
  let best = 0
  let run = 0
  let prev = NaN
  for (const d of [...days.keys()].sort((a, b) => a - b)) {
    run = d === prev + 1 ? run + 1 : 1
    best = Math.max(best, run)
    prev = d
  }
  return { current, best, today: doneToday, atRisk: current > 0 && doneToday === 0 }
}

export interface Mission {
  due: Question[]
  fresh: Question[]
  /** every question due for revision today, of which `due` is the part in today's set */
  backlog: number
  /** more than two days of revision are waiting */
  behind: boolean
  /** how many of `fresh` are mixed in from other chapters (the rest are from `focus`) */
  mixed: number
  /** the chapter most of the new questions come from */
  focus: { subject: string; topic: string } | null
  /** why this chapter was picked */
  reason: string
}

/** Share of the day's new questions taken from the focus chapter; the rest come mixed from chapters already started. */
const FOCUS_SHARE = 2 / 3

/**
 * What to do today: revision that is due, then new questions.
 *
 * New questions: two thirds from the chapter where practice pays most (asked often by UPSC, largely
 * untouched by you, weighted up where your first-try accuracy is well below your own average), one third
 * mixed from other chapters you have started, so the set is not one chapter for days on end. Mixing trains
 * telling topics apart, as the exam paper demands.
 */
export function buildMission(bank: BankIndex, progress: Progress, goal: number = DEFAULT_GOAL, today: number = dayNumber()): Mission {
  // revision first, up to all but a few places; new questions fill the rest
  const dueAll = dueQuestions(bank.questions, progress, today)
  const shape = setShape(goal, dueAll.length)
  const summary = summarize(progress)
  // a question whose answer was only shown still has to be answered one day, after the ones never seen
  const shown = shownOnly(progress)
  const unseenFirst = (a: Question, b: Question) => Number(shown.has(a.id)) - Number(shown.has(b.id)) || newestFirst(a, b)
  let due = dueAll.slice(0, shape.revision)
  const want = goal - due.length

  interface Bucket {
    subject: string
    topic: string
    fresh: Question[]
    attempted: number
    correct: number
  }
  const buckets = new Map<string, Bucket>()
  let attemptedAll = 0
  let correctAll = 0
  for (const q of bank.questions) {
    if (!isScorable(q)) continue
    const key = q.subject + '/' + q.topic
    let b = buckets.get(key)
    if (!b) buckets.set(key, (b = { subject: q.subject, topic: q.topic, fresh: [], attempted: 0, correct: 0 }))
    const s = summary.get(q.id)
    if (!s) b.fresh.push(q)
    else {
      b.attempted++
      attemptedAll++
      // judged on the first try: retrying right after reading the explanation does not make a chapter strong
      if (s.firstCorrect) {
        b.correct++
        correctAll++
      }
    }
  }
  // weak means well below YOUR average: at 50% overall, a flat "below 50%" would flag half the chapters
  const average = attemptedAll >= 20 ? correctAll / attemptedAll : null
  const isWeak = (b: Bucket) => average !== null && b.attempted >= 4 && b.correct / b.attempted < average - 0.1

  const scored = [...buckets.values()]
    .filter((b) => b.fresh.length > 0)
    .map((b) => {
      const weak = isWeak(b)
      const score = (bank.heat(b.subject, b.topic) + 1) * Math.min(b.fresh.length, 10) * (weak ? 1.5 : 1)
      return { b, weak, score, asked: bank.topicCount(b.subject, b.topic) }
    })
    // equal scores go to the chapter UPSC has asked more often, then to the one that comes first in the book
    .sort((x, y) => y.score - x.score || y.asked - x.asked || x.b.topic.localeCompare(y.b.topic, 'en', { numeric: true }))

  const fresh: Question[] = []
  const top = scored[0]
  if (top) fresh.push(...[...top.b.fresh].sort(unseenFirst).slice(0, Math.ceil(want * FOCUS_SHARE)))
  const fromFocus = fresh.length
  // the rest mixed: one at a time from each chapter already started, best-scoring first
  const queues = scored
    .slice(1)
    .filter((x) => x.b.attempted > 0)
    .map((x) => [...x.b.fresh].sort(unseenFirst))
  for (let round = 0; fresh.length < want && queues.some((qq) => qq.length > round); round++) {
    for (const qq of queues) {
      if (fresh.length >= want) break
      if (qq[round]) fresh.push(qq[round])
    }
  }
  const mixed = fresh.length - fromFocus
  // early on, few chapters are started: fill from the next chapters in order
  const have = new Set(fresh.map((q) => q.id))
  for (const { b } of scored) {
    if (fresh.length >= want) break
    for (const q of [...b.fresh].sort(unseenFirst)) {
      if (fresh.length >= want) break
      if (!have.has(q.id)) {
        fresh.push(q)
        have.add(q.id)
      }
    }
  }
  // nothing new left to offer: the rest of the day goes to revision
  if (fresh.length < want) due = dueAll.slice(0, goal - fresh.length)

  let reason = ''
  if (top) {
    const { b, asked, weak } = top
    const history = asked ? `UPSC has asked it ${asked} time${asked === 1 ? '' : 's'} since ${bank.yearsAsc[0]}` : `UPSC has not asked it since ${bank.yearsAsc[0]}`
    reason =
      weak && average !== null
        ? `You get ${Math.round((b.correct / b.attempted) * 100)}% here on the first try, against ${Math.round(average * 100)}% overall. ${history}.`
        : `${history}; you have ${b.fresh.length} left to try.`
  }
  return {
    due,
    fresh,
    mixed,
    backlog: dueAll.length,
    behind: shape.behind,
    focus: top ? { subject: top.b.subject, topic: top.b.topic } : null,
    reason,
  }
}

function shuffle<T>(list: T[]): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** A short random set of questions never tried nor shown; when too few are left, all of those and some others. */
export function quickSet(questions: Question[], progress: Progress, size = 10): Question[] {
  const summary = summarize(progress)
  const shown = shownOnly(progress)
  const pool = shuffle(questions.filter(isScorable))
  const met = (q: Question) => (summary.has(q.id) ? 2 : shown.has(q.id) ? 1 : 0)
  return shuffle(pool.sort((a, b) => met(a) - met(b)).slice(0, size))
}

export function greeting(now: Date = new Date()): string {
  const h = now.getHours()
  return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}
