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
import { readConclusion } from './question-kit.mjs'
import { mockQuestions } from './mock-questions.mjs'
import { countOptions, readCode } from './question-kit.mjs'
import { blanks } from '../src/lib/blanks.ts'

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

// ---- law that has been replaced: a sentence may name it only as the old law
const OLD = [/\bCrPC\b|Code of Criminal Procedure/, /\bIPC\b|Indian Penal Code/, /Indian Evidence Act/, /Foreigners Act, 1946|Passport \(Entry into India\) Act/, /Delimitation Act, 2002/, /first census (taken )?after (the year )?2026/i, /Maternity Benefit Act/, /Planning Commission/, /\b(550|552|530) members/, /Consumer Protection Act, 1986/, /Tribunals Reforms Act, 2021/, /MGNREGA|National Rural Employment Guarantee Act/, /Registration of Foreigners Act/]
const SAYS_OLD = /\b(old|older|replaced?|repealed|until|till|earlier|former(ly)?|then|before|previous(ly)?|no longer|instead of|used to|took the place|in place of|succeeded|abolished|was|were|now)\b/i
function stale(id, text) {
  for (const sentence of text.split(/(?<=[.!?])\s+|\n/)) for (const re of OLD) if (re.test(sentence) && !SAYS_OLD.test(sentence)) fail.push(`${id}: names a replaced law as if it were in force: "${sentence.trim().slice(0, 110)}"`)
}

// ---- words quoted from the Constitution must be in its text
const flat = (s) => s.toLowerCase().replace(/\d+\[|\]|\*+/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()
const sourceDir = path.join(root, 'data', 'sources')
const lawText = ['constitution.txt', 'amendment-107.md'].map((f) => path.join(sourceDir, f)).filter((f) => fs.existsSync(f)).map((f) => ' ' + flat(fs.readFileSync(f, 'utf8')) + ' ')
const unquoted = []
function quoted(id, facts) {
  for (const f of facts) {
    if (!/^Constitution of India/.test(f.basis)) continue
    if (!f.quote) { unquoted.push(f.id ?? id); continue }
    if (lawText.length && !lawText.some((t) => t.includes(' ' + flat(f.quote) + ' '))) fail.push(`${id}: these words are not in the Constitution's text: "${f.quote}"`)
  }
}

const ENDS = {
  'statements-code': /(is\/are correct\?|Which of the (above|statements).*\?)$/s,
  // the second ending is UPSC's "conclusion" form of 2026
  'statements-how-many': /(How many of the .*\?|Which one of the following conclusions based on the above statements is correct\?)$/s,
  // the second ending is the one UPSC used in 2026 for a table of three columns (2026-gs-098)
  'pairs-code': /(Which of the pairs given above (is\/)?are correctly matched\?|In which of the above rows are all the details correctly matched\?)$/,
  'pairs-how-many': /(How many of the above pairs are correctly matched|In how many of the above rows are the given details correctly matched)\?$/,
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
    const conclusion = /conclusions based on/.test(st.ask ?? '')
    if (conclusion) for (const c of CHOICES) if (JSON.stringify(readConclusion(q.options[c], n)) !== JSON.stringify(st.implies[c])) say(`option (${c}) does not mean what its data says`)
    const noun = st.kind !== 'pairs' ? '' : st.columns.length === 3 ? 'row' : 'pair'
    if (/how-many/.test(q.format) && !conclusion && JSON.stringify(q.options) !== JSON.stringify(countOptions(n, noun))) say('the "how many" options are not the standard ones')
    if (n === 2 && q.format === 'statements-code' && Object.values(q.options).join() !== '1 only,2 only,Both 1 and 2,Neither 1 nor 2') say('the options for two statements are not the standard ones')
  }
  // the second round: made from an approved idea, and tied by hand to the note that teaches it
  if (q.round === 2 && q.note === undefined) say('it does not say which note teaches it (note: an id such as k15-3, or null)')
  if (/\b(all|none|any) of (the above|these)\b/i.test(Object.values(q.options).join(' '))) say('it has an "all of the above" kind of option')
  const long = words(q.stem + ' ' + Object.values(q.options).join(' '))
  if (long > 180) say(`the question and its options have ${long} words (180 at most, and more than 150 only for a situation)`)
  const w = words(q.explanation)
  if (w < 45 || w > 190) say(`the explanation has ${w} words (45 to 190)`)
  for (const f of q.facts ?? []) if (!/https?:\/\/|NCERT|^Same |Constitution|Act, \d{4}/.test(f.basis)) say(`no link or standard source for: ${f.claim.slice(0, 60)}`)
  if (/wikipedia/i.test(JSON.stringify(q.facts))) say('Wikipedia is not a source')
  stale(q.id, [q.stem, q.explanation, ...Object.values(q.options)].join('\n'))
  quoted(q.id, q.facts ?? [])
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
  if (every < coded.length * 0.06 || every > coded.length * 0.25) fail.push(`all statements are right in ${every} of ${coded.length} "which are correct" questions`)
}
// ---- UPSC's polity questions, 2016 to 2026: 53% of statements true, the first one true half the time, all wrong in 1 of 7
const sets = picked.filter((q) => q.statements && q.statements.kind !== 'sr')
if (sets.length >= 15) {
  const every = sets.flatMap((q) => q.statements.items)
  const right = every.filter((i) => i.truth).length / every.length
  const first = sets.filter((q) => q.statements.items[0].truth).length / sets.length
  const noneRight = sets.filter((q) => q.statements.items.every((i) => !i.truth)).length
  if (right < 0.44 || right > 0.62) fail.push(`${Math.round(right * 100)}% of all statements are true (44 to 62%)`)
  if (first < 0.35 || first > 0.65) fail.push(`the first statement is true in ${Math.round(first * 100)}% of the questions (35 to 65%)`)
  if (noneRight < Math.floor(sets.length / 20)) fail.push(`only ${noneRight} of ${sets.length} questions have no correct statement (at least ${Math.floor(sets.length / 20)})`)
  const counted = sets.filter((q) => /how-many/.test(q.format)).map((q) => q.statements.items.filter((i) => i.truth).length)
  for (const [k, v] of Object.entries(count(counted))) if (counted.length >= 8 && v > counted.length * 0.45) fail.push(`"how many" and "conclusion" questions: ${k} correct in ${v} of ${counted.length}`)
}
const lengths = picked.map((q) => words(q.stem + ' ' + Object.values(q.options).join(' '))).sort((a, b) => a - b)
if (n) note.push(`words in question and options: median ${lengths[n >> 1]}, longest ${lengths[n - 1]}`)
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

