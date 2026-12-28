import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Attempt, Choice, Confidence, Progress, Question } from '../types'
import { indexBank, isExtra, isKept } from './bank'
import { fullBank, realBank, upscBank, withExtra, wrongOf } from './fixtures'
import { FIRST_PASS_ENDS, planOf, planText, STOP_DAYS } from './plan'
import { emptyProgress } from './progressData'
import { isScorable } from './scoring'
import { applyAnswer, applyUnknown } from './store'
import { dayNumber, parseDay, SWEEP_DAYS } from './srs'
import { buildMission, dayOf, EXTRA_PORTION, extraLabel, extraPortion, quickSet, setShape, streak, sweepLeft, type Day, type Mission } from './today'

/** the UPSC questions alone, so that the numbers below stay the same whatever is written later */
const index = indexBank(upscBank)
const everything = indexBank(withExtra(realBank))
/** as many questions as are planned */
const planned = fullBank()
const scorable = index.questions.filter(isScorable)
const NOW = new Date(2026, 11, 26, 10).getTime()
const TODAY = dayNumber(NOW)
const DAY = 86_400_000
const EXAM = parseDay('2027-05-23')!

/** Answer these questions with the device clock at `t` (revision dates are counted from the clock). */
function answerAll(qs: Question[], pick: (q: Question) => Choice, t: number, from: Progress = emptyProgress()): Progress {
  vi.useFakeTimers({ now: t })
  return qs.reduce((acc, q) => applyAnswer(acc, q, pick(q), 'sure', 'practice', t), from)
}
afterEach(() => void vi.useRealTimers())
const chaptersOf = (m: Mission) => new Set(m.fresh.map((q) => q.topic))


