import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { bankFile, buildBank, holdBack, noteProblem, problemsOf, readBankFile } from '../../scripts/build-bank.mjs'
import type { Bank, IndexPoint, Question } from '../types'
import { indexBank, isExtra, isKept, newestFirst, sourceLabel, unpack, type BankTexts } from './bank'
import { applyFilter, bankLink, DEFAULT_FILTER, filterFromParams, filterToParams, placed, searchWords, textMatch, type Filter } from './filters'
import { fullBank, withExtra } from './fixtures'
import { emptyProgress } from './progressData'
import { isScorable } from './scoring'

const { bank, bad } = buildBank()
const index = indexBank(bank)
/** the UPSC questions alone: these numbers stay the same whatever is written later */
const upscBank = { ...bank, questions: bank.questions.filter((q) => q.kind === 'upsc') }
const upscIndex = indexBank(upscBank)

/** A correct new question, made up for the tests. */
const written = (extra: Partial<Question> = {}): Question => ({
  id: 'n10-1',
  kind: 'new',
  stem: 'Which body suggested a list of duties for citizens?',
  options: { a: 'Sarkaria Commission', b: 'Swaran Singh Committee', c: 'Verma Committee', d: 'Punchhi Commission' },
  answer: 'b',
  answerStatus: 'ai-checked',
  subject: '2',
  topic: '10',
  format: 'direct',
  explanation: 'The Swaran Singh Committee did.',
  point: '10.4',
  asOf: '2026-12-21',
  facts: [{ claim: 'The Swaran Singh Committee suggested the duties.', basis: 'https://www.india.gov.in' }],
  ...extra,
})

describe('the question bank', () => {
  it('has no problems, all 185 UPSC questions, and every chapter: the book’s and the added ones', () => {
    expect(bad).toEqual([])
    expect(index.total('upsc')).toBe(185)
    expect(index.subjects.map((s) => s.id)).toEqual(['1', '2', '3', '4', '5', '6', '7'])
    const chapters = index.subjects.flatMap((s) => s.topics)
    expect(chapters.map((t) => Number(t.id)).sort((a, b) => a - b)).toEqual(Array.from({ length: 31 }, (_, i) => i + 1))
    expect(chapters.filter((t) => t.added).length).toBeGreaterThan(0)
    // a page number is only ever given for a topic of the book
    for (const p of chapters.flatMap((t) => t.points)) if (p.added) expect(p.page).toBeNull()
  })

  it('puts every question in a chapter of its own unit, and on a topic of that chapter', () => {
    const inChapters = index.subjects.flatMap((s) => s.topics.flatMap((t) => index.inTopic(s.id, t.id)))
    expect(inChapters).toHaveLength(index.questions.length)
    expect(new Set(inChapters).size).toBe(index.questions.length)
    for (const q of bank.questions) if (q.point) expect(index.point(q.point)?.topic.id).toBe(q.topic)
  })

  it('leaves out the questions of an unseen paper until it is taken, but knows them by their number', () => {
    const withHeld = fullBank(18, 25)
    const before = indexBank(withHeld)
    const held = [...before.held(1), ...before.held(2)]
    expect(held).toHaveLength(50)
    expect(before.questions).toHaveLength(withHeld.questions.length - 50)
    for (const q of held) {
      expect(before.inTopic(q.subject, q.topic)).not.toContain(q)
      expect(before.byId.get(q.id)).toBe(q)
    }
    expect(indexBank(withHeld, '12').questions).toHaveLength(withHeld.questions.length)
  })

  it('the file the app reads is the one these data files make', () => {
    const shipped = readBankFile(readFileSync('public/data/bank.js', 'utf8'))
    expect({ ...shipped, builtAt: '' }).toEqual(JSON.parse(JSON.stringify({ ...bank, builtAt: '' })))
  })

  it('comes back whole from that file: every text of every question, also those with quotes, breaks and tags', () => {
    const odd = written({ id: 'n10-900', stem: 'It’s a "test" \\ of \n\n<b>marks</b></script> and \u2028 lines: \'a\'', round: 2, note: null })
    const some = { ...bank, questions: [...bank.questions, odd] }
    const file = bankFile(some)
    expect(file).not.toContain('</script')
    const window: { __POLITY_BANK__?: Bank; __POLITY_TEXTS__?: BankTexts } = {}
    new Function('window', file)(window)
    const app = unpack(window.__POLITY_BANK__!, window.__POLITY_TEXTS__!)
    expect(app.questions).toHaveLength(some.questions.length)
    for (const [i, q] of some.questions.entries())
      for (const field of ['id', 'round', 'note', 'answer', 'held', ...window.__POLITY_TEXTS__!.names.flat()] as (keyof Question)[]) expect(app.questions[i][field], `${q.id} ${field}`).toEqual(q[field])
    expect(readBankFile(file).questions.at(-1)).toEqual(odd)
  })
})

