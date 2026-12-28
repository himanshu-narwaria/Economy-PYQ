import type { CardType, NoteCard, Progress, QState } from '../types'
import type { BankIndex } from './bank'
import { chapters, isLearnt, openedAt, type Chapter } from './notes'
import { CARD_STEPS, dayNumber, examDay, isCardId, isDue, nextSrs, SWEEP_DAYS } from './srs'
import { actions, getProgress } from './store'

/**
 * Memory cards. What is known of a card is kept in the saved progress beside the questions' records, under the
 * card's id ("c13-4"), on a ladder like theirs but longer: 1, 3, 7, 21 and 60 days, never after the exam. Cards write no
 * answers into the log (`progress.attempts`), so they cannot count in accuracy or "answered today". A day with
 * enough of them does keep the streak (cardDays).
 */

export interface Card extends NoteCard {
  chapter: Chapter
}

export const ROUND = 15
/** new cards in a day: each one comes back four or five times, so more would bury the student a week later */
export const NEW_PER_DAY = 15
/** a card is shown at most this often in one round; after that it waits for tomorrow */
const SHOWINGS = 3
/** how many other cards come between a "Not yet" and the same card again */
const GAP = 4
const SECONDS = 15

export const CARD_KINDS: { type: CardType; name: string; one: string }[] = [
  { type: 'article', name: 'Articles', one: 'Article' },
  { type: 'where', name: 'Constitution, law, rule or convention?', one: 'Where it stands' },
  { type: 'case', name: 'Cases', one: 'Case' },
  { type: 'amendment', name: 'Amendments', one: 'Amendment' },
  { type: 'body', name: 'Bodies', one: 'Body' },
  { type: 'number', name: 'Numbers', one: 'Number' },
  { type: 'term', name: 'Terms', one: 'Term' },
  { type: 'list', name: 'Lists', one: 'List' },
]
export const kindName = (type: CardType): string => CARD_KINDS.find((k) => k.type === type)?.one ?? 'Card'

export { isCardId }

const cardsOf = new WeakMap<BankIndex, Card[]>()
export function allCards(bank: BankIndex): Card[] {
  let list = cardsOf.get(bank)
  if (!list) cardsOf.set(bank, (list = chapters(bank).flatMap((chapter) => (chapter.notes?.cards ?? []).map((c) => ({ ...c, chapter })))))
  return list
}

/** new: never answered; again: "Not yet" the last time; known: "Knew it" the last time it counted. */
export type CardState = 'new' | 'again' | 'known'

export function cardState(s: QState | undefined): CardState {
  if (s?.mastered) return 'known'
  if (!s?.srs) return 'new'
  return s.srs.box > 0 ? 'known' : 'again'
}

export interface CardTally {
  total: number
  known: number
  again: number
  due: number
}

export function tallyCards(cards: Card[], p: Progress, today: number): CardTally {
  const t: CardTally = { total: cards.length, known: 0, again: 0, due: 0 }
  for (const c of cards) {
    const s = p.q[c.id]
    const state = cardState(s)
    if (state !== 'new') t[state]++
    if (isDue(s, today)) t.due++
  }
  return t
}

const answeredOn = (s: QState): number => dayNumber(s.at?.srs ?? s.u ?? 0)

/** Cards answered today, and how many of them for the first time. Each card counts once, however often it was shown. */
export function cardsToday(p: Progress, today: number = dayNumber()): { done: number; fresh: number } {
  let done = 0
  let fresh = 0
  for (const [id, s] of Object.entries(p.q)) {
    if (!isCardId(id) || cardState(s) === 'new' || answeredOn(s) !== today) continue
    done++
    if (s.first !== undefined && dayNumber(s.first) === today) fresh++
  }
  return { done, fresh }
}

/** so many cards in a day are a day of study: they keep the streak without a question */
export const CARDS_FOR_STREAK = 10
/**
 * A day on which that many cards were answered has a record of its own ("day20814"), because a card remembers only
 * its last answer: the cards of today would otherwise take yesterday's away. Kept with the other records, so that
 * export, import, two tabs and reset need nothing more.
 */
const dayKey = (day: number): string => 'day' + day