describe('today’s set', () => {
  it('starts a new student on the chapter UPSC asks most, and fills the goal from several chapters', () => {
    const m = buildMission(index, emptyProgress(), 20, TODAY)
    expect(m.fresh).toHaveLength(20)
    expect(m.due).toHaveLength(0)
    const counts = index.subjects.flatMap((s) => s.topics.map((t) => index.topicCount(s.id, t.id)))
    expect(index.topicCount(m.focus!.subject, m.focus!.topic)).toBe(Math.max(...counts))
    expect(m.chapters[0]).toMatchObject({ ...m.focus, n: 10 })
    expect(m.chapters.reduce((n, c) => n + c.n, 0)).toBe(20)
    expect(chaptersOf(m).size).toBe(m.chapters.length)
    expect(m.mixed).toBe(10)
    expect(m.reason).toMatch(/^UPSC has asked it \d+ times since 2016; you have \d+ left to try\.$/)
    // the focus chapter and the others come by turns, not in blocks
    expect(m.fresh[0].topic).toBe(m.focus!.topic)
    expect(m.fresh[1].topic).not.toBe(m.focus!.topic)
  })

  it('takes new questions from at least three chapters, and at most half from one, whatever the room', () => {
    for (const goal of [6, 10, 20, 30, 50]) {
      const m = buildMission(index, emptyProgress(), goal, TODAY)
      expect(m.fresh).toHaveLength(goal)
      expect(chaptersOf(m).size).toBeGreaterThanOrEqual(3)
      expect(m.chapters[0].n).toBeLessThanOrEqual(goal / 2)
    }
    // also when revision leaves room for a few only
    const p = answerAll(scorable.slice(0, 60), wrongOf, NOW - 2 * DAY)
    const m = buildMission(index, p, 20, TODAY)
    expect(m.fresh).toHaveLength(3)
    expect(chaptersOf(m).size).toBe(3)
  })

  it('takes what there is when fewer chapters have new questions left', () => {
    const last = scorable.filter((q) => q.topic === '15').slice(0, 5)
    const p = answerAll(scorable.filter((q) => !last.includes(q)), (q) => q.answer!, NOW)
    const m = buildMission(index, p, 20, TODAY)
    expect(m.fresh.map((q) => q.id).sort()).toEqual(last.map((q) => q.id).sort())
  })

  it('goes to other chapters the next day', () => {
    const first = buildMission(index, emptyProgress(), 20, TODAY - 1)
    const p = answerAll(first.fresh, (q) => q.answer!, NOW - DAY)
    const next = buildMission(index, p, 20, TODAY)
    expect([...chaptersOf(next)].filter((c) => chaptersOf(first).has(c))).toEqual([])
  })

  it('prefers a chapter whose notes were opened this week, and forgets it later', () => {
    const quiet = index.subjects.flatMap((s) => s.topics).find((t) => index.chapter(t.id) && t.id === '3')!
    const opened = (t: number): Progress => ({ ...emptyProgress(), q: { ch3: { first: t } } })
    const m = buildMission(index, opened(NOW - DAY), 20, TODAY)
    expect(m.focus!.topic).toBe(quiet.id)
    expect(m.reason).toMatch(/^You opened its notes this week/)
    expect(buildMission(index, opened(NOW - 20 * DAY), 20, TODAY).focus!.topic).not.toBe(quiet.id)
  })

  it('never holds a question twice, a dropped one, or one already tried', () => {
    const p = answerAll(scorable.slice(0, 60), (q) => q.answer!, NOW - 3 * DAY)
    const m = buildMission(index, p, 50, TODAY)
    const ids = [...m.due, ...m.fresh].map((q) => q.id)
    expect(ids).toHaveLength(50)
    expect(new Set(ids).size).toBe(50)
    expect(m.fresh.every((q) => isScorable(q) && !scorable.slice(0, 60).includes(q))).toBe(true)
  })

  it('does not give a question as new when its answer was looked at and it waits in revision', () => {
    vi.useFakeTimers({ now: NOW })
    const q = buildMission(index, emptyProgress(), 20, TODAY).fresh[0]
    const p = applyUnknown(emptyProgress(), q, { mode: 'practice', seen: true }, NOW)
    expect(buildMission(index, p, 20, TODAY).fresh.map((x) => x.id)).not.toContain(q.id)
    expect(buildMission(index, p, 20, TODAY + 1).due.map((x) => x.id)).toEqual([q.id])
  })

  it('brings yesterday’s mistakes back first and keeps room for new questions', () => {
    const p = answerAll(scorable.slice(0, 40), wrongOf, NOW - 2 * DAY)
    const m = buildMission(index, p, 20, TODAY)
    expect(m.backlog).toBe(40)

    expect(m.due).toHaveLength(17)
    expect(m.fresh).toHaveLength(3)
  })

  it('gives the whole day to revision when every question has been tried', () => {
    const p = answerAll(scorable, wrongOf, NOW - 2 * DAY)
    const m = buildMission(index, p, 20, TODAY)
    expect(m.fresh).toHaveLength(0)
    expect(m.due).toHaveLength(20)
    expect(m.focus).toBeNull()
  })

  it('is empty, not broken, when all is done and nothing is due', () => {
    const p = answerAll(scorable, (q) => q.answer!, NOW - 2 * DAY)
    const m = buildMission(index, p, 20, TODAY)
    expect(m.due.length + m.fresh.length).toBe(0)
  })

  it('mixes UPSC’s own questions with new ones, two to one, from topics not met yet', () => {
    const full = indexBank(planned)
    const m = buildMission(full, emptyProgress(), 20, TODAY)
    const focus = m.fresh.filter((q) => q.topic === m.focus!.topic)
    expect(focus.map((q) => q.kind)).toEqual(['upsc', 'upsc', 'new', 'upsc', 'upsc', 'new', 'upsc', 'upsc', 'new', 'upsc'])
    expect(new Set(focus.map((q) => q.point)).size).toBeGreaterThanOrEqual(8)
  })

  it('works with the questions there are now: a full set, nothing twice', () => {
    const m = buildMission(everything, emptyProgress(), 50, TODAY)
    expect(new Set(m.fresh.map((q) => q.id)).size).toBe(50)
  })

  it('divides the goal, and keeps room for the pace the plan asks for', () => {
    expect(setShape(20, 0)).toEqual({ behind: false, revision: 0, fresh: 20 })
    expect(setShape(20, 15)).toEqual({ behind: false, revision: 15, fresh: 5 })
    expect(setShape(20, 200)).toEqual({ behind: true, revision: 17, fresh: 3 })
    expect(setShape(20, 15, 8)).toEqual({ behind: false, revision: 12, fresh: 8 })
    expect(setShape(20, 15, 50).fresh).toBe(10)
    expect(setShape(20, 200, 8)).toEqual({ behind: true, revision: 12, fresh: 8 })
  })
})

