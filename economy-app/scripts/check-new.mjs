/**
 * Checks the new questions in ../data/questions before a second AI reads them:
 *
 *   node scripts/check-new.mjs            every chapter
 *   node scripts/check-new.mjs 11 12      only these chapters
 *   node scripts/check-new.mjs --draft=<folder>   a drafted set that is not in the data yet
 *
 * It fails on a broken format, more than one possible key, a statement that says one thing in the question and
 * another in the "judge each" data, a fact without a source, a guessable answer pattern, and wording close to a UPSC
 * question, to a "From the options" or mock paper question of the UPSC app, or to another question here.
 */
import fs from 'node:fs'
import path from 'node:path'
import { buildBank } from './build-bank.mjs'
import { mockQuestions } from './mock-questions.mjs'
import { countOptions, readCode } from './question-kit.mjs'

const root = path.join(import.meta.dirname, '..', '..')
const CHOICES = ['a', 'b', 'c', 'd']
const args = process.argv.slice(2)
const draft = args.find((a) => a.startsWith('--draft='))?.slice(8)
const only = new Set(args.filter((a) => !a.startsWith('--')))
const { bank, bad } = buildBank(undefined, draft && path.resolve(draft))
const draftIds = new Set(draft ? fs.readdirSync(draft).filter((f) => f.endsWith('.json')).flatMap((f) => JSON.parse(fs.readFileSync(path.join(draft, f), 'utf8')).map((q) => q.id)) : [])
const all = bank.questions.filter((q) => q.kind === 'new')
const picked = all.filter((q) => (draft ? draftIds.has(q.id) : !only.size || only.has(q.topic)))
const fail = [...bad]
const note = []
const words = (t) => t.trim().split(/\s+/).length
const plain = (t) => t.replace(/[*_|]/g, ' ').replace(/\s+/g, ' ').trim()

const ENDS = {
  'statements-code': /(is\/are correct\?|Which of the (above|statements).*\?)$/s,
  'statements-how-many': /How many of the .*\?$/s,
  // the second ending is the one UPSC used in 2026 for a table of three columns (2026-gs-098)
  'pairs-code': /(Which of the pairs given above (is\/)?are correctly matched\?|In which of the above rows are all the details correctly matched\?)$/,
  'pairs-how-many': /How many of the above pairs are correctly matched\?$/,
  'statement-reason': /Which one of the following is correct in respect of the above statements\?$/,
}
for (const q of picked) {
  const say = (t) => fail.push(`${q.id}: ${t}`)
  const st = q.statements
  if (ENDS[q.format] && !ENDS[q.format].test(q.stem)) say('the question does not end the way this type ends')
  if (q.format !== 'direct' && !st) say('it has no "judge each statement" data')
  if (st) {
    for (const i of st.items) {
      const parts = st.kind === 'pairs' ? i.text.split(' – ') : [i.text]
      if (!parts.every((p) => plain(q.stem).includes(plain(p)))) say(`statement ${i.label} is worded differently in the question`)
      if (!i.why) say(`statement ${i.label} has no reason`)
      if (!q.explanation.includes(i.why)) say(`the explanation leaves out statement ${i.label}`)
    }
    const n = st.items.length
    if (/code/.test(q.format)) {
      for (const c of CHOICES) if (JSON.stringify(readCode(q.options[c], n)) !== JSON.stringify(st.implies[c])) say(`option (${c}) does not mean what its data says`)
      if (new Set(CHOICES.map((c) => JSON.stringify(st.implies[c]))).size < 4) say('two options mean the same')
    }
    if (/how-many/.test(q.format) && JSON.stringify(q.options) !== JSON.stringify(countOptions(n, st.kind === 'pairs' ? 'pair' : ''))) say('the "how many" options are not the standard ones')
    if (n === 2 && q.format === 'statements-code' && Object.values(q.options).join() !== '1 only,2 only,Both 1 and 2,Neither 1 nor 2') say('the options for two statements are not the standard ones')
  }
  if (/\b(all|none|any) of (the above|these)\b/i.test(Object.values(q.options).join(' '))) say('it has an "all of the above" kind of option')
  const w = words(q.explanation)
  if (w < 45 || w > 190) say(`the explanation has ${w} words (45 to 190)`)
  for (const f of q.facts ?? []) if (!/https?:\/\/|NCERT|^Same |Constitution|Act, \d{4}/.test(f.basis)) say(`no link or standard source for: ${f.claim.slice(0, 60)}`)
  if (/wikipedia/i.test(JSON.stringify(q.facts))) say('Wikipedia is not a source')
}