/** The days on which cards alone keep the streak. */
export function cardDays(p: Progress): Set<number> {
  const days = new Set<number>()
  const counted = new Map<number, number>()
  for (const [id, s] of Object.entries(p.q)) {
    const day = id.match(/^day(\d+)$/)
    if (day && s.mastered) days.add(Number(day[1]))
    else if (isCardId(id) && cardState(s) !== 'new') counted.set(answeredOn(s), (counted.get(answeredOn(s)) ?? 0) + 1)
  }
  // cards of the same day from two devices reach the number only when they are merged
  for (const [day, n] of counted) if (n >= CARDS_FOR_STREAK) days.add(day)
  return days
}

/** Writes down that today has enough cards, or takes it back after an "Undo". */
function noteCardDay(): void {
  const p = getProgress()
  const today = dayNumber()
  const enough = cardsToday(p, today).done >= CARDS_FOR_STREAK
  if (enough !== !!p.q[dayKey(today)]?.mastered) actions.changeRecord(dayKey(today), () => ({ mastered: enough }))
}

/** How many cards have been met, for the text about a backup: "120 answers and 34 cards". */
export const cardsMet = (p: Progress): number => Object.entries(p.q).filter(([id, s]) => isCardId(id) && cardState(s) !== 'new').length

/** Cards that are due, the most urgent first: how late each is measured against the gap it was given. */
export function dueCards(cards: Card[], p: Progress, today: number): Card[] {
  const urgency = (c: Card) => {
    const s = p.q[c.id]!.srs!
    return (today - s.due + 1) / CARD_STEPS[Math.min(s.box, CARD_STEPS.length - 1)]
  }
  return cards.filter((c) => isDue(p.q[c.id], today)).sort((a, b) => urgency(b) - urgency(a))
}

/** One card of each chapter in turn: first the chapters the student has opened, then those UPSC asks most. */
function mixed(bank: BankIndex, cards: Card[], p: Progress): Card[] {
  const by = new Map<Chapter, Card[]>()
  for (const c of cards) by.set(c.chapter, [...(by.get(c.chapter) ?? []), c])
  const met = (c: Chapter) => isLearnt(p, c.id) || openedAt(p, c.id) !== undefined
  const asked = (c: Chapter) => bank.topicCount(c.subject.id, c.id)
  const piles = [...by.keys()].sort((a, b) => asked(b) - asked(a))
  const turns = (list: Chapter[]) => {
    const out: Card[] = []
    for (let i = 0; list.some((c) => by.get(c)!.length > i); i++) for (const c of list) if (by.get(c)![i]) out.push(by.get(c)![i])
    return out
  }
  return [...turns(piles.filter(met)), ...turns(piles.filter((c) => !met(c)))]
}

/** What to do today: every due card, then new ones up to the day's limit. In the last three weeks no new ones. */
export function todaysCards(bank: BankIndex, p: Progress, today: number = dayNumber()): { due: Card[]; fresh: Card[] } {
  const cards = allCards(bank)
  const daysLeft = (examDay(p.settings) ?? Infinity) - today
  const room = daysLeft >= 0 && daysLeft <= SWEEP_DAYS ? 0 : Math.max(0, NEW_PER_DAY - cardsToday(p, today).fresh)
  return { due: dueCards(cards, p, today), fresh: mixed(bank, cards.filter((c) => cardState(p.q[c.id]) === 'new'), p).slice(0, room) }
}

export type Drill = { kind: 'today' } | { kind: 'again' } | { kind: 'type'; type: CardType } | { kind: 'unit'; unit: string } | { kind: 'chapter'; chapter: string }

export function drillFromParams(p: URLSearchParams): Drill {
  const type = CARD_KINDS.find((k) => k.type === p.get('type'))?.type
  if (type) return { kind: 'type', type }
  if (p.get('unit')) return { kind: 'unit', unit: p.get('unit')! }
  if (p.get('chapter')) return { kind: 'chapter', chapter: p.get('chapter')! }
  return p.get('set') === 'again' ? { kind: 'again' } : { kind: 'today' }
}

export function drillLink(d: Drill): string {
  const p = new URLSearchParams()
  if (d.kind === 'type') p.set('type', d.type)
  else if (d.kind === 'unit') p.set('unit', d.unit)
  else if (d.kind === 'chapter') p.set('chapter', d.chapter)
  else if (d.kind === 'again') p.set('set', 'again')
  const s = p.toString()
  return '/cards/round' + (s ? '?' + s : '')
}

export function inDrill(d: Drill, c: Card, p: Progress): boolean {
  if (d.kind === 'type') return c.type === d.type
  if (d.kind === 'unit') return c.chapter.subject.id === d.unit
  if (d.kind === 'chapter') return c.chapter.id === d.chapter
  return d.kind === 'again' ? cardState(p.q[c.id]) === 'again' : true
}

