import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// a tiny in-memory localStorage, since tests run outside a browser
const store = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage

/** what one browser tab keeps for itself; a new tab gets an empty one */
let ofTab = new Map<string, string>()
globalThis.sessionStorage = {
  getItem: (k: string) => ofTab.get(k) ?? null,
  setItem: (k: string, v: string) => void ofTab.set(k, v),
  removeItem: (k: string) => void ofTab.delete(k),
} as Storage

const { saveSession, validSession, openSession, clearSession, startSession, okToReplace } = await import('./session')

const exists = (id: string) => !id.startsWith('gone')

describe('saved practice set after a data rebuild', () => {
  beforeEach(() => {
    store.clear()
    clearSession()
  })

  it('drops questions that no longer exist and keeps the place', () => {
    saveSession({
      kind: 'practice',
      title: 't',
      ids: ['a', 'gone1', 'b', 'c', 'gone2', 'd'],
      index: 3,
      answered: { a: { choice: 'a', confidence: 'sure' }, gone1: { choice: 'b', confidence: null } },
      back: '/',
    })
    const s = validSession(exists)!
    expect(s.ids).toEqual(['a', 'b', 'c', 'd'])
    // it was on 'c' (index 3 of the old list); 'c' is index 2 of the new one
    expect(s.ids[s.index]).toBe('c')
    expect(Object.keys(s.answered)).toEqual(['a'])
  })

  it('offers no Continue when nothing in the set exists any more', () => {
    saveSession({ kind: 'practice', title: 't', ids: ['gone1', 'gone2'], index: 0, answered: {}, back: '/' })
    expect(openSession(exists)).toBeNull()
  })

  it('leaves a healthy set untouched', () => {
    const s = { kind: 'practice' as const, title: 't', ids: ['a', 'b'], index: 1, answered: {}, back: '/' }
    saveSession(s)
    expect(validSession(exists)).toEqual(s)
  })
})

describe('leaving a set that is part done', () => {
  const asked: string[] = []
  beforeEach(() => {
    store.clear()
    clearSession()
    asked.length = 0
    vi.stubGlobal('window', { confirm: (text: string) => (asked.push(text), true) })
  })
  afterEach(() => vi.unstubAllGlobals())
  const list = { kind: 'practice' as const, title: 'All questions', ids: ['a', 'b', 'c', 'd'], back: '/bank' }

  it('does not ask when a list was opened at its third question and nothing was done', () => {
    startSession({ ...list, index: 2 })
    expect(okToReplace()).toBe(true)
    expect(asked).toHaveLength(0)
  })

  it('asks once a question was passed or answered', () => {
    startSession({ ...list, index: 2 })
    saveSession({ ...validSession(() => true)!, index: 3 })
    okToReplace()
    expect(asked[0]).toContain('question 4 of 4')
    startSession(list)
    saveSession({ ...validSession(() => true)!, answered: { a: { choice: 'a', confidence: 'sure' } } })
    okToReplace()
    expect(asked).toHaveLength(2)
  })

  it('does not ask when every question is answered or its answer was shown, also before the end screen', () => {
    startSession(list)
    const sure = { choice: 'a' as const, confidence: 'sure' as const }
    const all = { ...validSession(() => true)!, index: 3, answered: { a: sure, b: sure, d: sure } }
    saveSession(all)
    okToReplace()
    expect(asked).toHaveLength(1)
    saveSession({ ...all, shown: ['c'] })
    expect(okToReplace()).toBe(true)
    expect(asked).toHaveLength(1)
  })
})

describe('two tabs, each with a set of its own', () => {
  it('a reload brings back the set of this tab; a new tab continues the last one', async () => {
    store.clear()
    clearSession()
    const open = async (own: Map<string, string>) => {
      ofTab = own
      vi.resetModules()
      return import('./session')
    }
    const mine = new Map<string, string>()
    const other = new Map<string, string>()
    ;(await open(mine)).startSession({ kind: 'practice', title: 'mine', ids: ['a', 'b'], back: '/' })
    const B = await open(other)
    B.startSession({ kind: 'practice', title: 'other', ids: ['c', 'd'], back: '/' })
    const again = await open(mine)
    expect(again.loadSession()?.title).toBe('mine')
    // finishing it does not take away the other tab's set
    again.clearSession()
    expect((await open(new Map())).loadSession()?.title).toBe('other')
  })
})