// ---- answer patterns, over the picked questions
const count = (list) => list.reduce((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {})
const letters = count(picked.map((q) => q.answer))
const n = picked.length
if (n >= 20) for (const c of CHOICES) if ((letters[c] ?? 0) < n * 0.16 || (letters[c] ?? 0) > n * 0.34) fail.push(`answers: (${c}) is right ${letters[c] ?? 0} times in ${n}`)
const direct = picked.filter((q) => q.format === 'direct')
const longest = direct.filter((q) => CHOICES.every((c) => c === q.answer || q.options[c].length < q.options[q.answer].length))
if (direct.length >= 4 && longest.length > direct.length * 0.4) fail.push(`the right option is the longest in ${longest.length} of ${direct.length} direct questions: ${longest.map((q) => q.id).join(', ')}`)
const coded = picked.filter((q) => q.format === 'statements-code')
const shape = (q) => q.statements.items.map((i) => (i.truth ? '1' : '0')).join('')
const shapes = count(coded.map(shape))
if (coded.length >= 10) {
  for (const [s, k] of Object.entries(shapes)) if (k > coded.length * 0.35) fail.push(`${k} of ${coded.length} "which are correct" questions have the same pattern ${s}`)
  const every = coded.filter((q) => q.statements.items.every((i) => i.truth)).length
  if (every < coded.length * 0.15 || every > coded.length * 0.4) fail.push(`all statements are right in ${every} of ${coded.length} "which are correct" questions`)
}
const items = picked.flatMap((q) => q.statements?.items.map((i) => ({ ...i, id: q.id })) ?? [])
const strict = /\b(only|always|never|all|every|no one|solely|entirely|must)\b/i
const share = (list) => (list.length ? Math.round((list.filter((i) => strict.test(i.text)).length / list.length) * 100) : 0)
note.push(`words like "only" or "every": in ${share(items.filter((i) => !i.truth))}% of the wrong statements, ${share(items.filter((i) => i.truth))}% of the right ones`)

// ---- wording close to another question: shared weight of words and of word pairs
const STOP = new Set('the a an of in to and or is are was were be been by for with on at as it its this that which from following consider statements given above correct reference only both neither nor how many one two three all none pairs correctly matched with india indian not has have can under'.split(' '))
const bagOf = (text) => {
  const w = (plain(text).toLowerCase().match(/[a-z₹0-9-]+/g) ?? []).filter((x) => !STOP.has(x) && (x.length > 2 || /\d/.test(x)))
  return new Set([...w, ...w.slice(1).map((x, i) => w[i] + ' ' + x)])
}
const full = (q) => q.stem + ' ' + (/direct/.test(q.format) ? Object.values(q.options).join(' ') : '')
const optionFile = path.join(root, '..', 'UPSC', 'pyq-app', 'public', 'data', 'options-bank.json')
const optionQs = fs.existsSync(optionFile) ? JSON.parse(fs.readFileSync(optionFile, 'utf8')).questions : []
const mockQs = mockQuestions()
if (!mockQs.length) note.push('the mock papers of the UPSC app were not found, so their questions were not compared')
if (!optionQs.length) note.push('the UPSC app folder was not found, so the "From the options" questions were not compared')
const pool = [...bank.questions, ...optionQs, ...mockQs].map((q) => ({ id: q.id, bag: bagOf(full(q)) }))
const df = new Map()
for (const p of pool) for (const w of p.bag) df.set(w, (df.get(w) ?? 0) + 1)
const weight = (w) => Math.log(pool.length / (df.get(w) ?? 1))
const size = (bag) => [...bag].reduce((s, w) => s + weight(w) ** 2, 0)
for (const p of pool) p.size = size(p.bag)
const near = []
const newIds = new Set(all.map((q) => q.id))
for (const q of picked) {
  const me = pool.find((p) => p.id === q.id)
  for (const p of pool) {
    if (p === me || (newIds.has(p.id) && picked.some((x) => x.id === p.id) && p.id < me.id)) continue
    let shared = 0
    for (const w of me.bag) if (p.bag.has(w)) shared += weight(w) ** 2
    const likeness = shared / Math.sqrt(me.size * p.size)
    if (likeness > 0.12) near.push([likeness, q.id, p.id])
  }
}
near.sort((a, b) => b[0] - a[0])
for (const [s, a, b] of near) if (s > 0.45) fail.push(`${a} is worded like ${b} (${s.toFixed(2)})`)

console.log(`${n} new questions${only.size ? ` in chapter ${[...only].join(', ')}` : ''}, compared with ${pool.length - all.length} others`)
console.log('types    ', count(picked.map((q) => q.format)))
console.log('answers  ', letters)
console.log('patterns ', shapes)
console.log('closest  ', near.slice(0, 8).map(([s, a, b]) => `${a} ~ ${b} ${s.toFixed(2)}`).join('; ') || 'nothing')
for (const t of note) console.log('note      ' + t)
if (fail.length) {
  console.error(`\n${fail.length} to fix:\n` + fail.map((f) => '- ' + f).join('\n'))
  process.exit(1)
}
console.log('No problem found.')
