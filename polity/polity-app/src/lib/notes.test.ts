import { describe, expect, it } from 'vitest'
import type { ChapterNotes, QState } from '../types'
import { indexBank } from './bank'
import { realBank } from './fixtures'
import { bankWithNotes, notes13, notes15 } from './noteFixtures'
import {
  allChanges,
  blanks,
  changeDate,
  chapterById,
  chapters,
  hiddenKeys,
  isLearnt,
  markWords,
  nextToLearn,
  openedAt,
  pastChanges,
  pieces,
  plain,
  searchNotes,
} from './notes'
import { emptyProgress } from './progressData'

const bank = indexBank(bankWithNotes())
const withRecords = (q: Record<string, QState>) => ({ ...emptyProgress(), q })
const NOW = new Date(2026, 11, 26)

describe('the chapters and their notes', () => {
  it('has all chapters in the order of the units, with or without notes', () => {
    const list = chapters(bank)
    expect(list).toHaveLength(realBank.taxonomy.subjects.reduce((n, s) => n + s.topics.length, 0))
    expect(list.filter((c) => c.notes).map((c) => c.id).sort()).toEqual(['13', '15'])
    // a bank from before there were notes at all
    expect(chapters(indexBank({ ...realBank, notes: undefined })).every((c) => !c.notes)).toBe(true)
  })

  it('takes notes in which a list is missing', () => {
    const bare = { chapter: '15', asOf: '2026-12-26', about: 'a', howAsked: 'b' } as unknown as ChapterNotes
    const b = indexBank(bankWithNotes({ '15': bare }))
    expect(chapterById(b, '15')!.notes).toMatchObject({ points: [], tables: [], traps: [], changes: [], cards: [] })
    expect(searchNotes(b, 'joint sitting').every((h) => h.kind === 'topic' || h.kind === 'chapter')).toBe(true)
    expect(allChanges(b)).toEqual([])
  })

  it('offers next the chapter UPSC asks most among those not learnt, and none when all are', () => {
    const p = emptyProgress()
    expect(nextToLearn(bank, p)).toMatchObject({ chapter: { id: '15' }, opened: false, learnt: 0, total: 2 })
    const learnt = withRecords({ ch15: { mastered: true, first: 1 }, ch13: { first: 5 } })
    expect(isLearnt(learnt, '15')).toBe(true)
    expect(openedAt(learnt, '13')).toBe(5)
    expect(nextToLearn(bank, learnt)).toMatchObject({ chapter: { id: '13' }, opened: true, learnt: 1 })
    expect(nextToLearn(bank, withRecords({ ch15: { mastered: true }, ch13: { mastered: true } }))).toBeNull()
  })
})

describe('bold words', () => {
  it('cuts a text at them and leaves lone stars alone', () => {
    expect(pieces('It has **250** members, **12 nominated**.')).toEqual([
      { text: 'It has ', bold: false },
      { text: '250', bold: true },
      { text: ' members, ', bold: false },
      { text: '12 nominated', bold: true },
      { text: '.', bold: false },
    ])
    expect(pieces('a ** b')).toEqual([{ text: 'a ** b', bold: false }])
    expect(plain('**Article 108.** The President')).toBe('Article 108. The President')
    expect(pieces('')).toEqual([])
  })

  /** a point as recall mode shows it, with [ ] around what it hides */
  const recall = (text: string) => pieces(text).map((p, i) => (blanks(text).has(i) ? `[${p.text}]` : p.text)).join('')

  it('recall mode leaves what a point or a sentence is about in sight', () => {
    // a label, at the beginning or in the middle, with the colon inside or after it
    expect(recall('**Who holds it:** Articles 15 and 16 speak of **citizens**.')).toBe('Who holds it: Articles 15 and 16 speak of [citizens].')
    expect(recall('**Article 13**: law includes **custom**. **In the States:** the **Governor**.')).toBe('Article 13: law includes [custom]. In the States: the [Governor].')
    expect(recall('**Responsible to which House?** To the **Lok Sabha**.')).toBe('Responsible to which House? To the [Lok Sabha].')
    // in the middle of a sentence a bold part before a colon is an answer
    expect(recall('**Size:** the Rajya Sabha has **250**. It is **never dissolved**: one-third retires every second year.')).toBe(
      'Size: the Rajya Sabha has [250]. It is [never dissolved]: one-third retires every second year.',
    )
    expect(recall('**Article 131** is for disputes **between governments only**: Centre and State, or State and State.')).toBe(
      'Article 131 is for disputes [between governments only]: Centre and State, or State and State.',
    )
    expect(recall('**Origin:** 1977. The **86th Amendment** added the **eleventh**: a **parent or guardian** and the education of a child.')).toBe(
      'Origin: 1977. The [86th Amendment] added the [eleventh]: a [parent or guardian] and the education of a child.',
    )
    // what the point begins with
    expect(recall('**Article 43B** asks the State to promote **voluntary** formation.')).toBe('Article 43B asks the State to promote [voluntary] formation.')
    // what a later sentence begins with, when it hides something else too
    expect(recall('Rules. **Demands for grants** go only to the **Lok Sabha**.')).toBe('Rules. Demands for grants go only to the [Lok Sabha].')
    expect(recall('Rules. **One-tenth** of the members can demand a sitting.')).toBe('Rules. [One-tenth] of the members can demand a sitting.')
    // a bold sentence of its own, and a "No" at the beginning
    expect(recall('It has **14 days**. **No joint sitting.** **No Minister** sits in it.')).toBe('It has [14 days]. No joint sitting. No Minister sits in it.')
    expect(recall('It has **14 days**. The **Speaker decides**.')).toBe('It has [14 days]. The Speaker decides.')
    // after a colon the bold part is the answer
    expect(recall('Who heads it. State: **Chief Minister**. District: **Collector**.')).toBe('Who heads it. State: [Chief Minister]. District: [Collector].')
    // short forms do not end a sentence
    expect(recall('It was Dr. **Ambedkar** who called Article 32 the **heart** of it.')).toBe('It was Dr. [Ambedkar] who called Article 32 the [heart] of it.')
    expect(recall('No bold words.')).toBe('No bold words.')
  })

  it('recall mode hides these, table cells after the first that hold something, and the truth of each trap', () => {
    expect(hiddenKeys(notes15)).toEqual(['k15-1:1', 'k15-1:3', 'k15-2:1', 'k15-3:1', 'k15-4:1', 't15-1:0:1', 't15-1:0:2', 't15-1:1:1', 'x15-1', 'x15-2'])
  })
})