// ---- notes of the chapters
const noteFiles = draft ? (fs.existsSync(path.join(draft, 'notes')) ? fs.readdirSync(path.join(draft, 'notes')).map((f) => path.basename(f, '.json')) : []) : Object.keys(bank.notes).filter((c) => !only.size || only.has(c))
const fronts = new Map()
const nothingHidden = []
for (const [c, x] of Object.entries(bank.notes)) for (const card of x.cards) {
  const k = plain(card.front).toLowerCase()
  if (fronts.has(k) && (noteFiles.includes(c) || noteFiles.includes(fronts.get(k).slice(1).split('-')[0]))) fail.push(`${card.id}: the same card as ${fronts.get(k)}`)
  fronts.set(k, card.id)
}
for (const c of noteFiles) {
  const x = bank.notes[c]
  if (!x) continue
  const say = (t) => fail.push(`notes ${c}: ${t}`)
  const between = (list, low, high, name) => { if (list.length < low || list.length > high) say(`${list.length} ${name} (${low} to ${high})`) }
  const big = /^(8|15|17|24)$/.test(c)
  between(x.points, 5, big ? 18 : 14, 'key points'); between(x.traps, 2, big ? 8 : 6, 'traps'); between(x.cards, 6, big ? 28 : 18, 'cards'); between(x.tables, 0, big ? 5 : 4, 'tables')
  stale('notes ' + c, JSON.stringify([x.points, x.tables, x.traps, x.cards].flat(1).map((k) => [k.text, k.right, k.back].filter(Boolean).join(' '))))
  quoted('notes ' + c, [...x.points, ...x.cards])
  // the app's own rule for what recall mode hides
  for (const k of x.points) if (!blanks(k.text).size) nothingHidden.push(k.id)
  for (const k of x.points) if (words(k.text) > 65) say(`${k.id} has ${words(k.text)} words (65 at most)`)
  for (const k of x.cards) if (words(k.back) > 45) say(`${k.id}: the back has ${words(k.back)} words (45 at most)`)
  for (const k of [...x.points, ...x.tables, ...x.traps, ...x.changes, ...x.cards]) {
    if (!/https?:\/\/|NCERT|Constitution|Act, \d{4}/.test(k.basis)) say(`${k.id}: no link or standard source`)
    if (/wikipedia/i.test(k.basis)) say(`${k.id}: Wikipedia is not a source`)
  }
  console.log(`notes ${c}: ${x.points.length} points, ${x.tables.length} tables, ${x.traps.length} traps, ${x.changes.length} changes, ${x.cards.length} cards`)
}

// a draft that no longer builds leaves its old output behind, and that output would pass
if (draft) {
  const up = path.dirname(path.resolve(draft))
  const time = (p) => fs.statSync(p).mtimeMs
  const later = fs.readdirSync(up).filter((x) => {
    const [, kind, chapter] = x.match(/^(draft|notes)-(\d+)\.mjs$/) ?? []
    const made = chapter && path.join(draft, kind === 'notes' ? 'notes' : '', chapter + '.json')
    return made && fs.existsSync(made) && time(path.join(up, x)) > time(made) + 1000
  })
  if (later.length) note.push(`changed after the output was made: ${later.join(' ')}. Run every draft again, look for errors, then check again`)
}

console.log(`${n} new questions${only.size ? ` in chapter ${[...only].join(', ')}` : ''}, compared with ${pool.length - all.length} others`)
if (nothingHidden.length) note.push(`points with nothing to recall: ${nothingHidden.join(' ')}`)
if (unquoted.length) note.push(`${unquoted.length} facts that rest on the Constitution carry no quoted words: ${[...new Set(unquoted)].join(' ')}`)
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
