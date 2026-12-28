import type { Bank, ChapterNotes, NoteCard } from '../types'
import { fullBank } from './fixtures'

/** For tests only: small notes for two chapters, so that a test does not depend on which notes are written. */

const card = (id: string, type: NoteCard['type'], front: string, back: string, point?: string): NoteCard => ({ id, type, front, back, basis: 'Constitution of India', ...(point ? { point } : {}) })

export const notes15: ChapterNotes = {
  chapter: '15',
  asOf: '2026-12-26',
  about: 'The Lok Sabha decides on money; on everything else the two Houses are nearly equal.',
  howAsked: 'Who may do what (2018 Q31).',
  points: [
    { id: 'k15-1', point: '15.1', text: 'Parliament consists of the **President** and **two Houses** (Article 79).', basis: 'Article 79' },
    { id: 'k15-2', point: '15.11', text: 'The decision of the **Speaker** on a Money Bill is final (Article 110).', basis: 'Article 110' },
    { id: 'k15-3', point: '15.12', text: 'The President may call a **joint sitting** when the Houses disagree (Article 108).', basis: 'Article 108', quote: 'the President may notify' },
    { id: 'k15-4', point: '15.20', text: 'Not more than **six months** may pass between two sessions (Article 85).', basis: 'Article 85' },
    { id: 'k15-5', point: '15.12', text: 'The Speaker presides over the sittings of both Houses together.', basis: 'Article 118' },
  ],
  tables: [
    { id: 't15-1', title: 'Three kinds of Bills', columns: ['', 'Ordinary Bill', 'Money Bill'], rows: [['Where it starts', 'Either House', '**Lok Sabha** only'], ['Joint sitting', 'Possible', '']], basis: 'Articles 107 to 110' },
  ],
  traps: [
    { id: 'x15-1', point: '15.12', wrong: 'The Chairman of the Rajya Sabha presides over a joint sitting.', right: 'The **Speaker** presides.', basis: 'Article 118' },
    { id: 'x15-2', wrong: 'Every Bill about taxes is a Money Bill.', right: 'Only if it has nothing else in it.', basis: 'Article 110' },
  ],
  changes: [{ id: 'g15-1', before: 'The Act of 1961 is in force.', now: 'The Income-tax Act, 2025 has replaced it.', date: '1 April 2026', basis: 'https://egazette.gov.in/' }],
  cards: [
    card('c15-1', 'article', 'Which Article: joint sitting?', '**Article 108.**', '15.12'),
    card('c15-2', 'number', 'How long may the Rajya Sabha keep a Money Bill?', '**14 days.**', '15.11'),
    card('c15-3', 'where', 'Zero hour: Constitution, law, rule or convention?', 'A convention.', '15.8'),
    ...Array.from({ length: 15 }, (_, i) => card(`c15-${i + 4}`, i % 2 ? 'term' : 'list', `Term ${i + 4}?`, `Meaning ${i + 4}`)),
  ],
}

export const notes13: ChapterNotes = {
  chapter: '13',
  asOf: '2026-12-26',
  about: 'Heads in name.',
  howAsked: 'Who elects whom.',
  points: [{ id: 'k13-1', point: '13.1', text: 'Water disputes between States are for a tribunal (Article 262), not Article 1262.', basis: 'Article 262' }],
  tables: [],
  traps: [],
  changes: [{ id: 'g13-1', before: 'Courts may set time limits.', now: 'Courts cannot set a fixed timeline.', date: '20 November 2025', basis: 'Special Reference No. 1 of 2025' }],
  cards: [card('c13-1', 'case', 'Repeated ordinances?', 'D.C. Wadhwa'), card('c13-2', 'article', 'Pardon?', 'Article 72'), card('c13-3', 'article', 'Ordinance?', 'Article 123')],
}

/** The app's questions with these notes; every other chapter is still without notes. */
export const bankWithNotes = (notes: Bank['notes'] = { '13': notes13, '15': notes15 }): Bank => ({ ...fullBank(2), notes })