describe('what changed after the book', () => {
  it('reads the day out of the words', () => {
    expect(changeDate('20 November 2025', NOW)).toBe(20251120)
    expect(changeDate('November 2025', NOW)).toBe(20251100)
    expect(changeDate('Sept 2023', NOW)).toBe(20230900)
    expect(changeDate('in force from 1st April 2026', NOW)).toBe(20260401)
    expect(changeDate('2026-01-31', NOW)).toBe(20260131)
    expect(changeDate('2025', NOW)).toBe(20250000)
    expect(changeDate('early 2026', NOW)).toBe(20260000)
    expect(changeDate('July and October 2024', NOW)).toBe(20241000)
    // of several dates the latest that has come
    expect(changeDate('16 April 2026 and 12 December 2026', NOW)).toBe(20261212)
    expect(changeDate('passed on 3 March 2025, in force from 1 July 2027', NOW)).toBe(20250303)
    expect(changeDate('hearing in January 2027', NOW)).toBe('future')
    expect(changeDate('27 December 2026', NOW)).toBe('future')
    expect(changeDate('not dated', NOW)).toBe(0)
  })

  it('lists those of the notes, newest first, and at the end what has no date and what is still to come', () => {
    const change = (id: string, date: string) => ({ id, before: 'a', now: 'b', date, basis: 'c' })
    const base = bankWithNotes({
      '13': { ...notes13, changes: [...notes13.changes, change('g13-2', 'January 2027'), change('g13-3', 'soon')] },
      '15': { ...notes15, changes: [...notes15.changes, change('g15-2', '1 December 2026, in force from 1 July 2027')] },
    })
    // a line in the explanation of a question belongs to the question alone
    const questions = base.questions.map((q) => ({ ...q, explanation: '**What changed after the book:** On 20 December 2026 this Act was repealed.' }))
    const list = allChanges(indexBank({ ...base, questions, builtAt: NOW.toISOString() }))
    expect(list.map((c) => [c.day, c.chapter.id, c.note.id])).toEqual([
      [20261201, '15', 'g15-2'],
      [20260401, '15', 'g15-1'],
      [20251120, '13', 'g13-1'],
      [0, '13', 'g13-3'],
      ['future', '13', 'g13-2'],
    ])
  })
})