describe('"Asked N times" counts UPSC questions only', () => {
  const before = upscIndex.topicCount('2', '10')
  const more = indexBank({ ...bank, questions: [...upscBank.questions, written(), written({ id: 'n10-2' })] })

  it('is not changed by new questions, nor are the years and the heat', () => {
    expect(before).toBeGreaterThan(0)
    expect(more.topicCount('2', '10')).toBe(before)
    expect(more.inTopic('2', '10')).toHaveLength(before + 2)
    for (const b of [more, index]) {
      expect(b.topicByYear('2', '10')).toEqual(upscIndex.topicByYear('2', '10'))
      expect(b.yearsAsc).toEqual(upscIndex.yearsAsc)
      for (const s of b.subjects) for (const t of s.topics) expect(b.heat(s.id, t.id)).toBe(upscIndex.heat(s.id, t.id))
    }
  })

  it('a chapter UPSC never asked is not shown as asked, however many new questions it has', () => {
    const never = upscIndex.subjects.flatMap((s) => s.topics.map((t) => [s.id, t.id] as const)).filter(([s, t]) => !upscIndex.inTopic(s, t).length)
    expect(never.length).toBeGreaterThan(0)
    for (const [subject, topic] of never) {
      const only = indexBank({ ...bank, questions: [...upscBank.questions, written({ id: `n${topic}-1`, subject, topic })] })
      expect(only.inTopic(subject, topic)).toHaveLength(1)
      expect(only.topicCount(subject, topic)).toBe(0)
      expect(only.heat(subject, topic)).toBe(0)
    }
  })

  it('the extra questions of a list come last, and a tenth of them is left to the tests', () => {
    const list = withExtra(fullBank()).questions.filter((q) => q.topic === '15').sort(newestFirst)
    const turn = (q: Question) => (q.kind === 'upsc' ? 0 : isExtra(q) ? 2 : 1)
    expect(list.map(turn)).toEqual([...list.map(turn)].sort())
    expect(new Set(list.map(turn)).size).toBe(3)
    const all = withExtra(bank).questions.filter(isExtra)
    expect(all.filter(isKept).length / all.length).toBeGreaterThan(0.05)
    expect(all.filter(isKept).length / all.length).toBeLessThan(0.12)
    expect(bank.questions.filter((q) => !isExtra(q)).some(isKept)).toBe(false)
  })

  it('new questions are labelled as such and come after the UPSC ones', () => {
    expect(sourceLabel(written())).toBe('New question')
    const list = [written({ id: 'n10-10' }), written({ id: 'n10-2' }), ...upscIndex.inTopic('2', '10')].sort(newestFirst)
    expect(sourceLabel(list[0])).toBe('UPSC 2023 · Q84')
    expect(list.slice(-2).map((q) => q.id)).toEqual(['n10-2', 'n10-10'])
  })
})

describe('the check on new questions', () => {
  const known = {
    formats: new Set(bank.taxonomy.formats.map((f) => f.id)),
    points: new Map<string, { kind: IndexPoint['kind']; chapter: string }>([
      ['10.4', { kind: 'can-change', chapter: '10' }],
      ['11.1', { kind: 'settled', chapter: '11' }],
    ]),
  }
  it('passes a complete one', () => expect(problemsOf(written(), known)).toEqual([]))
  it.each<[string, Partial<Question>, RegExp]>([
    ['no source', { facts: [] }, /where it was found/],
    ['a fact with an empty source', { facts: [{ claim: 'x', basis: ' ' }] }, /where it was found/],
    ['a fact that can change but no date', { asOf: undefined }, /date they were checked/],
    ['a point of another chapter', { point: '11.1' }, /not in chapter 10/],
    ['two options the same', { options: { a: 'Lokpal', b: 'NITI Aayog', c: 'lokpal ', d: 'CVC' } }, /options are the same/],
    ['a missing option', { options: { a: 'Lokpal', b: 'NITI Aayog', c: '', d: 'CVC' } }, /option is missing/],
    ['no explanation', { explanation: '' }, /no explanation/],
    ['no answer', { answer: null }, /the answer is/],
    [
      'an answer its own statements contradict',
      {
        answer: 'b',
        statements: {
          kind: 'statements',
          polarity: 'positive',
          lead: '',
          source: 'ai',
          items: [
            { label: '1', text: 'x', truth: true, why: '' },
            { label: '2', text: 'y', truth: false, why: '' },
          ],
          implies: { a: { 1: true, 2: false }, b: { 1: false, 2: true }, c: { 1: true, 2: true }, d: { 1: false, 2: false } },
        },
      },
      /statements point to \(a\), the answer is \(b\)/,
    ],
  ])('stops one with %s', (_name, extra, message) => {
    expect(problemsOf(written(extra), known).join('\n')).toMatch(message)
  })
})

