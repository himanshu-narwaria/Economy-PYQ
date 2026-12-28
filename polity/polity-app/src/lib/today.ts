import type { Progress, Question } from '../types'
import { isExtra, isKept, newestFirst, type BankIndex } from './bank'
import { cardDays } from './cards'
import { dueQuestions } from './filters'
import { isFresh, planOf, planText, STOP_DAYS, upscFirst, type Plan } from './plan'
import { isScorable } from './scoring'
import { dayNumber, SWEEP_DAYS } from './srs'
import { shownOnly, summarize } from './store'

export const DEFAULT_GOAL = 20
export const GOAL_CHOICES = [10, 20, 30, 50]
/**
 * New questions in a day's set while revision is behind and the plan asks for few or none. Each new question costs
 * one or two revision answers over the following weeks, so the set then slows down on them; it never stops them
 * completely, and three are enough to keep three chapters going.
 */
const MIN_FRESH = 5
const MIN_FRESH_BEHIND = 3
/** revision counts as "behind" once more than this many days of it are waiting */
const BEHIND_DAYS = 2
/** the size of the set offered to someone who has done the day's questions and wants to go on */
export const MORE = 10

/**
 * How a day's set of `goal` questions divides between revision and new questions when `due` are waiting. `pace` is
 * how many new ones a day the plan asks for. Room is kept for them, up to half of the set, also when revision is behind:
 * a question never met before the exam is worth more than the fourth look at one that was met.
 */
export function setShape(goal: number, due: number, pace = 0): { behind: boolean; revision: number; fresh: number } {
  const half = Math.ceil(goal / 2)
  const floor = Math.min(Math.max(MIN_FRESH, pace), half)
  const forRevision = Math.max(1, goal - floor)
  const behind = due > forRevision * BEHIND_DAYS
  const minFresh = behind ? Math.min(Math.max(MIN_FRESH_BEHIND, pace), half) : floor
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
  /** consecutive days with at least one answer or ten memory cards, ending today or yesterday */
  current: number
  best: number
  today: number
  /** true when today has neither yet, so the streak ends tonight unless you practise */
  atRisk: boolean
}

export function streak(progress: Progress, today: number = dayNumber()): Streak {
  const answers = activityByDay(progress)
  const doneToday = answers.get(today) ?? 0
  const days = new Set([...answers.keys(), ...cardDays(progress)])
  let current = 0
  for (let d = days.has(today) ? today : today - 1; days.has(d); d--) current++
  let best = 0
  let run = 0
  let prev = NaN
  for (const d of [...days].sort((a, b) => a - b)) {
    run = d === prev + 1 ? run + 1 : 1
    best = Math.max(best, run)
    prev = d
  }
  return { current, best, today: doneToday, atRisk: current > 0 && !days.has(today) }
}

export interface Mission {
  due: Question[]
  fresh: Question[]
  /** every question due for revision today, of which `due` holds the part in today's set; not shown as a number */
  backlog: number
  /** in the last three weeks: how many of `due` were wrong once and have not been met since these weeks began */
  sweep: number
  /** and whether the days left are enough for all of those */
  sweepAll: boolean
  /** how many of `fresh` are extra questions: they come once the first round is met */
  extra: number
  /** the chapters of the new questions, the one with the most first */
  chapters: { subject: string; topic: string; n: number }[]
  /** how many of `fresh` are from other chapters than `focus` */
  mixed: number
  /** the chapter that gets up to half of the new questions */
  focus: { subject: string; topic: string } | null
  /** why this chapter was picked */
  reason: string
}

/** What has been done of the day already: answers, and how many of them went to questions never met before. */
export interface DoneToday {
  answered: number
  fresh: number
}

export function doneToday(bank: BankIndex, progress: Progress, today: number = dayNumber()): DoneToday {
  let fresh = 0
  for (const s of summarize(progress).values()) if (bank.byId.has(s.first.qid) && dayNumber(s.first.t) === today) fresh++
  const answered = activityByDay(progress).get(today) ?? 0
  return { answered, fresh: Math.min(fresh, answered) }
}

/** New questions come from at least this many chapters, when that many have any left. */
const MIN_CHAPTERS = 3
/** a chapter never touched counts as one last touched this many days ago */
const NEVER = 21
/** for this many days after a chapter's notes were first opened, its questions are preferred */
const NOTES_DAYS = 7

