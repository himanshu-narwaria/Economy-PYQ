import { describe, expect, it } from 'vitest'
import type { ChapterNotes, Question } from '../types'
import { indexBank } from './bank'
import { realBank } from './fixtures'
import { articlesIn, BY_HAND, noteToRead, notInNotes, rankNotes } from './readAgain'

const basis = 'Example source'
/** A made-up chapter: two points on one topic, so that the topic alone cannot tell them apart. */
const notes = (): ChapterNotes => ({
  chapter: '15',
  asOf: '2026-12-26',
  about: '',
  howAsked: '',
  points: [
    { id: 'k15-1', point: '15.4', text: 'Speaker: elected by the **Lok Sabha** and removed by its resolution after fourteen days of notice.', basis: 'Article 94' },
    { id: 'k15-2', point: '15.4', text: 'Quorum: **one-tenth** of the members of a House. Without it the sitting is suspended (Article 100).', basis: 'Article 100(3)' },
    { id: 'k15-3', point: '15.8', text: 'Money Bill (Article 110): starts only in the **Lok Sabha**; the Rajya Sabha has fourteen days for it.', basis: 'Articles 109, 110' },
    { id: 'k15-4', point: '15.9', text: 'Joint sitting (Article 108): for ordinary Bills only.', basis: 'Article 108' },
  ],
  tables: [
    {
      id: 't15-1',
      title: 'Motions side by side',
      columns: ['Motion', 'Moved against'],
      rows: [
        ['Censure motion', 'One Minister or the whole Council'],
        ['Calling attention', 'Nobody: it asks a Minister for a statement'],
      ],
      basis,
    },
  ],
  traps: [{ id: 'x15-1', point: '15.9', wrong: 'The Chairman of the Rajya Sabha presides over a joint sitting.', right: 'The Speaker of the Lok Sabha does.', basis }],
  changes: [],
  cards: [],
})
const ask = (stem: string, right: string, extra: Partial<Question> = {}): Question => ({
  id: 'n15-1',
  kind: 'new',
  stem,
  options: { a: right, b: 'None of these', c: 'All of these', d: 'It cannot be said' },
  answer: 'a',
  answerStatus: 'ai-checked',
  subject: '4',
  topic: '15',
  format: 'direct',
  explanation: '',
  ...extra,
})