describe('the plan up to the exam', () => {
  const full = indexBank(planned)
  const count = full.questions.filter(isScorable).length

  it('asks for a pace that ends the first pass about six weeks before the exam', () => {
    const plan = planOf(full, emptyProgress(), TODAY)
    expect(plan).toMatchObject({ daysLeft: 148, phase: 'first-pass', left: count, by: EXAM - FIRST_PASS_ENDS, behind: 0 })
    expect(plan.perDay).toBe(Math.ceil(count / (EXAM - FIRST_PASS_ENDS - TODAY + 1)))
    const text = planText(plan, 20)
    expect(text.days).toBe('148 days to Prelims')
    expect(text.pace).toMatch(/^\d+ new a day finishes the first round by 10 April; after that, revision and tests\.$/)
    expect(text.behind).toBe('')
  })

  it('keeps the pace steady through the day, and says calmly how far behind it is', () => {
    const before = planOf(full, emptyProgress(), TODAY).perDay
    const some = answerAll(full.questions.filter(isScorable).slice(0, 5), (q) => q.answer!, NOW)
    expect(planOf(full, some, TODAY)).toMatchObject({ perDay: before, behind: 0 })
    // the same five and nothing more for twenty days
    const late = planOf(full, some, TODAY + 20)
    expect(late.behind).toBe(19)
    expect(late.perDay).toBeGreaterThan(before)
    // a few days can be made up; after more than that it says what matters now, and the set follows it
    expect(planText(late, 20)).toMatchObject({
      pace: 'You are behind an even pace, and that is all right: UPSC’s own come first, and after 10 April revision matters more.',
      behind: '',
    })
    expect(buildMission(full, some, 20, TODAY + 20).fresh.every((q) => q.kind === 'upsc')).toBe(true)
    const soon = planOf(full, some, TODAY + 6)
    expect(planText(soon, 20).behind).toBe(`${soon.behind} days behind an even pace. A few more questions on a free day puts that right.`)
    expect(buildMission(full, some, 20, TODAY + 6).fresh.some((q) => q.kind === 'new')).toBe(true)
  })

  it('without time for everything says so in one sentence, and stops saying "UPSC first" when those are met', () => {
    const march = planOf(full, answerAll(full.questions.filter(isScorable).slice(0, 5), (q) => q.answer!, NOW), TODAY + 70)
    expect(planText(march, 20)).toMatchObject({ pace: 'At 20 a day there is not time for every question, and that is all right: UPSC’s own come first, and after 10 April revision matters more.', behind: '' })
    const upsc = answerAll(full.questions.filter((q) => isScorable(q) && q.kind === 'upsc'), (q) => q.answer!, NOW)
    const met = planOf(full, upsc, TODAY + 100)
    expect(met).toMatchObject({ upscLeft: 0, phase: 'first-pass' })
    expect(planText(met, 20)).toMatchObject({ pace: 'You have met all of UPSC’s own questions, the most important part. New ones follow as time allows; after 10 April revision matters more.', behind: '' })
    expect(planText(planOf(full, upsc, EXAM - 40), 20).pace).toBe('Revision and tests now. New questions follow as time allows.')
    expect(planText(planOf(full, emptyProgress(), EXAM - 40), 20).pace).toBe('Revision and tests now. New questions follow as time allows, UPSC’s own first.')
  })

  it('goes on to revision, then the sweep, and breaks neither on the day nor after it', () => {
    const p = answerAll(scorable.slice(0, 30), wrongOf, NOW)
    const at = (daysLeft: number) => planOf(full, p, EXAM - daysLeft)
    expect([43, 42, 22, 21, 1, 0, -1, -400].map((d) => at(d).phase)).toEqual(['first-pass', 'revise', 'revise', 'sweep', 'sweep', 'over', 'over', 'over'])
    for (const d of [43, 42, 22, 21, 1, 0, -1, -400]) {
      const plan = at(d)
      expect(Number.isFinite(plan.perDay)).toBe(true)
      const m = buildMission(full, p, 20, EXAM - d)
      expect(m.due.length + m.fresh.length).toBe(20)
      expect(JSON.stringify(planText(plan, 20))).not.toMatch(/NaN|Infinity|undefined|-\d/)
    }
    expect(planText(at(1), 20).days).toBe('1 day to Prelims')
    expect(planText(at(0), 20).days).toBe('Prelims is today')
    expect(planText(at(-3), 20).days).toBe('Prelims is over')
  })

  it('uses the student’s own exam date', () => {
    const p: Progress = { ...emptyProgress(), settings: { ...emptyProgress().settings, examDate: '2028-05-28' } }
    const plan = planOf(full, p, TODAY)
    expect(plan.daysLeft).toBe(parseDay('2028-05-28')! - TODAY)
    // a date more than a year away is written with its year
    expect(planText(plan, 20).pace).toMatch(/ finishes the first round by 15 April 2028; /)
  })

  it('goes through everything that was ever wrong in the last three weeks', () => {
    // wrong once in January, right ever since: revision alone would not bring these back in May
    const once = scorable.slice(0, 40)
    let p = answerAll(once, wrongOf, new Date(2027, 0, 5, 10).getTime())
    for (const [month, day] of [[0, 6], [0, 9], [0, 16], [1, 6], [3, 7]]) p = answerAll(once, (q) => q.answer!, new Date(2027, month, day, 10).getTime(), p)
    p = { ...p, q: Object.fromEntries(Object.entries(p.q).map(([id, s]) => [id, { ...s, srs: undefined }])) }
    expect(buildMission(index, p, 20, EXAM - 22).sweep).toBe(0)
    expect(sweepLeft(index, p, EXAM)).toHaveLength(40)
    const met = new Set<string>()
    for (let d = 21; d > 0; d--) {
      const m = buildMission(index, p, 20, EXAM - d)
      const t = NOW + (EXAM - d - TODAY) * DAY
      for (const q of m.due) if (once.includes(q)) met.add(q.id)
      p = answerAll([...m.due, ...m.fresh], (q) => q.answer!, t, p)
    }
    expect(met.size).toBe(40)
    expect(sweepLeft(index, p, EXAM)).toHaveLength(0)
  })
})

