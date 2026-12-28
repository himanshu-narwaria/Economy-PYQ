import type { Attempt, Confidence, Mode, QState, Settings } from '../types'

/**
 * Days to wait at each step of a question: the next day, a week, six weeks. A right answer at the last step retires
 * it; the "everything I ever got wrong" sweep of the last three weeks brings retired ones back before the exam.
 *
 * Three steps and not more, because the day has room for about ten to thirteen revision answers beside the new
 * questions. With 1, 3, 7, 21 and 60 days a student who did all twenty questions every day had 460 waiting by April
 * (the test "a student who does her twenty every day" plays this); with these at most about two days' sets wait. The
 * last step is long so that the third look falls months after the first, where it is worth most, and for the questions
 * of March into the free weeks between the first pass and the last three weeks.
 */
export const INTERVALS = [1, 7, 42]
/** Where a right answer enters the ladder at first sight: a guess is looked at after a week, "Fairly sure" once after six. */
export const GUESS_ENTRY = 1
export const FAIR_ENTRY = 2

/**
 * Memory cards take seconds and not minutes, so they keep more steps: what is known at first sight comes back after a
 * week (the third step). Their records stand beside those of the questions, under ids like "c13-4".
 */
export const CARD_STEPS = [1, 3, 7, 21, 60]
export const isCardId = (id: string): boolean => /^c\d+[A-Z]?-\d+$/.test(id)
/** the steps of the thing with this id */
export const stepsOf = (id: string): number[] => (isCardId(id) ? CARD_STEPS : INTERVALS)

/** Local calendar day as a whole number, so "due today" follows the user's clock. */
export function dayNumber(t: number = Date.now()): number {
  const d = new Date(t)
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)
}

