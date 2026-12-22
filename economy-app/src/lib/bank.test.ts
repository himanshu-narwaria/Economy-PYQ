import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildBank, problemsOf } from '../../scripts/build-bank.mjs'
import type { IndexPoint, Question } from '../types'
import { indexBank, newestFirst, sourceLabel } from './bank'
import { applyFilter, DEFAULT_FILTER, filterFromParams, filterToParams, searchWords, textMatch } from './filters'
import { emptyProgress } from './progressData'

const { bank, bad } = buildBank()
const index = indexBank(bank)
/** the UPSC questions alone: these numbers stay the same whatever is written later */
const upscBank = { ...bank, questions: bank.questions.filter((q) => q.kind === 'upsc') }
const upscIndex = indexBank(upscBank)

/** A correct new question, made up for the tests. */
const written = (extra: Partial<Question> = {}): Question => ({
  id: 'n10-1',
  kind: 'new',
  stem: 'Which body runs UPI?',
  options: { a: 'RBI', b: 'NPCI', c: 'SEBI', d: 'IBA' },
  answer: 'b',
  answerStatus: 'ai-checked',
  subject: '1',
  topic: '10',
  format: 'direct',
  explanation: 'NPCI runs UPI.',
  point: '10.10',
  asOf: '2026-12-21',
  facts: [{ claim: 'NPCI runs UPI.', basis: 'https://www.npci.org.in' }],
  ...extra,
})

describe('the question bank', () => {
  it('has no problems, all 222 UPSC questions, and every chapter of the index', () => {
    expect(bad).toEqual([])
    expect(index.total('upsc')).toBe(222)
    expect(index.subjects.map((s) => s.id)).toEqual(['1', '2', '3', '4', '5', '6'])
    expect(index.subjects.flatMap((s) => s.topics)).toHaveLength(55)
    expect(index.subjects.flatMap((s) => s.topics.flatMap((t) => t.points))).toHaveLength(646)
  })

  it('has a new question on each of the 638 topics of the index that can have one', () => {
    const topics = index.subjects.flatMap((s) => s.topics.flatMap((t) => t.points)).filter((p) => p.kind !== 'no-question')
    const asked = new Set(bank.questions.map((q) => q.point))
    expect(topics).toHaveLength(638)
    expect(topics.filter((p) => !asked.has(p.id)).map((p) => p.id)).toEqual([])
  })

  it('puts every question in a chapter of its own pillar', () => {
    const inChapters = index.subjects.flatMap((s) => s.topics.flatMap((t) => index.inTopic(s.id, t.id)))
    expect(inChapters).toHaveLength(bank.questions.length)
    expect(new Set(inChapters).size).toBe(bank.questions.length)
  })

  it('the file the app reads is the one these data files make', () => {
    const file = readFileSync('public/data/bank.js', 'utf8')
    const shipped = JSON.parse(file.replace(/^window\.__ECO_BANK__=/, ''))
    expect({ ...shipped, builtAt: '' }).toEqual(JSON.parse(JSON.stringify({ ...bank, builtAt: '' })))
  })
})