describe('extra questions', () => {
  const full = indexBank(withExtra(planned))
  const first = full.questions.filter((q) => isScorable(q) && !isExtra(q))
  /** the first round met three weeks ago, right but for these */
  const round = (wrong: (q: Question) => boolean, t = NOW - 21 * DAY) => answerAll(first, (q) => (wrong(q) ? wrongOf(q) : q.answer!), t)

  it('are no part of the plan: no pace, nothing left, nothing behind', () => {
    const plain = indexBank(planned)
    for (const p of [emptyProgress(), answerAll(first.slice(0, 40), (q) => q.answer!, NOW - 9 * DAY)])
      expect({ ...planOf(full, p, TODAY), extra: false }).toEqual(planOf(plain, p, TODAY))
    const extras = answerAll(full.questions.filter(isExtra).slice(0, 40), (q) => q.answer!, NOW)
    expect(planOf(full, extras, TODAY).left).toBe(first.length)
    // a test with extra ones two weeks before the first round is begun: nothing is behind
    expect(planOf(full, answerAll(full.questions.filter(isExtra).slice(0, 25), (q) => q.answer!, NOW - 14 * DAY), TODAY).behind).toBe(0)
    expect(planText(planOf(full, round(() => false), TODAY), 20)).toMatchObject({
      pace: 'First round done. From here on: revision first, extra questions when there is room, and a timed test now and then.',
      behind: '',
    })
    expect(planText(planOf(plain, round(() => false), TODAY), 20).pace).toBe('First round done. From here on: revision, and a timed test now and then.')
  })

  it('wait until the first round is met, then fill what revision leaves free', () => {
    const last = first.slice(0, 3)
    expect(buildMission(full, answerAll(first.slice(20), (q) => q.answer!, NOW - DAY), 20, TODAY)).toMatchObject({ extra: 0 })
    const p = answerAll(first.slice(3, 9), wrongOf, NOW - DAY, answerAll(first.slice(9), (q) => q.answer!, NOW - 21 * DAY))
    const m = buildMission(full, p, 20, TODAY)
    expect(m.due).toHaveLength(6)
    expect(m.fresh.slice(0, 3).map((q) => q.id).sort()).toEqual(last.map((q) => q.id).sort())
    expect(m).toMatchObject({ extra: 11 })
    expect(m.fresh.slice(3).every((q) => isExtra(q) && !isKept(q))).toBe(true)
    expect(m.chapters.reduce((n, c) => n + c.n, 0)).toBe(14)
    // revision that fills the day leaves them no place
    expect(buildMission(full, answerAll(first.slice(0, 60), wrongOf, NOW - DAY, round(() => false)), 20, TODAY)).toMatchObject({ extra: 0, fresh: [] })
  })

  it('come from where the first tries went worst, and never as "left to try"', () => {
    const weak = '16'
    // (its revision is done, so that the whole set is new)
    const p = round((q) => q.topic === weak && q.point !== '16.1')
    const m = buildMission(full, { ...p, q: {} }, 20, TODAY)
    expect(m.fresh.every(isExtra)).toBe(true)
    expect(m.focus!.topic).toBe(weak)
    // and there from the topics that went wrong, one from each before a second one
    const wrongOnes = [...new Set(first.filter((q) => q.topic === weak).map((q) => q.point!))].filter((id) => id !== '16.1')
    const given = m.fresh.filter((q) => q.topic === weak).map((q) => q.point!)
    expect(given.slice(0, wrongOnes.length).sort()).toEqual(wrongOnes.sort())
    expect(m.reason).toMatch(/^You get \d+% here on the first try, against \d+% overall\. UPSC has asked it \d+ times since 2016\.$/)
    expect(buildMission(full, { ...round(() => false), q: {} }, 20, TODAY).reason).toMatch(/^UPSC has asked it \d+ times since 2016\.$/)
  })

  it('are opened in portions: the weakest topics first, nothing twice, and at the end the rest', () => {
    const inUnit = full.questions.filter((q) => isExtra(q) && q.subject === '4')
    let p: Progress = { ...round((q) => q.topic === '16'), q: {} }
    const untried = () => inUnit.filter((q) => !p.attempts.some((a) => a.qid === q.id))
    const portion = extraPortion(full, p, untried(), TODAY)
    expect(portion).toHaveLength(EXTRA_PORTION)
    expect(new Set(portion).size).toBe(EXTRA_PORTION)
    expect(portion.every((q) => inUnit.includes(q))).toBe(true)
    expect(portion.filter((q) => q.topic === '16').length).toBeGreaterThanOrEqual(5)
    expect(portion[0].topic).toBe('16')
    // one chapter alone: a topic comes again only when each has come
    const chapter = inUnit.filter((q) => q.topic === '15')
    const own = extraPortion(full, p, chapter, TODAY).map((q) => q.point)
    const topics = new Set(chapter.filter((q) => !isKept(q)).map((q) => q.point)).size
    expect(new Set(own.slice(0, topics)).size).toBe(Math.min(topics, EXTRA_PORTION))
    // portion after portion everything comes once, those left to the tests last
    const seen: Question[] = []
    while (untried().length) {
      const next = extraPortion(full, p, untried(), TODAY)
      expect(next).toHaveLength(Math.min(EXTRA_PORTION, untried().length))
      seen.push(...next)
      p = answerAll(next, (q) => q.answer!, NOW, p)
    }
    expect(new Set(seen)).toEqual(new Set(inUnit))
    expect(seen).toHaveLength(inUnit.length)
    expect(seen.findIndex(isKept)).toBe(inUnit.filter((q) => !isKept(q)).length)
    expect(extraPortion(full, p, [], TODAY)).toEqual([])
    expect([155, 21, 20, 1].map(extraLabel)).toEqual(['Practise 20 extra (155 left)', 'Practise 20 extra (21 left)', 'Practise 20 extra', 'Practise 1 extra'])
  })

  it('stop when the last three weeks begin', () => {
    const p = { ...round(() => false), q: {} }
    expect(buildMission(full, p, 20, EXAM - 22).extra).toBe(20)
    expect(buildMission(full, p, 20, EXAM - 21)).toMatchObject({ extra: 0, fresh: [] })
    expect(dayOf(full, p, 20, EXAM - 21)).toMatchObject({ state: 'free', text: 'A timed test is good practice now.' })
  })

  it('are no more than can come back in the last three weeks if they go wrong', () => {
    // half of everything was wrong: those weeks have no room for more
    let i = 0
    const p = { ...round(() => i++ % 2 === 0), q: {} }
    expect(new Set(p.attempts.filter((a) => a.correct === false).map((a) => a.qid)).size).toBeGreaterThan(19 * 10)
    expect(buildMission(full, p, 10, TODAY).extra).toBe(0)
    expect(buildMission(full, p, 50, TODAY).extra).toBeGreaterThan(0)
    // who asks for more gets them
    expect(buildMission(full, p, 10, TODAY, undefined, true).extra).toBe(10)
  })
})