/**
 * Questions that were wrong once and have not been met in the last three weeks before the exam yet: the sweep. Those
 * answered wrong and "Sure" come first, then the ones met longest ago.
 */
export function sweepLeft(bank: BankIndex, progress: Progress, exam: number): Question[] {
  const summary = summarize(progress)
  const from = exam - SWEEP_DAYS
  const wrong = new Map<string, boolean>()
  for (const a of progress.attempts) if (a.correct === false) wrong.set(a.qid, wrong.get(a.qid) || a.confidence === 'sure')
  return bank.questions
    .filter((q) => wrong.has(q.id) && isScorable(q) && dayNumber(summary.get(q.id)!.last.t) < from)
    .sort((a, b) => Number(wrong.get(b.id)) - Number(wrong.get(a.id)) || summary.get(a.id)!.last.t - summary.get(b.id)!.last.t)
}

/**
 * What the sweep asks for today: its questions, those once wrong and not met in these weeks yet, spread evenly over
 * the days that are left before the very last ones. `share` is the whole day's part, `done` what of it was met today.
 */
function sweepToday(bank: BankIndex, progress: Progress, plan: Plan, goal: number, today: number) {
  const left = sweepLeft(bank, progress, plan.exam)
  const from = plan.exam - SWEEP_DAYS
  const wrongBefore = new Set<string>()
  const metSince = new Map<string, number>()
  for (const a of progress.attempts) {
    const day = dayNumber(a.t)
    if (day < from && a.correct === false) wrongBefore.add(a.qid)
    if (day >= from && a.choice) metSince.set(a.qid, Math.min(metSince.get(a.qid) ?? day, day))
  }
  const done = [...metSince].filter(([id, day]) => day === today && wrongBefore.has(id)).length
  const days = Math.max(1, plan.daysLeft - STOP_DAYS)
  const all = left.length + done
  return { left, done, share: Math.min(goal, Math.ceil(all / days)), all: all <= goal * days }
}

/** The questions of one round in a chapter: those not met yet, how many they were before the set took any, and all of them. */
interface Round {
  fresh: Question[]
  left: number
  total: number
}

/**
 * How many extra questions the day may bring. Everything that is wrong once comes back in the last three weeks, so there
 * are no more of them than those weeks have room for, by how many first tries go wrong, spread evenly over the days until
 * then. It counts what was answered before today, so it does not change with each answer.
 */
function extraToday(bank: BankIndex, progress: Progress, plan: Plan, goal: number, today: number): number {
  let tries = 0
  let right = 0
  let given = 0
  for (const s of summarize(progress).values()) {
    if (dayNumber(s.first.t) < today) {
      tries++
      if (s.firstCorrect) right++
    } else if (bank.byId.get(s.first.qid)?.round === 2) given++
  }
  const wrong = new Set(progress.attempts.filter((a) => a.correct === false && dayNumber(a.t) < today).map((a) => a.qid)).size
  // a few more go wrong in revision until then
  const room = goal * (SWEEP_DAYS - STOP_DAYS) * 0.95 - wrong
  const share = Math.max(0.1, 1 - (right + 6) / (tries + 10))
  return Math.max(0, Math.ceil(room / share / Math.max(1, plan.daysLeft - SWEEP_DAYS)) - given)
}

interface Bucket {
  subject: string
  topic: string
  first: Round
  extra: Round
  judged: number
  correct: number
  /** how many of the chapter's questions have been met, UPSC's and new ones */
  met: { upsc: number; new: number }
  /** how often each of its topics has been met */
  points: Map<string, number>
  /** what is known of each topic: first tries that were right less those that were wrong */
  known: Map<string, number>
  /** the last day a question of it was answered, and the last day one was met for the first time */
  touched?: number
  begun?: number
}
const add = (m: Map<string, number>, key: string | undefined, n: number) => m.set(key ?? '', (m.get(key ?? '') ?? 0) + n)
/** an extra question in the set already moves the others on its topic behind those on other topics */
const ONE_A_TOPIC = 10

/**
 * The next questions of a chapter. In the first round: two of UPSC's own for each new one (or all of UPSC's first), and
 * always from the topics met least so far, so that a chapter is covered before a topic is repeated. Extra questions come
 * from the topics where the first tries went worst.
 */