export function dayToDate(day: number): Date {
  const d = new Date(day * 86_400_000)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

// ---------------------------------------------------------------- the exam

/** UPSC's date for Prelims 2027; the student can change it on Me. */
export const EXAM_DATE = '2027-05-23'
/** The last weeks before the exam, kept for going over everything that was ever wrong. */
export const SWEEP_DAYS = 21

/** "2027-05-23" as a day number; undefined when it is not a real date. */
export function parseDay(date: unknown): number | undefined {
  const m = typeof date === 'string' ? date.match(/^(\d{4})-(\d{2})-(\d{2})$/) : null
  if (!m) return undefined
  const [y, mo, d] = m.slice(1).map(Number)
  const t = Date.UTC(y, mo - 1, d)
  const back = new Date(t)
  // 31 February rolls over into March: not a date
  return y >= 2020 && y < 2500 && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? t / 86_400_000 : undefined
}

/** The day of the exam as a day number: the one the student set, or UPSC's. */
export function examDay(settings?: Pick<Settings, 'examDate'>): number | undefined {
  return parseDay(settings?.examDate) ?? parseDay(EXAM_DATE)
}

/**
 * A revision date that is never after the exam. One that falls before it stays as it is. A later one is brought
 * forward: into the second half of the time that is left, and at most three weeks before the exam. How far after
 * the exam it fell decides the day, so that what was answered on different days does not all come back at once on
 * the last one. Once the exam is over there is nothing to hold to, and dates stay as they are.
 */
export function capDue(due: number, today: number, exam?: number): number {
  if (exam === undefined || today >= exam || due < exam) return due
  const left = exam - 1 - today
  if (left < 1) return today + 1
  const span = Math.min(SWEEP_DAYS, Math.ceil(left / 2))
  return exam - 1 - ((due - exam) % span)
}

// ---------------------------------------------------------------- the ladder

const step = (box: number, today: number, exam?: number, steps = INTERVALS) => ({ box, due: capDue(today + steps[box], today, exam) })

/**
 * Update a question's revision state after an answer.
 *
 * - Wrong: goes to (or back to) the first step, due tomorrow. A wrong "Sure" is marked hot: it reveals a
 *   misconception, the costliest kind of error under negative marking, so it is revised first.
 * - Right while in the queue and due: moves up one step; past the last step it is retired. A guess moves up too, but
 *   it never retires a question: it repeats the last step. A misconception stays marked: a guess did not clear it.
 * - Right before the due day: changes nothing.
 * - Right but guessed, outside the queue: comes back after a week.
 * - Right and "Fairly sure", outside the queue: one look six weeks later, and it is done.
 * - Right and "Sure", outside the queue: known; nothing to revise.
 *
 * With the exam's day number, no date is set after the exam (see capDue).
 */
export function nextSrs(
  state: QState,
  correct: boolean,
  confidence: Confidence | null,
  today: number = dayNumber(),
  exam?: number,
  steps: number[] = INTERVALS,
): Pick<QState, 'srs' | 'mastered'> {
  const cur = state.srs
  if (!correct) {
    const srs = step(0, today, exam, steps) as NonNullable<QState['srs']>
    if (confidence === 'sure') srs.hot = true
    return { srs, mastered: false }
  }
  // answered early: does not count as a spaced recall, and does not put it off either
  if (cur && cur.due > today) return { srs: cur, mastered: false }
  if (!cur) {
    if (confidence === 'guess') return { srs: step(GUESS_ENTRY, today, exam, steps), mastered: false }
    if (confidence === 'fair') return { srs: step(FAIR_ENTRY, today, exam, steps), mastered: false }
    return { srs: undefined, mastered: state.mastered }
  }
  const last = steps.length - 1
  if (confidence === 'guess') return { srs: { ...step(Math.min(cur.box + 1, last), today, exam, steps), ...(cur.hot ? { hot: true } : {}) }, mastered: false }
  if (cur.box >= last) return { srs: undefined, mastered: true }
  return { srs: step(cur.box + 1, today, exam, steps), mastered: false }
}

/**
 * A question whose answer was not given: left blank in a test, or "Just show the answer". It was not known, so it
 * comes back tomorrow, on the first step; it is not counted as a wrong answer anywhere.
 */
export function unknownSrs(state: QState, today: number = dayNumber(), exam?: number): Pick<QState, 'srs' | 'mastered'> {
  const cur = state.srs
  if (cur && cur.box === 0 && cur.due > today) return { srs: cur, mastered: false }
  return { srs: { ...step(0, today, exam), ...(cur?.hot ? { hot: true } : {}) }, mastered: false }
}

/**
 * The confidence that counts for the ladder. Right but "Fairly sure" in a test is not queued for the one later
 * look that practice gives it: a test would add too many at once, on top of its mistakes.
 */
export function queueAs(state: QState, mode: Mode, correct: boolean, confidence: Confidence | null): Confidence | null {
  return mode === 'mock' && correct && confidence === 'fair' && !state.srs ? null : confidence
}

/** Whether something logged about a question moves its revision: a scored answer, a blank, an answer looked at. */
export const movesRevision = (a: Attempt): boolean => a.correct !== null || !!a.seen || !!a.blank

/**
 * A question's revision state worked out again from all that was done with it, oldest first. Used when the saved
 * state no longer follows from it: a test was discarded, an answer key was corrected, or two devices each answered
 * the question without knowing of the other's answer.
 */
export function replaySrs(answers: Attempt[], exam?: number): Pick<QState, 'srs' | 'mastered'> {
  let state: Pick<QState, 'srs' | 'mastered'> = { srs: undefined, mastered: undefined }
  for (const a of [...answers].sort((x, y) => x.t - y.t)) {
    const day = dayNumber(a.t)
    if (a.correct !== null) state = nextSrs(state, a.correct, queueAs(state, a.mode, a.correct, a.confidence), day, exam)
    else if (movesRevision(a)) state = unknownSrs(state, day, exam)
  }
  return state
}

export function isDue(state: QState | undefined, today: number = dayNumber()): boolean {
  return !!state?.srs && state.srs.due <= today
}
