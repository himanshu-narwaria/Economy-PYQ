import type { Progress } from '../types'
import { isExtra, isKept, type BankIndex } from './bank'
import { dayText, isFresh, planOf, tooMuch } from './plan'
import { dayNumber, SWEEP_DAYS } from './srs'
import { summarize } from './store'

/**
 * What each daily goal brings by the exam, for the place where the goal is chosen: whether the first round fits, and about
 * how many extra questions come. It says so and no more: nothing here asks for a higher goal.
 */

/**
 * About how many more extra questions Today brings before the last three weeks, if the student practises every day.
 *
 * Every question met costs more answers than one, because it comes back in revision: more of them the longer the time (what
 * comes back after a week or six needs those weeks), and the more goes wrong. The numbers are read off a simulation of whole
 * courses with the real questions (26 December 2026; goals of 10 to 50, starts from December to April, 55 to 75% right at the
 * first try and 65 to 90% in revision). From the second week on it was seldom more than 100 questions off; before that it
 * takes a student who gets 65% right at the first try. goals.test.ts plays it again.
 */
export function extraAhead(bank: BankIndex, progress: Progress, goal: number, today: number = dayNumber()): number {
  const plan = planOf(bank, progress, today)
  const days = plan.daysLeft - SWEEP_DAYS
  if (days <= 0) return 0
  let met = 0
  let wrong = 0
  let start = today
  for (const s of summarize(progress).values()) {
    met++
    if (!s.firstCorrect) wrong++
    start = Math.min(start, dayNumber(s.first.t))
  }
  const answers = progress.attempts.length
  const wrongAgain = progress.attempts.filter((a) => a.correct === false).length - wrong
  // shares of wrong answers, at the first try and later; the few answers of the first days hardly move them
  const first = (wrong + 7) / (met + 20)
  const later = (Math.max(0, wrongAgain) + 3) / (answers - met + 20)
  const answersEach = (1.7 + (today - start + days) / 95) * (1 + 0.8 * (first - 0.35) + 1.7 * (later - 0.15))
  const more = (answers + goal * days) / answersEach - met - plan.left
  return Math.max(0, Math.min(openExtras(bank, progress), more))
}

/** The extra questions that Today can still bring. */
const openExtras = (bank: BankIndex, progress: Progress) => bank.questions.filter((q) => isExtra(q) && !isKept(q) && isFresh(progress, q)).length

/** fewer than this are not worth a number */
const FEW = 30
const about = (n: number) => `about ${n < 300 ? Math.round(n / 50) * 50 : Math.round(n / 100) * 100}`

/** One short line for a goal: "the first round by 10 April, then about 150 extra questions". Nothing in the last three weeks. */
export function goalText(bank: BankIndex, progress: Progress, goal: number, today: number = dayNumber()): string {
  const plan = planOf(bank, progress, today)
  if (plan.phase === 'sweep' || plan.phase === 'over') return ''
  const by = dayText(plan.by)
  if (plan.left && tooMuch(plan.perDay, goal)) return `not the whole first round by ${by}.${plan.upscLeft ? ' UPSC’s own questions come first.' : ''}`

  const open = openExtras(bank, progress)
  const n = extraAhead(bank, progress, goal, today)
  const more = bank.questions.some((q) => isExtra(q) && !isKept(q) && !isFresh(progress, q)) ? 'more ' : ''
  const extra = !open
    ? ''
    : n < Math.min(FEW, 0.9 * open)
      ? `, and hardly any ${more}extra questions`
      : n >= 0.9 * open
        ? `, then nearly all ${more ? 'the other ' : ''}extra questions${n >= FEW ? `, ${about(n)}` : ''}`
        : `, then ${about(n)} ${more}extra questions`
  return `${plan.left ? `the first round by ${by}` : extra.startsWith(', then') ? 'revision first' : 'revision'}${extra}.`
}