describe('past UPSC questions touched by a change', () => {
  const base = bankWithNotes()
  const [a, b, c, d] = base.questions.filter((q) => q.kind === 'upsc')
  const texts = new Map([
    [a.id, 'The rule ended. The question names its year, so the answer stays (b).'],
    [b.id, 'New rules apply. If asked today, only 1 and 2 would be correct: (a).'],
    [c.id, 'The Act was replaced. If asked today, the answer would be the same.'],
  ])
  const made = indexBank({
    ...base,
    questions: base.questions.map((q, i) => ({
      ...q,
      explanation: q === d ? '**What changed after the book:** A line of the chapter list.' : texts.has(q.id) ? `Why.\n\n**What changed since:** ${texts.get(q.id)}\n\nMore.` : 'Why.',
      ...(q.kind === 'upsc' ? { year: 2016 + (i % 10) } : {}),
    })),
  })

  it('first those that say what the answer would be today, then the newest papers', () => {
    const list = pastChanges(made)
    expect(list.map((x) => x.today)).toEqual([true, true, false])
    expect(new Set(list.slice(0, 2).map((x) => x.question.id))).toEqual(new Set([b.id, c.id]))
    expect(list[0].question.year!).toBeGreaterThanOrEqual(list[1].question.year!)
    expect(list[2]).toMatchObject({ question: { id: a.id }, chapter: { id: a.topic }, text: texts.get(a.id) })
  })

  it('stays apart from the list of the chapters', () => {
    expect(allChanges(made).map((x) => x.note.id).sort()).toEqual(['g13-1', 'g15-1'])
    expect(pastChanges(made).some((x) => x.question.id === d.id)).toBe(false)
  })

  it('finds every such paragraph in the real questions', () => {
    const said = realBank.questions.filter((q) => q.explanation?.includes('What changed since:'))
    expect(pastChanges(indexBank(realBank)).map((x) => x.question.id).sort()).toEqual(said.map((q) => q.id).sort())
  })
})

describe('search in the notes', () => {
  const ids = (text: string) => searchNotes(bank, text).map((h) => h.id)

  it('finds an Article by its number, and not a longer number that begins the same', () => {
    expect(ids('Article 262')).toContain('k13-1')
    expect(ids('Article 1262')).toEqual(['k13-1'])
    expect(ids('Article 26')).not.toContain('k13-1')
    expect(ids('article 108')).toEqual(['topic-15.12', 'k15-3', 'k15-5', 'c15-1'])
  })

  it('puts a note that has the words in its heading before one that only mentions them', () => {
    const point = (id: string, text: string) => ({ ...notes15.points[0], id, text })
    const b = indexBank(bankWithNotes({ '15': { ...notes15, points: [point('k15-1', '**Uniform code:** a State law may differ under Article 254(2).'), point('k15-2', '**Conflict on the Concurrent List (Article 254):** the law of Parliament prevails.')] } }))
    expect(searchNotes(b, 'Article 254').map((h) => h.id).slice(0, 2)).toEqual(['k15-2', 'k15-1'])
  })

  it('finds words in points, tables, traps, changes and cards, side by side first', () => {
    const joint = searchNotes(bank, 'joint sitting')
    expect(joint.map((h) => h.id)).toEqual(expect.arrayContaining(['k15-3', 't15-1', 'x15-1', 'c15-1']))
    // the point that says 'both Houses together' is found by the topic it is on
    expect(joint.map((h) => h.id)).toContain('k15-5')
    expect(joint.map((h) => h.id)).not.toContain('k15-4')
    const table = joint.find((h) => h.id === 't15-1')!
    expect(table.line).toBe('Joint sitting · Possible')
    expect(table.link).toBe('/chapter/15?at=t15-1&q=joint+sitting')
    expect(ids('income-tax')).toContain('g15-1')
    expect(ids('zero hour')).toContain('c15-3')
    // no stars from the text
    expect(joint.some((h) => (h.title + h.line).includes('**'))).toBe(false)
  })

  it('finds chapters and topics also where no notes are written', () => {
    const hits = searchNotes(bank, 'preamble')
    expect(hits[0]).toMatchObject({ kind: 'chapter', link: '/chapter/5' })
    expect(searchNotes(bank, 'Money Bills').find((h) => h.kind === 'topic')!.link).toBe('/chapter/15?tab=topics&at=topic-15.11&q=Money+Bills')
  })

  it('finds nothing for too little, and nothing for words that are not there', () => {
    expect(ids('a')).toEqual([])
    expect(ids('  ')).toEqual([])
    expect(ids('zebra')).toEqual([])
    expect(ids('joint zebra')).toEqual([])
  })

  it('marks whole words only', () => {
    expect(markWords('Joint sittings of 1262 and 262.', ['joint', 'sitting', '262'])).toEqual([
      { text: 'Joint', hit: true },
      { text: ' ', hit: false },
      { text: 'sittings', hit: true },
      { text: ' of 1262 and ', hit: false },
      { text: '262', hit: true },
      { text: '.', hit: false },
    ])
  })
})