describe('the note to read again after a wrong answer', () => {
  it('finds the Articles a text names, those between two of them too, and no other numbers', () => {
    expect(articlesIn('Articles 93 to 96, 100(3) and 243ZG')).toEqual(['93', '94', '95', '96', '100', '243ZG'])
    expect(articlesIn('Article 110(1)(a) read with Article 117')).toEqual(['110', '117'])
    expect(articlesIn('The 42nd Amendment of 1976 gave 10 duties; section 8 of the Act')).toEqual([])
  })

  it('goes by what the question says, not by its topic alone', () => {
    // both are on topic 15.4
    expect(noteToRead(notes(), ask('How many members must be present for a sitting?', 'One-tenth of the members, the quorum', { point: '15.4' }))).toMatchObject({ kind: 'point', id: 'k15-2' })
    expect(noteToRead(notes(), ask('Who can remove the Speaker?', 'The Lok Sabha, by a resolution after fourteen days of notice', { point: '15.4' }))).toMatchObject({ id: 'k15-1' })
    // and the best note may be on another topic than the question
    expect(noteToRead(notes(), ask('Which House can a Money Bill under Article 110 start in?', 'Only the Lok Sabha', { point: '15.4' }))).toMatchObject({ id: 'k15-3' })
  })

  it('takes a trap with what is true, or the one row of a table that fits', () => {
    expect(noteToRead(notes(), ask('Who presides over a joint sitting of the two Houses?', 'The Speaker', { point: '15.9' }))).toMatchObject({ kind: 'trap', id: 'x15-1', right: 'The Speaker of the Lok Sabha does.' })
    expect(noteToRead(notes(), ask('Against whom can a censure motion be moved?', 'A Minister or the whole Council of Ministers'))).toMatchObject({
      kind: 'table',
      id: 't15-1',
      text: 'Motions side by side',
      row: [
        ['Motion', 'Censure motion'],
        ['Moved against', 'One Minister or the whole Council'],
      ],
    })
  })

  it('gives none when nothing fits well, also when a note has the same topic', () => {
    expect(noteToRead(notes(), ask('In which year was the first general election held?', '1951', { point: '15.8' }))).toBeUndefined()
    expect(noteToRead(undefined, ask('Who presides over a joint sitting?', 'The Speaker'))).toBeUndefined()
    const bare = { chapter: '15', asOf: '2026-12-26', about: 'a', howAsked: 'b' } as unknown as ChapterNotes
    expect(rankNotes(bare, ask('Who presides over a joint sitting?', 'The Speaker'))).toEqual([])
  })

  it('takes no note that is about a wrong option', () => {
    const acts = notes()
    acts.points = [
      { id: 'k15-1', point: '15.4', text: '**Pitt’s India Act, 1784:** a Board of Control over the Governor General and the government of Bengal.', basis },
      { id: 'k15-2', point: '15.8', text: '**Charter Acts:** 1813 opened the trade. 1833 made him Governor General of India.', basis },
    ]
    const q = ask('Which Act made the Governor General of Bengal the Governor General of India?', 'The Charter Act of 1833', { point: '15.4' })
    q.options = { a: 'The Charter Act of 1833', b: 'The Pitt’s India Act', c: 'The Charter Act of 1793', d: 'The Regulating Act' }
    expect(rankNotes(acts, q).map((n) => n.id)).not.toContain('k15-1')
    expect(noteToRead(acts, q)).toMatchObject({ id: 'k15-2' })
    // the same note is right when its heading names the answer, or when it also names the right answer
    expect(noteToRead(acts, { ...q, answer: 'b' })).toMatchObject({ id: 'k15-1' })
    acts.points[0].text += ' Unlike the Act of 1833.'
    expect(rankNotes({ ...acts }, q).map((n) => n.id)).toContain('k15-1')
  })

  it('takes the note its writer set before all matching by words, and none when there is none', () => {
    // by its words it is the quorum
    const q = ask('How many members must be present for a sitting?', 'One-tenth of the members, the quorum', { point: '15.4' })
    expect(noteToRead(notes(), { ...q, note: 'k15-4' })).toMatchObject({ kind: 'point', id: 'k15-4' })
    expect(noteToRead(notes(), { ...q, note: 'x15-1' })).toMatchObject({ kind: 'trap', right: 'The Speaker of the Lok Sabha does.' })
    expect(noteToRead(notes(), { ...q, note: null })).toBeUndefined()
    // of a table the row that fits best
    for (const [stem, right, row] of [
      ['Against whom can a censure motion be moved?', 'The whole Council of Ministers', 'Censure motion'],
      ['What does a member do who wants a statement of a Minister?', 'Calling attention', 'Calling attention'],
    ])
      expect(noteToRead(notes(), ask(stem, right, { note: 't15-1' }))?.row?.[0]).toEqual(['Motion', row])
    // but only a row that is clearly the right one: when the words fit two rows, the table without a row
    const both = noteToRead(notes(), ask('Which of these is moved against a Minister: a censure motion or calling attention?', 'Only the first', { note: 't15-1' }))
    expect(both).toMatchObject({ id: 't15-1', text: 'Motions side by side' })
    expect(both?.row).toBeUndefined()
    // also one that has a wrong option in its heading: whoever set it has read it
    const wrong = ask('Who presides?', 'The Speaker', { note: 'k15-2' })
    wrong.options.b = 'Quorum'
    expect(noteToRead(notes(), wrong)).toMatchObject({ id: 'k15-2' })
    // a note that is no longer there: by the words again
    expect(noteToRead(notes(), { ...q, note: 'k15-99' })).toMatchObject({ id: 'k15-2' })
  })

  it('knows when the notes do not have the point, so that they are not offered', () => {
    const q = ask('In which year was the first general election held?', '1951')
    expect(notInNotes({ ...q, note: null })).toBe(true)
    expect(notInNotes({ ...q, id: '2024-gs-072' })).toBe(true)
    // nobody has said so: the screen offers the chapter
    expect(notInNotes(q)).toBe(false)
    expect(notInNotes({ ...q, note: 'k15-1' })).toBe(false)
  })

  it('uses what was set by hand, and all of that still exists', () => {
    const bank = indexBank(realBank)
    for (const [id, note] of Object.entries(BY_HAND)) {
      const q = bank.byId.get(id)!
      expect(q, id).toBeDefined()
      expect(noteToRead(realBank.notes?.[q.topic], q, bank.inTopic(q.subject, q.topic))?.id ?? null, id).toBe(note)
    }
  })

  it('works with every question and all notes there are', () => {
    const bank = indexBank(realBank)
    for (const q of realBank.questions) {
      const own = realBank.notes?.[q.topic]
      const note = noteToRead(own, q, bank.inTopic(q.subject, q.topic))
      if (!note) continue
      expect(Number.isFinite(note.score), q.id).toBe(true)
      const list = { point: own!.points, trap: own!.traps, table: own!.tables }[note.kind]
      expect(list.some((x) => x.id === note.id), q.id).toBe(true)
    }
  })
})
