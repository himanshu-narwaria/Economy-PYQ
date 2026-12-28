import type { Progress, Question } from '../types'
import { isExtra, isKept, type BankIndex } from './bank'
import { isScorable } from './scoring'
import { dayNumber, dayToDate, examDay, SWEEP_DAYS } from './srs'
import { summarize } from './store'

/**
 * The plan up to the exam. First every question of the first round once (the first pass), done about six weeks before the
 * exam; then revision and tests; and in the last three weeks everything that was ever wrong.
 *
 * The extra questions (isExtra in lib/bank.ts) are no part of it: they have no pace and no day by which they should be done.
 */
export const FIRST_PASS_ENDS = 43
/** The last days before the exam: the last day list and nothing else. What was once wrong has come back by then. */
export const STOP_DAYS = 2
/** This many days behind an even pace, a few more questions on a free day no longer put it right. */
const FAR_BEHIND = 7
/** A day's set gives at most half of its places to new questions (setShape in lib/today.ts): a higher pace does not fit. */
export const tooMuch = (perDay: number, goal: number) => perDay > goal / 2

/**
 * - first-pass: new questions every day
 * - revise: the first pass should be over; new questions only while some are left
 * - sweep: the last three weeks
 * - over: the exam's day has come or passed; nothing is counted towards it any more
 */
export type Phase = 'first-pass' | 'revise' | 'sweep' | 'over'

export interface Plan {
  /** the exam's day number, and the days until then (0 on the day itself, negative after it) */
  exam: number
  daysLeft: number
  phase: Phase
  /** questions of the first round not met yet */
  left: number
  /** how many of those are UPSC’s own */
  upscLeft: number
  /** whether there are extra questions that Today can still bring */
  extra: boolean
  /** the day by which the first round should be over */
  by: number
  /** new questions a day that get there */
  perDay: number
  /** whole days behind an even pace since the first answer of the first round; 0 when on time */
  behind: number
}

/** Not answered, and not waiting in revision either (left blank in a test, or its answer looked at). */
export function isFresh(progress: Progress, q: Question): boolean {
  return isScorable(q) && !summarize(progress).has(q.id) && !progress.q[q.id]?.srs
}

export function planOf(bank: BankIndex, progress: Progress, today: number = dayNumber()): Plan {
  const exam = examDay(progress.settings)!
  const daysLeft = exam - today
  const phase: Phase = daysLeft <= 0 ? 'over' : daysLeft <= SWEEP_DAYS ? 'sweep' : daysLeft < FIRST_PASS_ENDS ? 'revise' : 'first-pass'
  const all = bank.questions.filter((q) => isScorable(q) && !isExtra(q))
  const extra = bank.questions.some((q) => isExtra(q) && !isKept(q) && isFresh(progress, q))
  const unmet = all.filter((q) => isFresh(progress, q))
  const left = unmet.length
  const upscLeft = unmet.filter((q) => q.kind === 'upsc').length
  const firstPassDay = exam - FIRST_PASS_ENDS
  const by = phase === 'first-pass' ? firstPassDay : phase === 'revise' ? exam - SWEEP_DAYS - 1 : exam - 1

  // the pace is for the whole of today: it does not change with each answer given today
  let metToday = 0
  let start = today
  for (const s of summarize(progress).values()) {
    const q = bank.byId.get(s.first.qid)
    // (an extra question, in a test before the first round, does not start its clock)
    if (!q || isExtra(q)) continue
    const day = dayNumber(s.first.t)
    start = Math.min(start, day)
    if (day === today) metToday++
  }
  const perDay = left ? Math.ceil((left + metToday) / Math.max(1, by - today + 1)) : 0

  let behind = 0
  if (phase === 'first-pass' && left && start < today) {
    const evenPace = all.length / (firstPassDay - start + 1)
    // what was met before today against what an even pace asks for by last night
    behind = Math.max(0, Math.floor((evenPace * (today - start) - (all.length - left - metToday)) / evenPace))
  }
  return { exam, daysLeft, phase, left, upscLeft, extra, by, perDay, behind }
}

/**
 * UPSC's own questions before all new ones: when there is no longer time for everything at the student's goal. The
 * set follows this (buildMission) and the plan says so (planText).
 */
export const upscFirst = (plan: Plan, goal: number): boolean => plan.phase !== 'first-pass' || plan.behind >= FAR_BEHIND || tooMuch(plan.perDay, goal)

/** A date as the app writes it everywhere, whatever the language of the browser: "10 April". */
export const dayText = (day: number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' }) => dayToDate(day).toLocaleDateString('en-GB', opts)
/** With the year when it is so far off that the next such date is not meant, or may not be. */
export const dayTextFrom = (today: number, day: number) => dayText(day, { day: 'numeric', month: 'long', ...(day - today >= 300 ? { year: 'numeric' } : {}) })
const n = (count: number, one: string, many = one + 's') => `${count} ${count === 1 ? one : many}`

/**
 * The plan in words, for Today: how long there is, and what that asks for each day. Calm on purpose, also when late.
 * In the last three weeks no number of what is left, and in the last days nothing but the days.
 */
export function planText(plan: Plan, goal: number): { days: string; pace: string; behind: string } {
  const { exam, daysLeft, phase, left, upscLeft, by, perDay } = plan
  const day = dayTextFrom(exam - daysLeft, by)
  const days = daysLeft > 0 ? `${n(daysLeft, 'day')} to Prelims` : daysLeft === 0 ? 'Prelims is today' : 'Prelims is over'
  let pace = ''
  let behind = ''
  if (phase === 'over') pace = daysLeft === 0 ? 'Good luck. You have done the work.' : 'Rest first. When you plan again, set the new date in Me.'
  else if (phase === 'sweep') pace = daysLeft <= STOP_DAYS ? '' : 'These last weeks are for what you got wrong before.'
  else if (!left) pace = `First round done. From here on: ${plan.extra ? 'revision first, extra questions when there is room, ' : 'revision, '}and a timed test now and then.`
  else if (phase === 'first-pass') {
    // no longer time for everything: one calm sentence on what comes first, instead of a pace that cannot be kept
    if (upscFirst(plan, goal))
      pace = upscLeft
        ? `${tooMuch(perDay, goal) ? `At ${goal} a day there is not time for every question` : 'You are behind an even pace'}, and that is all right: UPSC’s own come first, and after ${day} revision matters more.`
        : `You have met all of UPSC’s own questions, the most important part. New ones follow as time allows; after ${day} revision matters more.`
    else pace = `${perDay} new a day finishes the first round by ${day}; after that, revision and tests.`
    if (plan.behind >= 2 && !upscFirst(plan, goal)) behind = `${plan.behind} days behind an even pace. A few more questions on a free day puts that right.`
  } else if (tooMuch(perDay, goal)) pace = `Revision and tests now. New questions follow as time allows${upscLeft ? ', UPSC’s own first' : ''}.`
  else pace = `Revision and tests now. ${n(left, 'question')} of the first round not met yet: ${perDay} a day finishes ${left === 1 ? 'it' : 'them'} by ${day}.`
  return { days, pace, behind }
}
