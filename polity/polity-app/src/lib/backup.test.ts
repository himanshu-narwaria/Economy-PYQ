import { describe, expect, it } from 'vitest'
import { buildBank } from '../../scripts/build-bank.mjs'
import { APP, backupDue, dateStamp, isFromOtherApp } from './backup'
import { emptyProgress } from './progressData'

const ids = new Set(buildBank().bank.questions.map((q) => q.id))
const inBank = (id: string) => ids.has(id)
const some = [...ids]
const answer = (qid: string) => ({ qid, t: 1, choice: 'a', correct: true, confidence: 'sure', mode: 'practice' })

describe('whose backup is it?', () => {
  it('takes its own, also the raw data without the app’s name, and those with questions since replaced', () => {
    expect(isFromOtherApp({ app: APP, ...emptyProgress() }, inBank)).toBe(false)
    expect(isFromOtherApp(emptyProgress(), inBank)).toBe(false)
    const old = { ...emptyProgress(), attempts: [answer(some[0]), answer(some[100]), answer('n27-15')], q: { [some[3]]: { note: 'x' }, 'c13-4': { srs: { box: 1, due: 1 } }, ch13: { first: 1 }, last13: { mastered: true }, day20814: { mastered: true } }, mocks: [{ id: 'mixed-1', ids: [some[0]] }] }
    expect(isFromOtherApp(old, inBank)).toBe(false)
  })

  it('refuses the backup of the Prelims PYQ and Economy apps, which have the same form', () => {
    expect(isFromOtherApp({ app: 'economy-practice', ...emptyProgress() }, inBank)).toBe(true)
    // the economy app shares no UPSC question with this one
    expect(isFromOtherApp({ ...emptyProgress(), attempts: [answer('2016-gs-024'), answer('n10-1')] }, inBank)).toBe(true)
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

describe('the reminder to save a backup', () => {
  const DAY = 86_400_000
  const NOW = 1_800_000_000_000
  const at = (...t: number[]) => t.map((x) => ({ ...answer(some[0]), t: x }) as ReturnType<typeof emptyProgress>['attempts'][number])
  const p = (attempts: number[], lastBackup?: number, q = {}) => ({ ...emptyProgress(), attempts: at(...attempts), q, settings: { ...emptyProgress().settings, lastBackup } })

  it('comes seven days after the last one, if something was done since', () => {
    expect(backupDue(p([NOW - DAY], NOW - 6 * DAY), NOW)).toEqual({ due: false, days: 6 })
    expect(backupDue(p([NOW - DAY], NOW - 7 * DAY), NOW)).toEqual({ due: true, days: 7 })
    // nothing new: nothing to save
    expect(backupDue(p([NOW - 20 * DAY], NOW - 15 * DAY), NOW)).toEqual({ due: false, days: 15 })
    // memory cards and notes are work too
    expect(backupDue(p([NOW - 20 * DAY], NOW - 15 * DAY, { 'c13-4': { u: NOW - DAY } }), NOW).due).toBe(true)
  })
  it('without any backup, comes after a week or thirty answers, and never on the first day for a few answers', () => {
    expect(backupDue(p([]), NOW)).toEqual({ due: false, days: null })
    expect(backupDue(p([NOW - DAY]), NOW).due).toBe(false)
    expect(backupDue(p([NOW - 7 * DAY]), NOW).due).toBe(true)
    expect(backupDue(p(Array.from({ length: 30 }, () => NOW - 1000)), NOW).due).toBe(true)
  })
})

describe('the date in a file name', () => {
  it('is the date where the student is, also just after midnight', () => {
    expect(dateStamp(new Date(2026, 11, 22, 1, 5))).toBe('2026-12-22')
    expect(dateStamp(new Date(2027, 0, 3, 23, 59))).toBe('2027-01-03')
  })
})