describe('a student who does her twenty every day, and one who does thirty', () => {
  /** 65% right on the first try and 85% in revision, sure about a third and guessing a quarter; the last two days she rests */
  function play(goal: number) {
    const all = everything.questions.filter((q) => isScorable(q) && !isExtra(q))
    const extra = new Set(everything.questions.filter(isExtra).map((q) => q.id))
    let seed = 11
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const met = new Set<string>()
    const answer = (p: Progress, qs: Question[], t: number) =>
      qs.reduce((acc, q, i) => {
        const right = random() < (met.has(q.id) ? 0.85 : 0.65)
        met.add(q.id)
        const c = random()
        const confidence: Confidence = c < 0.35 ? 'sure' : c < 0.75 ? 'fair' : 'guess'
        return applyAnswer(acc, q, right ? q.answer! : wrongOf(q), confidence, 'practice', t + i * 60_000)
      }, p)
    const days: { morning: Day; evening?: Day; part?: Day; waiting: number; line: ReturnType<typeof planText>; chapters: number; left: number; extra: number }[] = []
    const touched = new Set<string>()
    let p = emptyProgress()
    vi.useFakeTimers({ now: NOW })
    for (let d = 0; d <= 149; d++) {
      const t = NOW + d * DAY
      vi.setSystemTime(t)
      const look = () => dayOf(everything, p, goal, TODAY + d)
      const morning = look()
      const line = planText(planOf(everything, p, TODAY + d), goal)
      const set = [...morning.mission.due, ...morning.mission.fresh]
      // every fourth day (and on the last with a set) she stops three questions before the end, looks, and goes on later
      const closely = d % 4 === 0 || TODAY + d === EXAM - STOP_DAYS - 1
      let part: Day | undefined
      if (morning.state === 'set') {
        p = answer(p, closely ? set.slice(0, -3) : set, t)
        if (closely) {
          part = look()
          p = answer(p, [...part.mission.due, ...part.mission.fresh], t + 3_600_000)
        }
        for (const q of set) touched.add(q.topic)
      }
      const evening = closely ? look() : undefined
      const extras = [...met].filter((id) => extra.has(id)).length
      days.push({ morning, part, evening, waiting: morning.mission.backlog, line, chapters: touched.size, left: all.length - (met.size - extras), extra: extras })
    }
    const from = EXAM - SWEEP_DAYS
    const wrong = new Set(p.attempts.filter((a) => a.correct === false && dayNumber(a.t) < from).map((a) => a.qid))
    const again = new Set(p.attempts.filter((a) => dayNumber(a.t) >= from).map((a) => a.qid))
    return { days, all: all.length, wrong: wrong.size, lost: [...wrong].filter((id) => !again.has(id)).length }
  }

  it.each([20, 30])('goal %i: Today never says she is behind, the days end, and the last ones are calm', { timeout: 60_000 }, (goal) => {
    const { days, all, wrong, lost } = play(goal)
    const says = (d?: Day) => (d ? [d.title, d.headline, d.text, d.revise].join(' ') : '')
    const on = (month: number, day: number) => days[dayNumber(new Date(2027, month - 1, day, 9).getTime()) - TODAY]
    if (process.env.SIM) console.log(goal, days.map((x, d) => (d % 7 ? '' : `${d}:${x.waiting}`)).filter(Boolean).join(' '), { all, wrong, lost })

    // day 1: all new, and one sentence on what comes tomorrow
    expect(days[0].morning).toMatchObject({ state: 'set', title: 'Ready when you are.', headline: `${goal} questions, picked for you`, text: 'The first set is all new. From tomorrow, revision comes first.', part: [] })
    // day 2: yesterday's mistakes first, and as much new
    expect(days[1].morning).toMatchObject({ headline: `${goal} questions, picked for you`, text: '' })
    expect(days[1].morning.part.length).toBeGreaterThan(0)
    expect(days[1].morning.mission.fresh.length).toBeGreaterThanOrEqual(goal / 4)

    for (const [d, x] of days.entries()) {
      const daysLeft = EXAM - TODAY - d
      // no number on Today or on the Revise tab is larger than a day's set
      for (const n of (says(x.morning) + says(x.part) + says(x.evening)).match(/\d+/g) ?? []) expect(Number(n)).toBeLessThanOrEqual(goal)
      expect(x.morning.part.length).toBeLessThanOrEqual(goal)
      expect(x.line.behind).toBe('')
      if (daysLeft <= STOP_DAYS) continue
      if (x.morning.state === 'free') continue
      const size = x.morning.size
      expect(x.morning.state).toBe('set')
      expect(x.morning.headline).toBe(`${size} question${size === 1 ? '' : 's'}, picked for you`)
      // three short of the end the set holds three; after them the day is done
      if (x.part && size > 3) expect(x.part).toMatchObject({ state: 'left', headline: '3 questions left today', size: 3 })
      if (x.evening) {
        expect(x.evening).toMatchObject({ state: 'done', headline: 'Today’s set is done.', text: 'Come back tomorrow.', part: [] })
        expect(x.evening.size).toBeLessThanOrEqual(10)
      }
      // until 10 April the set is full, and what waits stays within two days of it
      if (daysLeft > FIRST_PASS_ENDS) {
        expect(x.waiting).toBeLessThanOrEqual(goal * 2)
        if (days[Math.max(0, d - 1)].left >= goal) expect(size).toBe(goal)
      }
    }

    // days 8, 31 and 1 April: revision and new questions, in the same calm words
    for (const x of [days[7], days[30], on(4, 1)]) expect(x.morning.revise).toMatch(/^Questions you got wrong, left blank|^The \d+ that matter most today\. The others wait their turn\.$/)
    expect(days[29].chapters).toBe(everything.subjects.flatMap((s) => s.topics).filter((t) => everything.questions.some((q) => q.topic === t.id && isScorable(q))).length)
    // the plan holds what it promises: nearly everything met by 10 April
    expect(on(4, 10).left / all).toBeLessThanOrEqual(0.02)

    // extra questions come only when the first round is over, and the words go on without a number of them
    for (const [d, x] of days.entries()) if (d > 0 && days[d - 1].left > goal) expect(x.morning.mission.extra).toBe(0)
    expect(on(4, 20).extra).toBeGreaterThan(20)
    expect(on(4, 20).line.pace).toBe('First round done. From here on: revision first, extra questions when there is room, and a timed test now and then.')
    expect(on(5, 20).extra).toBe(on(5, 1).extra)

    // from 2 May everything that was ever wrong comes back, before the last two days
    expect(on(5, 1).morning.mission.sweep).toBe(0)
    expect(on(5, 2).line.pace).toBe('These last weeks are for what you got wrong before.')
    expect(on(5, 2).morning.revise).toMatch(/you missed once: in the last three weeks everything you ever got wrong comes back\.$/)
    expect(wrong).toBeGreaterThan(100)
    expect(lost).toBe(0)

    expect(on(5, 20).morning.state).toBe('set')
    for (const d of [21, 22]) {
      expect(on(5, d).morning).toMatchObject({ state: 'stop', title: 'Nearly there.', headline: 'Read the last day list. Then stop.', text: `${goal} questions, if you want them`, part: [] })
      expect(on(5, d).line).toEqual({ days: d === 21 ? '2 days to Prelims' : '1 day to Prelims', pace: '', behind: '' })
    }
    expect(on(5, 23).morning).toMatchObject({ state: 'exam', title: 'Prelims is today.', headline: '', text: 'Good luck. You have done the work.', part: [] })
    expect(on(5, 24).morning).toMatchObject({ state: 'over', title: 'Prelims is over.', headline: '', text: 'Rest first. When you plan again, set the new date in Me.', part: [] })
  })
})