/**
 * The cards of one round. Today's cards: due first, then new ones within the day's limit. A drill the student
 * picks is not held to that limit: due, not known yet, new, and at last the known ones that come back soonest;
 * cards already answered today wait behind the others. The drill of a chapter is the whole chapter.
 */
export function makeRound(bank: BankIndex, p: Progress, d: Drill, today: number = dayNumber()): string[] {
  if (d.kind === 'today') {
    const { due, fresh } = todaysCards(bank, p, today)
    return [...due, ...fresh].slice(0, ROUND).map((c) => c.id)
  }
  const cards = allCards(bank).filter((c) => inDrill(d, c, p))
  const state = (c: Card) => cardState(p.q[c.id])
  const waiting = cards.filter((c) => state(c) !== 'new' && !isDue(p.q[c.id], today))
  const again = waiting.filter((c) => state(c) === 'again')
  const isToday = (c: Card) => answeredOn(p.q[c.id]!) === today
  const soonest = (a: Card, b: Card) => (p.q[a.id]!.srs?.due ?? Infinity) - (p.q[b.id]!.srs?.due ?? Infinity) || 0
  const known = waiting.filter((c) => state(c) === 'known').sort(soonest)
  const list = [
    ...dueCards(cards, p, today),
    ...again.filter((c) => !isToday(c)),
    ...mixed(bank, cards.filter((c) => state(c) === 'new'), p),
    ...again.filter(isToday),
    ...known.filter((c) => !isToday(c)),
    ...known.filter(isToday),
  ]
  return list.slice(0, d.kind === 'chapter' ? undefined : ROUND).map((c) => c.id)
}

/** About how long some cards take, in minutes. */
export const minutes = (n: number): number => Math.max(1, Math.round((n * SECONDS) / 60))

// ---------------------------------------------------------------- one round

export interface RoundAnswer {
  id: string
  knew: boolean
  /** the card's record before this answer, for "undo" */
  was: Pick<QState, 'srs' | 'mastered' | 'first'>
}

export interface RoundView {
  /** the card on screen, or null when the round is over */
  id: string | null
  /** it was shown before in this round */
  repeat: boolean
  /** cards that will not be shown again */
  done: number
  total: number
}

/** Where a round stands, worked out from its cards and the answers so far. */
export function playRound(ids: string[], answers: Pick<RoundAnswer, 'id' | 'knew'>[]): RoundView {
  const queue = [...ids]
  const shown = new Map<string, number>()
  answers.forEach(({ id, knew }, i) => {
    const times = (shown.get(id) ?? 0) + 1
    shown.set(id, times)
    if (!knew && times < SHOWINGS) queue.splice(Math.min(i + 1 + GAP, queue.length), 0, id)
  })
  const rest = queue.slice(answers.length)
  const id = rest[0] ?? null
  return { id, repeat: id !== null && shown.has(id), done: ids.length - new Set(rest).size, total: ids.length }
}

/** The cards that were not known the first time they came. */
export function missedIn(answers: Pick<RoundAnswer, 'id' | 'knew'>[]): string[] {
  return [...new Set(answers.filter((a) => !a.knew).map((a) => a.id))]
}

/**
 * The record of a card after an answer. "Knew it" counts as "Fairly sure" on the questions' ladder: a new card
 * that was known at once is looked at again a week later. A retired card that is still known stays retired.
 */
export function scheduleCard(was: QState, knew: boolean, today: number, exam?: number): Pick<QState, 'srs' | 'mastered'> {
  if (knew && was.mastered && !was.srs) return { srs: undefined, mastered: true }
  return nextSrs(was, knew, knew ? 'fair' : null, today, exam, CARD_STEPS)
}

/** Saves an answer and gives back what is needed to undo it. */
export function answerCard(id: string, knew: boolean): RoundAnswer {
  let before: RoundAnswer['was'] = {}
  const exam = examDay(getProgress().settings)
  actions.changeRecord(id, (was) => {
    before = { srs: was.srs, mastered: was.mastered, first: was.first }
    return { ...scheduleCard(was, knew, dayNumber(), exam), first: was.first ?? Date.now() }
  })
  noteCardDay()
  return { id, knew, was: before }
}

export function undoCard(a: RoundAnswer): void {
  actions.changeRecord(a.id, () => ({ srs: a.was.srs, mastered: a.was.mastered, first: a.was.first }))
  noteCardDay()
}
