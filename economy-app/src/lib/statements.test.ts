import { describe, expect, it } from 'vitest'
import { buildBank } from '../../scripts/build-bank.mjs'
import type { Mark, StatementSet } from '../types'
import { attemptAdvice, guessValue, possibleOptions, splitStem } from './statements'

const { bank } = buildBank()

const coded: StatementSet = {
  kind: 'statements',
  polarity: 'positive',
  lead: '',
  items: [
    { label: '1', text: 'a', truth: true, why: '' },
    { label: '2', text: 'b', truth: false, why: '' },
    { label: '3', text: 'c', truth: true, why: '' },
  ],
  source: 'both',
  // a: 1 only, b: 1 and 3 only, c: 2 and 3 only, d: 1, 2 and 3
  implies: {
    a: { '1': true, '2': false, '3': false },
    b: { '1': true, '2': false, '3': true },
    c: { '1': false, '2': true, '3': true },
    d: { '1': true, '2': true, '3': true },
  },
}
const howMany: StatementSet = { ...coded, implies: { a: { count: 1 }, b: { count: 2 }, c: { count: 3 }, d: { count: 0 } } }

describe('ruling out options', () => {
  it('keeps every option with no marks', () => {
    expect(possibleOptions(coded, {})).toEqual(['a', 'b', 'c', 'd'])
  })
  it('strikes codes that contradict a mark', () => {
    expect(possibleOptions(coded, { '2': 'f' })).toEqual(['a', 'b'])
    expect(possibleOptions(coded, { '2': 'f', '3': 't' })).toEqual(['b'])
  })
  it('narrows "how many" options by counting', () => {
    expect(possibleOptions(howMany, { '1': 't' })).toEqual(['a', 'b', 'c'])
    expect(possibleOptions(howMany, { '1': 't', '2': 'f' })).toEqual(['a', 'b'])
    expect(possibleOptions(howMany, { '1': 'f', '2': 'f', '3': 'f' })).toEqual(['d'])
  })
  it('values a guess by how many options are left', () => {
    expect(guessValue(4)).toBeCloseTo(0, 10)
    expect(guessValue(2)).toBeCloseTo(2 / 3, 10)
    expect(guessValue(3)).toBeGreaterThan(0)
    expect(attemptAdvice(['b']).tone).toBe('good')
    expect(attemptAdvice([]).tone).toBe('bad')
  })
})

describe('the real data', () => {
  const { bank } = buildBank()
  const withStatements = bank.questions.filter((q) => q.statements)

  it('has its statement questions split', () => {
    expect(withStatements.length).toBeGreaterThanOrEqual(146)
  })

  it('marking every statement as the key says leaves exactly the keyed answer', () => {
    const bad: string[] = []
    for (const q of withStatements) {
      const st = q.statements!
      const marks: Record<string, Mark> = {}
      for (const it of st.items) marks[it.label] = it.truth ? 't' : 'f'
      const left = possibleOptions(st, marks)
      const accepted = [q.answer, ...(q.alsoAccepted ?? [])]
      if (!left.includes(q.answer!)) bad.push(`${q.id}: key ${q.answer} ruled out`)
      else if (st.kind !== 'sr' && left.some((c) => !accepted.includes(c))) bad.push(`${q.id}: also leaves ${left.join(',')}`)
    }
    expect(bad).toEqual([])
  })

  it('no reason starts mid-word or says the opposite because a leading "No" was cut', () => {
    const items = bank.questions.flatMap((q) => q.statements?.items ?? [])
    expect(items.filter((i) => /^(t |n-|rmally|[,:;])/.test(i.why)).map((i) => i.why.slice(0, 20))).toEqual([])
  })
})

describe('the question cut at its statements', () => {
  const plain = (s: string) => s.replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase()

  it('works for every statement question of the bank, and loses no word', () => {
    const list = bank.questions.filter((q) => q.statements && q.statements.kind !== 'pairs')
    expect(list.length).toBeGreaterThan(600)
    for (const q of list) {
      const parts = splitStem(q)
      expect(parts, q.id).not.toBeNull()
      expect(parts!.items.map(plain), q.id).toEqual(q.statements!.items.map((i) => plain(i.text)))
      const kept = plain([parts!.before, ...parts!.items, parts!.after].join(' ')).split(' ').length
      // what is gone is each statement's number, and the word "Statement" before it where it is printed
      const labels = q.statements!.items.length * (q.statements!.kind === 'sr' ? 2 : 1)
      expect(plain(q.stem).split(' ').length - kept, q.id).toBe(labels)
    }
  })

  it('leaves alone a table of pairs, and a text that does not match its statements', () => {
    expect(splitStem(bank.questions.find((q) => q.statements?.kind === 'pairs')!)).toBeNull()
    const q = bank.questions.find((x) => x.statements?.kind === 'statements')!
    const st = q.statements!
    expect(splitStem({ ...q, statements: { ...st, items: st.items.map((i, n) => (n ? i : { ...i, text: 'something else' })) } })).toBeNull()
  })
})