describe('the note a question names', () => {
  it('is one of its own chapter, or null', () => {
    const chapterOfNote = new Map([['k10-1', '10'], ['t8-1', '8']])
    const wrong = (note: string | null | undefined) => noteProblem(written({ note }), chapterOfNote).join()
    for (const fine of [undefined, null, 'k10-1']) expect(wrong(fine)).toBe('')
    expect(wrong('t8-1')).toMatch(/its note t8-1 is in chapter 8, the question is in chapter 10/)
    expect(wrong('k10-99')).toMatch(/there is no key point, table or trap k10-99/)
  })

  it('stops the build when it is of another chapter', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'polity-note-'))
    try {
      const data = path.join(import.meta.dirname, '../../../data')
      cpSync(data, dir, { recursive: true, filter: (from) => !/[\\/]data[\\/]sources/.test(from) })
      const file = path.join(dir, 'questions/9.json')
      const list = JSON.parse(readFileSync(file, 'utf8'))
      list[0].note = bank.notes!['8'].tables[0].id
      writeFileSync(file, JSON.stringify(list))
      expect(buildBank(dir).bad.filter((b) => b.startsWith(list[0].id + ':'))).toEqual([expect.stringMatching(/is in chapter 8, the question is in chapter 9/)])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('the two unseen papers of held-back.json', () => {
  const some = () => Array.from({ length: 60 }, (_, i) => written({ id: `n10-${i + 1}` }))
  const ids = (from: number, n = 25) => Array.from({ length: n }, (_, i) => `n10-${from + i}`)

  it('marks their questions and no others', () => {
    const questions = some()
    expect(holdBack({ '1': ids(1), '2': ids(26) }, questions)).toEqual([])
    const held = (n: number | undefined) => questions.filter((q) => q.held === n).map((q) => q.id)
    expect([held(1), held(2), held(undefined)]).toEqual([ids(1), ids(26), ids(51, 10)])
  })

  it.each([
    ['a question that does not exist', { '1': ids(1), '2': [...ids(26, 24), 'n10-99'] }, /there is no question n10-99/],
    ['a question in both papers', { '1': ids(1), '2': ids(25) }, /n10-25 is in both papers/],
    ['a question twice in one paper', { '1': [...ids(1, 24), 'n10-1'], '2': ids(26) }, /n10-1 is twice in paper 1/],
    ['a UPSC question', { '1': ids(1), '2': [...ids(26, 24), '2024-gs-001'] }, /2024-gs-001 is a UPSC question/],
    ['a paper of another size', { '1': ids(1, 24), '2': ids(26) }, /paper 1 has 24 questions, not 25/],
    ['a paper left out', { '1': ids(1) }, /paper 2 has 0 questions, not 25/],
    ['a third paper', { '1': ids(1), '2': ids(26), '3': [] }, /there is no paper "3"/],
  ])('stops the build at %s', (_, papers: Record<string, string[]>, message) => {
    const upsc = written({ id: '2024-gs-001', kind: 'upsc' })
    expect(holdBack(papers, [...some(), upsc]).join('\n')).toMatch(message)
  })

  it('is read from the data folder, and the app then knows both papers', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'polity-held-'))
    try {
      const data = path.join(import.meta.dirname, '../../../data')
      cpSync(data, dir, { recursive: true, filter: (from) => !/[\\/]data[\\/](sources|held-back\.json)/.test(from) })
      expect(buildBank(dir).bank.questions.filter((q) => q.held)).toEqual([])
      const free = bank.questions.filter((q) => q.kind === 'new').map((q) => q.id)
      const papers = { '1': free.slice(0, 25), '2': free.slice(25, 50) }
      writeFileSync(path.join(dir, 'held-back.json'), JSON.stringify(papers))
      const built = buildBank(dir)
      expect(built.bad).toEqual([])
      const withHeld = indexBank(built.bank)
      expect(([1, 2] as const).map((n) => withHeld.held(n).map((q) => q.id).sort())).toEqual([[...papers[1]].sort(), [...papers[2]].sort()])
      expect(withHeld.questions).toHaveLength(built.bank.questions.length - 50)
      // a list with a mistake builds nothing
      writeFileSync(path.join(dir, 'held-back.json'), JSON.stringify({ ...papers, '2': papers[1] }))
      expect(buildBank(dir).bad.length).toBeGreaterThan(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('filters and search', () => {
  const find = (f: Partial<typeof DEFAULT_FILTER>) => applyFilter(bank.questions, { ...DEFAULT_FILTER, ...f }, emptyProgress())

  it('by unit, chapter, topic, year, type and kind', () => {
    const units = index.subjects.map((s) => find({ kind: 'upsc', subject: s.id }).length)
    expect(units.reduce((n, x) => n + x, 0)).toBe(185)
    expect(find({ kind: 'upsc', subject: '2', topic: '10' }).map((q) => q.id).sort()).toEqual(['2017-gs-036', '2020-gs-008', '2023-gs-084'])
    expect(find({ kind: 'new' })).toHaveLength(bank.questions.length - 185)
    expect(find({ format: 'direct' }).every((q) => q.format === 'direct')).toBe(true)
    expect(find({ status: 'wrong' })).toHaveLength(0)
    expect(find({ year: '2024' }).every((q) => q.year === 2024)).toBe(true)
    expect(find({ year: '2024' })).toHaveLength(bank.questions.filter((q) => q.year === 2024).length)
    const point = bank.questions.find((q) => q.point)!.point!
    expect(find({ point }).length).toBeGreaterThan(0)
    expect(find({ point }).every((q) => q.point === point)).toBe(true)
  })

  it('a question UPSC dropped is not "not attempted": there is nothing to answer', () => {
    const dropped = bank.questions.filter((q) => !isScorable(q))
    expect(dropped.length).toBeGreaterThan(0)
    expect(find({ status: 'unattempted' })).toHaveLength(bank.questions.length - dropped.length)
    expect(find({})).toHaveLength(bank.questions.length)
  })

  it('survives a trip through the address bar', () => {
    const f: Filter = { kind: 'upsc', subject: '4', topic: '15', point: '15.12', year: '2024', format: 'direct', status: 'wrong', text: 'money bill' }
    expect(filterFromParams(filterToParams(f))).toEqual(f)
    expect(filterFromParams(new URLSearchParams('kind=nonsense&status=no&year=20x4'))).toEqual(DEFAULT_FILTER)
  })

  it('a link to a topic alone knows its chapter and unit; what the bank does not have is dropped', () => {
    const from = (link: string) => placed(index, filterFromParams(new URLSearchParams(link.split('?')[1])))
    expect(from(bankLink({ point: '15.12' }))).toMatchObject({ subject: '4', topic: '15', point: '15.12' })
    expect(from(bankLink({ topic: '8' }))).toMatchObject({ subject: '2', topic: '8', point: '' })
    expect(from('/bank?unit=99&chapter=77&topic=77.1&year=1999&format=none')).toEqual(DEFAULT_FILTER)
  })

  it('finds words, joined words and years', () => {
    expect(find({ kind: 'upsc', text: 'gram nyayalaya' }).map((q) => q.id)).toEqual(['2016-gs-040'])
    expect(find({ kind: 'upsc', text: 'anti-defection' }).map((q) => q.id)).toContain('2022-gs-016')
    expect(find({ kind: 'upsc', text: 'antidefection' }).map((q) => q.id)).toContain('2022-gs-016')
    expect(find({ text: '2024 delimitation' }).map((q) => q.id)).toContain('2024-gs-071')
    const q = index.byId.get('2016-gs-040')!
    expect(textMatch(q, searchWords('nyayalaya'))).toBe(2)
    expect(textMatch(q, searchWords('zebra'))).toBe(0)
  })
})