describe('quick 10 and the streak', () => {
  it('prefers untried questions, then falls back to any', () => {
    const tried = answerAll(scorable.slice(0, -10), (q) => q.answer!, NOW)
    expect(quickSet(index.questions, tried).map((q) => q.id).sort()).toEqual(scorable.slice(-10).map((q) => q.id).sort())
    // with only a few left, all of those are in it
    const few = answerAll(scorable.slice(0, -4), (q) => q.answer!, NOW)
    const ids = quickSet(index.questions, few).map((q) => q.id)
    expect(new Set(ids).size).toBe(10)
    expect(ids).toEqual(expect.arrayContaining(scorable.slice(-4).map((q) => q.id)))
    const all = answerAll(scorable, (q) => q.answer!, NOW)
    expect(quickSet(index.questions, all)).toHaveLength(10)
    // a chapter with one question gives a set of one, a chapter without any an empty one
    const small = index.subjects.flatMap((s) => s.topics.map((t) => index.inTopic(s.id, t.id).filter(isScorable)))
    for (const list of small) expect(quickSet(list, emptyProgress())).toHaveLength(Math.min(10, list.length))
  })

  it('gives the extra questions their turn after the first round', () => {
    const full = indexBank(withExtra(planned))
    const own = full.questions.filter((q) => isScorable(q) && q.topic === '16')
    const first = own.filter((q) => !isExtra(q))
    expect(quickSet(own, emptyProgress()).some(isExtra)).toBe(false)
    const p = answerAll(first.slice(4), (q) => q.answer!, NOW)
    const set = quickSet(own, p)
    expect(set.filter((q) => !isExtra(q)).map((q) => q.id).sort()).toEqual(first.slice(0, 4).map((q) => q.id).sort())
    expect(set).toHaveLength(10)
  })

  it('counts days in a row, ending today or yesterday', () => {
    const on = (d: number): Attempt => ({ qid: 'x', t: NOW - d * DAY, choice: 'a', correct: true, confidence: 'sure', mode: 'practice' })
    expect(streak({ ...emptyProgress(), attempts: [on(2), on(1)] }, TODAY)).toMatchObject({ current: 2, best: 2, today: 0, atRisk: true })
    expect(streak({ ...emptyProgress(), attempts: [on(5), on(4), on(3), on(0)] }, TODAY)).toMatchObject({ current: 1, best: 3, today: 1, atRisk: false })
    expect(streak(emptyProgress(), TODAY)).toMatchObject({ current: 0, best: 0 })
  })
})