function pickFrom(b: Bucket, round: 'first' | 'extra', count: number, ownFirst: boolean): Question[] {
  const out: Question[] = []
  const { fresh } = b[round]
  const order = round === 'first' ? b.points : b.known
  const rank = (q: Question) => order.get(q.point ?? '') ?? 0
  while (out.length < count && fresh.length) {
    const upsc = fresh.filter((q) => q.kind === 'upsc')
    const own = fresh.filter((q) => q.kind === 'new')
    const list = !upsc.length || (!ownFirst && own.length && b.met.upsc >= 2 * (b.met.new + 1)) ? own : upsc
    const q = list.reduce((best, x) => ((rank(x) - rank(best) || newestFirst(x, best)) < 0 ? x : best))
    out.push(q)
    fresh.splice(fresh.indexOf(q), 1)
    b.met[q.kind]++
    add(b.points, q.point, 1)
    if (round === 'extra') add(b.known, q.point, ONE_A_TOPIC)
  }
  return out
}

/** New questions for `want` places: from one chapter up to half, the rest from several others. */
interface Pick {
  fresh: Question[]
  parts: { b: Bucket; list: Question[] }[]
  mixed: number
  reason: string
}

/** Every chapter: its questions not met yet, and how the first tries went. `average` is that of all chapters together. */
function bucketsOf(bank: BankIndex, progress: Progress): { buckets: Bucket[]; average: number | null } {
  const summary = summarize(progress)
  const buckets = new Map<string, Bucket>()
  let judged = 0
  let correct = 0
  for (const q of bank.questions) {
    if (!isScorable(q)) continue
    let b = buckets.get(q.topic)
    if (!b) {
      const none = (): Round => ({ fresh: [], left: 0, total: 0 })
      b = { subject: q.subject, topic: q.topic, first: none(), extra: none(), judged: 0, correct: 0, met: { upsc: 0, new: 0 }, points: new Map(), known: new Map() }
      buckets.set(q.topic, b)
    }
    const round = isExtra(q) ? b.extra : b.first
    if (isKept(q) && isFresh(progress, q)) continue
    round.total++
    if (isFresh(progress, q)) {
      round.fresh.push(q)
      round.left++
      continue
    }
    b.met[q.kind]++
    add(b.points, q.point, 1)
    const s = summary.get(q.id)
    if (!s) continue
    b.touched = Math.max(b.touched ?? 0, dayNumber(s.last.t))
    b.begun = Math.max(b.begun ?? 0, dayNumber(s.first.t))
    if (s.seenFirst) continue
    // judged on the first try: retrying right after reading the explanation does not make a chapter strong
    add(b.known, q.point, s.firstCorrect ? 1 : -1)
    b.judged++
    judged++
    if (s.firstCorrect) {
      b.correct++
      correct++
    }
  }
  // weak means below YOUR average: at 50% overall, a flat "below 50%" would flag half the chapters
  return { buckets: [...buckets.values()], average: judged >= 20 ? correct / judged : null }
}

