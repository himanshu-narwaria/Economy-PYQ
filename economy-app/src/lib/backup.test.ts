import { describe, expect, it } from 'vitest'
import { buildBank } from '../../scripts/build-bank.mjs'
import { APP, dateStamp, isFromOtherApp } from './backup'
import { emptyProgress } from './progressData'

const ids = new Set(buildBank().bank.questions.map((q) => q.id))
const inBank = (id: string) => ids.has(id)
const some = [...ids]
const answer = (qid: string) => ({ qid, t: 1, choice: 'a', correct: true, confidence: 'sure', mode: 'practice' })

describe('whose backup is it?', () => {
  it('takes its own, also those made before backups named the app and those with questions since replaced', () => {
    expect(isFromOtherApp({ app: APP, ...emptyProgress() }, inBank)).toBe(false)
    expect(isFromOtherApp(emptyProgress(), inBank)).toBe(false)
    const old = { ...emptyProgress(), attempts: [answer(some[0]), answer(some[500]), answer('n27-15'), answer('n40A-99')], q: { [some[3]]: { note: 'x' } }, mocks: [{ id: 'mixed-1', ids: [some[0]] }] }
    expect(isFromOtherApp(old, inBank)).toBe(false)
  })

  it('refuses the backup of the Prelims PYQ app, which has the same form', () => {
    expect(isFromOtherApp({ app: 'prelims-pyq', ...emptyProgress() }, inBank)).toBe(true)
    expect(isFromOtherApp({ ...emptyProgress(), attempts: [answer(some[0]), answer('2024-csat-011')] }, inBank)).toBe(true)
    expect(isFromOtherApp({ ...emptyProgress(), q: { 'opt-polity-12': { bookmarked: true } } }, inBank)).toBe(true)
    expect(isFromOtherApp({ ...emptyProgress(), mocks: [{ id: 'm', paperKey: '2024-gs' }] }, inBank)).toBe(true)
    expect(isFromOtherApp({ ...emptyProgress(), drill: { x: {} } }, inBank)).toBe(true)
  })

  it('does not trip over a damaged file: that is for the reader of the file to say', () => {
    for (const x of [null, 'text', 5, [], { attempts: [null, 3], q: null, mocks: [null] }]) expect(isFromOtherApp(x, inBank)).toBe(false)
  })
})

describe('the date in a file name', () => {
  it('is the date where the student is, also just after midnight', () => {
    expect(dateStamp(new Date(2026, 11, 22, 1, 5))).toBe('2026-12-22')
    expect(dateStamp(new Date(2027, 0, 3, 23, 59))).toBe('2027-01-03')
  })
})