describe('"Asked N times" counts UPSC questions only', () => {
  const before = upscIndex.topicCount('1', '10')
  const more = indexBank({ ...bank, questions: [...upscBank.questions, written(), written({ id: 'n10-2' })] })

  it('is not changed by new questions, nor are the years and the heat', () => {
    expect(before).toBe(14)
    expect(more.topicCount('1', '10')).toBe(before)
    expect(more.inTopic('1', '10')).toHaveLength(before + 2)
    for (const b of [more, index]) {
      expect(b.topicByYear('1', '10')).toEqual(upscIndex.topicByYear('1', '10'))
      expect(b.yearsAsc).toEqual(upscIndex.yearsAsc)
      for (const s of b.subjects) for (const t of s.topics) expect(b.heat(s.id, t.id)).toBe(upscIndex.heat(s.id, t.id))
    }
  })

  it('a chapter UPSC never asked is not shown as asked, however many new questions it has', () => {
    const only = indexBank({ ...bank, questions: [...upscBank.questions, written({ id: 'n63-1', subject: '6', topic: '63' })] })
    expect(only.topicCount('6', '63')).toBe(0)
    expect(only.heat('6', '63')).toBe(0)
  })

  it('new questions are labelled as such and come after the UPSC ones', () => {
    expect(sourceLabel(written())).toBe('New question')
    const list = [written({ id: 'n10-10' }), written({ id: 'n10-2' }), ...upscIndex.inTopic('1', '10')].sort(newestFirst)
    expect(sourceLabel(list[0])).toBe('UPSC 2026 · Q90')
    expect(list.slice(-2).map((q) => q.id)).toEqual(['n10-2', 'n10-10'])
  })
})

describe('the check on new questions', () => {
  const known = {
    formats: new Set(bank.taxonomy.formats.map((f) => f.id)),
    points: new Map<string, { kind: IndexPoint['kind']; chapter: string }>([
      ['10.10', { kind: 'can-change', chapter: '10' }],
      ['11.1', { kind: 'settled', chapter: '11' }],
    ]),
  }
  it('passes a complete one', () => expect(problemsOf(written(), known)).toEqual([]))
  it.each<[string, Partial<Question>, RegExp]>([
    ['no source', { facts: [] }, /where it was found/],
    ['a fact with an empty source', { facts: [{ claim: 'x', basis: ' ' }] }, /where it was found/],
    ['a fact that can change but no date', { asOf: undefined }, /date they were checked/],
    ['a point of another chapter', { point: '11.1' }, /not in chapter 10/],
    ['two options the same', { options: { a: 'RBI', b: 'NPCI', c: 'rbi ', d: 'IBA' } }, /options are the same/],
    ['a missing option', { options: { a: 'RBI', b: 'NPCI', c: '', d: 'IBA' } }, /option is missing/],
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

describe('filters and search', () => {
  const find = (f: Partial<typeof DEFAULT_FILTER>) => applyFilter(bank.questions, { ...DEFAULT_FILTER, ...f }, emptyProgress())

  it('by pillar, chapter, type and kind', () => {
    expect(find({ kind: 'upsc', subject: '1' })).toHaveLength(84)
    expect(find({ kind: 'upsc', subject: '1', topic: '11' }).map((q) => q.id).sort()).toEqual(['2019-gs-090', '2020-gs-050', '2021-gs-011'])
    expect(find({ kind: 'upsc' })).toHaveLength(222)
    expect(find({ kind: 'new' })).toHaveLength(bank.questions.length - 222)
    expect(find({ format: 'direct' }).every((q) => q.format === 'direct')).toBe(true)
    expect(find({ status: 'unattempted' })).toHaveLength(bank.questions.length)
    expect(find({ status: 'wrong' })).toHaveLength(0)
  })

  it('survives a trip through the address bar', () => {
    const f = { kind: 'upsc', subject: '4', topic: '40A', format: 'direct', status: 'wrong', text: 'urea' } as const
    expect(filterFromParams(filterToParams(f))).toEqual(f)
    expect(filterFromParams(new URLSearchParams('kind=nonsense'))).toEqual(DEFAULT_FILTER)
  })

  it('finds words, joined words and years', () => {
    expect(find({ kind: 'upsc', text: 'neem urea' }).map((q) => q.id)).toEqual(['2016-gs-024'])
    expect(find({ text: 'e-commerce' }).length).toBeGreaterThanOrEqual(3)
    expect(find({ text: '2026 crowdfunding' }).map((q) => q.id)).toContain('2026-gs-097')
    const q = index.byId.get('2016-gs-024')!
    expect(textMatch(q, searchWords('neem'))).toBe(2)
    expect(textMatch(q, searchWords('zebra'))).toBe(0)
  })
})