/** The new questions of a set, from one round: up to half from the chapter where practice pays most, the rest from others. */
function pickNew(bank: BankIndex, progress: Progress, { buckets, average }: ReturnType<typeof bucketsOf>, round: 'first' | 'extra', want: number, ownFirst: boolean, today: number): Pick {
  const isWeak = (b: Bucket) => average !== null && b.judged >= 4 && b.correct / b.judged < average - 0.1
  /** how much more often than usual a first try goes wrong here; one or two answers alone do not say much */
  const need = (b: Bucket) => {
    if (average === null) return 1
    const right = (b.correct + 4 * average) / (b.judged + 4)
    return Math.min(3, Math.max(0.3, (1 - right) / Math.max(0.05, 1 - average)))
  }
  /** the notes of the chapter were first opened in the last days (kept on the chapter's record, see lib/notes.ts) */
  const read = (b: Bucket) => {
    const opened = progress.q['ch' + b.topic]?.first
    return typeof opened === 'number' && dayNumber(opened) <= today && today - dayNumber(opened) < NOTES_DAYS
  }
  const isUpsc = (q: Question) => q.kind === 'upsc'

  const ranked = buckets
    .filter((b) => b[round].fresh.length > 0)
    .map((b) => {
      const { fresh, left, total } = b[round]
      const asked = bank.topicCount(b.subject, b.topic)
      // (a large chapter is in revision nearly every day, which must not keep its extra questions away)
      const last = round === 'extra' ? b.begun : b.touched
      const idle = last === undefined ? NEVER : Math.max(0, today - last)
      const score =
        Math.sqrt(asked + 1) *
        (0.4 + (0.6 * left) / total) *
        // the first round goes through every chapter; the extra questions are for the weak ones
        (round === 'extra' ? need(b) : isWeak(b) ? 1.5 : 1) *
        // (in the first round every chapter comes up in the end; an extra set may go back to a weak one after two weeks)
        (0.25 + Math.min(idle, round === 'extra' ? 14 : 60) / 6) *
        (read(b) ? 4 : 1) *
        (ownFirst && fresh.some(isUpsc) ? 10 : 1)
      return { b, asked, score, left, weak: isWeak(b), read: read(b) }
    })
    // equal scores go to the chapter UPSC has asked more often, then to the one that comes first
    .sort((x, y) => y.score - x.score || y.asked - x.asked || x.b.topic.localeCompare(y.b.topic, 'en', { numeric: true }))

  const top = ranked[0]
  if (!top || want <= 0) return { fresh: [], parts: [], mixed: 0, reason: '' }
  const others = ranked.slice(1)
  const focus = pickFrom(top.b, round, others.length ? Math.max(1, Math.floor(want / 2)) : want, ownFirst)
  // two or three from each of the others, so that a chapter is worth opening the mind for
  const rest: { b: Bucket; list: Question[] }[] = []
  let open = want - focus.length
  const company = Math.max(MIN_CHAPTERS - 1, Math.min(5, Math.round(open / 2.5)))
  for (let i = 0; i < others.length && open > 0; i += company) {
    const group = others.slice(i, i + company).map(({ b }) => ({ b, list: [] as Question[] }))
    for (let gave = true; open > 0 && gave; ) {
      gave = false
      for (const g of group) {
        const [q] = open > 0 ? pickFrom(g.b, round, 1, ownFirst) : []
        if (!q) continue
        g.list.push(q)
        open--
        gave = true
      }
    }
    rest.push(...group.filter((g) => g.list.length))
  }
  if (open > 0) focus.push(...pickFrom(top.b, round, open, ownFirst))

  // the focus chapter and the others by turns: telling chapters apart is what the paper asks for
  const mixedIn: Question[] = []
  for (let i = 0; rest.some((r) => r.list.length > i); i++) for (const r of rest) if (r.list[i]) mixedIn.push(r.list[i])
  const fresh: Question[] = []
  for (let i = 0; i < Math.max(focus.length, mixedIn.length); i++) {
    if (focus[i]) fresh.push(focus[i])
    if (mixedIn[i]) fresh.push(mixedIn[i])
  }

  const { b, asked, weak, left } = top
  const history = asked ? `UPSC has asked it ${asked} time${asked === 1 ? '' : 's'} since ${bank.yearsAsc[0]}` : `UPSC has not asked it since ${bank.yearsAsc[0]}`
  const reason = top.read
    ? `You opened its notes this week, so now is the time to test them. ${history}.`
    : weak && average !== null
      ? `You get ${Math.round((b.correct / b.judged) * 100)}% here on the first try, against ${Math.round(average * 100)}% overall. ${history}.`
      : // extra questions are never "left to do"
        round === 'extra'
        ? `${history}.`
        : `${history}; you have ${left} left to try.`
  return { fresh, parts: [{ b, list: focus }, ...rest], mixed: mixedIn.length, reason }
}

/**
 * What to do today: revision that is due, then new questions.
 *
 * New questions come from at least three chapters: up to half from the one where practice pays most, the rest from
 * several others. A chapter counts for more the more often UPSC asks it, the more of it is left, the weaker the student
 * is in it, and the longer it has not been touched, so that every chapter comes up within the first weeks. One whose
 * notes were opened in the last days comes first: reading is worth most when it is tested soon.
 *
 * Once the first round is met, extra questions take the places that revision leaves free, most of them from the chapters
 * where the student is weakest. In the last three weeks before the exam none are begun, and a daily share of everything
 * that was ever wrong comes before all else.
 *
 * With `done`, the set holds what is missing of the day's goal: of its revision and of its new questions. `more` is a set
 * asked for after the goal: it has as many extra questions as fit.
 */
export function buildMission(
  bank: BankIndex,
  progress: Progress,
  goal: number = DEFAULT_GOAL,
  today: number = dayNumber(),
  done: DoneToday = { answered: 0, fresh: 0 },
  more = false,
): Mission {
  const plan = planOf(bank, progress, today)
  const dueNow = dueQuestions(bank.questions, progress, today)
  const size = Math.max(0, goal - done.answered)
  const revised = done.answered - done.fresh
  const sweep = plan.phase === 'sweep' ? sweepToday(bank, progress, plan, goal, today) : null
  let dueAll = dueNow
  if (sweep) {
    const share = sweep.left.slice(0, Math.max(0, sweep.share - sweep.done))
    const have = new Set(share.map((q) => q.id))
    dueAll = [...share, ...dueNow.filter((q) => !have.has(q.id))]
    for (const q of dueNow) have.add(q.id)
    // a day with room takes more of them than its share
    dueAll.push(...sweep.left.filter((q) => !have.has(q.id)).slice(0, Math.max(0, size - dueAll.length)))
  }
  const learning = plan.phase === 'first-pass' || plan.phase === 'revise'
  // revision first, up to all but a few places; new questions fill the rest
  const shape = setShape(goal, dueAll.length + revised, learning ? plan.perDay : 0)
  let due = dueAll.slice(0, Math.min(size, Math.max(0, Math.max(shape.revision, sweep?.share ?? 0) - revised)))
  const want = size - due.length
  const ownFirst = upscFirst(plan, goal)
  const chapters = bucketsOf(bank, progress)
  // when UPSC's own questions come first, new ones wait until fewer of UPSC's are left than the set has places
  if (ownFirst && plan.upscLeft >= want) for (const { first } of chapters.buckets) first.fresh = first.fresh.filter((q) => q.kind === 'upsc')

  const first = pickNew(bank, progress, chapters, 'first', want, ownFirst, today)
  // nothing of the first round left to offer: the rest of the day goes to revision, and then to extra questions
  if (first.fresh.length < want) due = dueAll.slice(0, size - first.fresh.length)
  const places = learning ? size - due.length - first.fresh.length : 0
  const extra = pickNew(bank, progress, chapters, 'extra', places > 0 && !more ? Math.min(places, extraToday(bank, progress, plan, goal, today)) : places, false, today)

  const parts = new Map<string, Mission['chapters'][number]>()
  for (const { b, list } of [...first.parts, ...extra.parts]) {
    const part = parts.get(b.topic) ?? { subject: b.subject, topic: b.topic, n: 0 }
    parts.set(b.topic, { ...part, n: part.n + list.length })
  }
  const [focus] = parts.values()
  const inSweep = new Set(sweep?.left.map((q) => q.id))
  return {
    due,
    fresh: [...first.fresh, ...extra.fresh],
    extra: extra.fresh.length,
    sweep: due.filter((q) => inSweep.has(q.id)).length,
    sweepAll: sweep?.all ?? true,
    mixed: first.mixed + extra.mixed,
    backlog: dueNow.length,
    chapters: [...parts.values()],
    focus: focus ? { subject: focus.subject, topic: focus.topic } : null,
    reason: first.reason || extra.reason,
  }
}

// ---------------------------------------------------------------- what Today says

/** The title of the day's own set: with it Today knows one that is part done, and goes on with it. */
export const TODAYS_SET = "Today's set"

/**
 * - set: nothing answered yet today
 * - left: part of the goal is done
 * - done: the goal is reached, or nothing is left to ask today
 * - free: nothing is due and there is no question to begin with
 * - stop: the last two days before the exam
 * - exam, over: the day itself, and after it
 */
export type DayState = 'set' | 'left' | 'done' | 'free' | 'stop' | 'exam' | 'over'

export interface Day {
  state: DayState
  /** the heading of the page */
  title: string
  /** the card "Do this next", in words */
  headline: string
  text: string
  /** what is asked under "Revise" */
  revise: string
  answered: number
  /** the set to start: what is missing of the goal, or ten more once it is reached */
  mission: Mission
  size: number
  /** today's part of revision, for the number on the Revise tab: nothing once the day is done, and in the last days */
  part: Question[]
}

const questions = (n: number) => `${n} question${n === 1 ? '' : 's'}`

function reviseText(m: Mission): string {
  const n = m.due.length
  if (m.sweep) {
    const which = m.sweep < n ? `${m.sweep} of them` : n === 1 ? 'This one' : 'These'
    return m.sweepAll
      ? `${which} you missed once: in the last three weeks everything you ever got wrong comes back.`
      : `${which} you missed once. Those you were sure about come first.`
  }
  if (m.backlog > n) return n === 1 ? 'The one that matters most today. The others wait their turn.' : `The ${n} that matter most today. The others wait their turn.`
  return 'Questions you got wrong, left blank or were not sure of, back on schedule.'
}

/** The last answer of dayOf: Today, the page Revise and the number on its tab ask for the same day at the same moment. */
let lastDay: { of: [BankIndex, Progress, number, number]; day: Day } | undefined

/** Everything Today says and offers. How much revision is waiting in all is not said: only today's part is a task. */
export function dayOf(bank: BankIndex, progress: Progress, goal: number = DEFAULT_GOAL, today: number = dayNumber()): Day {
  const of: [BankIndex, Progress, number, number] = [bank, progress, goal, today]
  if (!lastDay?.of.every((x, i) => x === of[i])) lastDay = { of, day: makeDay(...of) }
  return lastDay.day
}

function makeDay(bank: BankIndex, progress: Progress, goal: number, today: number): Day {
  const plan = planOf(bank, progress, today)
  const done = doneToday(bank, progress, today)
  let mission = buildMission(bank, progress, goal, today, done)
  let size = mission.due.length + mission.fresh.length
  const make = (state: DayState, title: string, headline = '', text = ''): Day => ({
    ...{ state, title, headline, text, revise: reviseText(mission), answered: done.answered, mission, size },
    part: state === 'set' || state === 'left' ? mission.due : [],
  })
  if (plan.phase === 'over') {
    const { days, pace } = planText(plan, goal)
    return make(plan.daysLeft === 0 ? 'exam' : 'over', days + '.', '', pace)
  }
  if (plan.daysLeft <= STOP_DAYS) return make('stop', 'Nearly there.', 'Read the last day list. Then stop.', size ? `${questions(size)}, if you want them` : '')
  if (size && !done.answered)
    return make('set', 'Ready when you are.', `${questions(size)}, picked for you`, summarize(progress).size ? '' : 'The first set is all new. From tomorrow, revision comes first.')
  if (size) return make('left', 'Keep going.', `${questions(size)} left today`)
  if (!done.answered) return make('free', 'Ready when you are.', 'Nothing is due today', `${bank.questions.some((q) => isFresh(progress, q)) ? '' : 'You have met every question. '}A timed test is good practice now.`)
  // the day is done: whoever wants more gets a small set, not a second day
  mission = buildMission(bank, progress, MORE, today, undefined, true)
  size = mission.due.length + mission.fresh.length
  return make('done', 'Well done.', 'Today’s set is done.', 'Come back tomorrow.')
}

function shuffle<T>(list: T[]): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * A short random set of questions never tried nor shown, those of the first round before the extra ones; when too few are
 * left, all of those and some others.
 */
export function quickSet(questions: Question[], progress: Progress, size = 10): Question[] {
  const summary = summarize(progress)
  const shown = shownOnly(progress)
  const pool = shuffle(questions.filter(isScorable))
  const turn = (q: Question) => (summary.has(q.id) ? 3 : shown.has(q.id) ? 2 : isExtra(q) ? 1 : 0)
  return shuffle(pool.sort((a, b) => turn(a) - turn(b)).slice(0, size))
}

/** Extra questions are opened in portions of this size: a button must not look like 155 questions to do. */
export const EXTRA_PORTION = 20
/** What a button for them says: how many come now, and how many there are if that is not all of them. */
export const extraLabel = (left: number): string => (left > EXTRA_PORTION ? `Practise ${EXTRA_PORTION} extra (${left} left)` : `Practise ${left} extra`)

/**
 * The next portion of `list`, the extra questions of a unit or chapter that have not been tried. They come in the order in
 * which Today would bring them: the chapters where the student is weakest, there the topics that went worst, one question
 * on each topic before a second one. The ones Today leaves to the timed tests, and those whose answer was shown, come last.
 */
export function extraPortion(bank: BankIndex, progress: Progress, list: Question[], today: number = dayNumber()): Question[] {
  const wanted = new Set(list.map((q) => q.id))
  const chapters = bucketsOf(bank, progress)
  for (const { extra } of chapters.buckets) extra.fresh = extra.fresh.filter((q) => wanted.has(q.id))
  const { fresh } = pickNew(bank, progress, chapters, 'extra', EXTRA_PORTION, false, today)
  const have = new Set(fresh.map((q) => q.id))
  const others = list.filter((q) => !have.has(q.id)).sort((a, b) => Number(isKept(a)) - Number(isKept(b)))
  return [...fresh, ...others].slice(0, EXTRA_PORTION)
}

export function greeting(now: Date = new Date()): string {
  const h = now.getHours()
  return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}
