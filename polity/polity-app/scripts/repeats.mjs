/**
 * Finds questions that test the same thing in other words, fact by fact:
 *
 *   node scripts/repeats.mjs <folder with 15.json …, or ideas.json> [--with=<folder of all writers>] [--min=0.45]
 *   node scripts/repeats.mjs --data            the questions in ../data against each other
 *
 * Every statement of a question is compared with every statement of all others: the UPSC questions, the new ones, the
 * "From the options" and mock paper questions of the UPSC app, and, with --with, what the other writers have drafted
 * (…/<writer>/out/*.json) or planned (…/<writer>/ideas.json). It only points at pairs. Whether two of them are the same
 * is for the reader: they repeat each other when a student who remembers the one can answer the other.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildBank } from './build-bank.mjs'
import { mockQuestions } from './mock-questions.mjs'

const STOP = new Set(
  `the a an of in to and or is are was were be been being by for with on at as it its this that these those which who whom whose what when where how from into than then there their they
  them has have had having not no nor only both neither either all any each every some such other more most may can could shall should will would must do does did if but so also same one two three four
  first second third consider following statement statements given above correct correctly incorrect reference respect regard pair pairs matched row rows question option options answer select using code below
  india indian constitution constitutional article articles under act law laws provision provisions made make makes within without about over after before between during per`.split(/\s+/),
)
const stem = (w) => {
  if (w.length < 4 || /\d/.test(w)) return w
  let s = w.replace(/ies$/, 'y').replace(/(ss|sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1')
  if (s.length > 5) s = s.replace(/(ation|ion|ing|ed|al|ment)$/, '').replace(/e$/, '')
  return s.length >= 3 ? s : w
}
const plain = (t) => String(t ?? '').replace(/<[^>]+>/g, '').replace(/[*_|]/g, ' ').replace(/\s+/g, ' ').trim()
/** words, and words that stand side by side; "Article 75(3)" keeps its number */
const bag = (text, into = new Map(), weight = 1) => {
  const w = (plain(text).toLowerCase().replace(/[’']s\b/g, '').match(/[a-z]+|\d+[a-z]{0,2}/g) ?? []).filter((x) => !STOP.has(x) && (x.length > 2 || /\d/.test(x))).map(stem)
  w.forEach((x, i) => {
    into.set(x, Math.max(into.get(x) ?? 0, weight))
    if (i) into.set(w[i - 1] + ' ' + x, Math.max(into.get(w[i - 1] + ' ' + x) ?? 0, weight * 0.7))
  })
  return into
}

/** One question or idea as the facts it tests. */
export function unitOf(q, from = '') {
  const facts = []
  const add = (text, why = '', truth) => plain(text) && facts.push({ text: plain(text), truth, bag: bag(why, bag(text), 0.5) })
  if (q.idea && !q.stem) {
    for (const t of q.tests?.length ? q.tests : [q.idea]) add(t, '')
    add(q.idea)
  } else if (q.statements?.items?.length) {
    for (const i of q.statements.items) add(i.text, i.why, i.truth)
  } else {
    const right = q.answer ? q.options?.[q.answer] : ''
    add(`${q.stem} ${right}`, (q.explanation ?? '').split(/\n\s*\n/)[0])
  }
  const whole = bag(q.idea && !q.stem ? [q.idea, ...(q.tests ?? [])].join(' ') : `${q.stem} ${q.format === 'direct' || !q.statements ? (q.options?.[q.answer] ?? '') : ''}`)
  return { id: q.id, from, title: plain(q.idea ?? q.stem).slice(0, 230), facts, whole }
}

/** A folder of <chapter>.json files, a folder with ideas.json, or such a file. */
export function readSet(where) {
  const files = fs.statSync(where).isDirectory() ? fs.readdirSync(where).filter((f) => /^(\d+|ideas)\.json$/.test(f)).map((f) => path.join(where, f)) : [where]
  return files.flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')))
}

export function existing() {
  const optionFile = path.join(import.meta.dirname, '..', '..', '..', 'UPSC', 'pyq-app', 'public', 'data', 'options-bank.json')
  const options = fs.existsSync(optionFile) ? JSON.parse(fs.readFileSync(optionFile, 'utf8')).questions : []
  if (!options.length) console.error('the UPSC app was not found: its "From the options" questions are not compared')
  return [...buildBank().bank.questions, ...options, ...mockQuestions()].map((q) => unitOf(q))
}

/** What each writer has: the questions drafted, or as long as there are none the ideas. */
export function writers(root) {
  return fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => {
    const dir = path.join(root, d.name)
    const ideas = path.join(dir, 'ideas.json')
    const out = path.join(dir, 'out')
    const done = fs.existsSync(out) ? readSet(out) : []
    const planned = fs.existsSync(ideas) ? readSet(ideas).filter((i) => !i.dropped && !done.some((q) => q.plan === i.id)) : []
    return [...done, ...planned].map((q) => unitOf(q, d.name))
  })
}

/** All pairs above `min`, the closest first: [likeness, mine, other, my fact, its fact]. */
export function nearPairs(mine, pool, { min = 0.45, sameSet = false } = {}) {
  const df = new Map()
  const everything = [...new Map([...pool, ...mine].map((u) => [u.id + u.from, u])).values()]
  let n = 0
  for (const u of everything) for (const f of u.facts) {
    n++
    for (const w of f.bag.keys()) df.set(w, (df.get(w) ?? 0) + 1)
  }
  const idf = (w) => Math.log((n + 1) / (df.get(w) ?? 1))
  const norm = (b) => Math.sqrt([...b].reduce((s, [w, v]) => s + (v * idf(w)) ** 2, 0)) || 1
  const index = new Map() // word -> [fact number, weight]
  const facts = []
  const put = (u, f, kind) => {
    const k = facts.push({ u, f, kind, norm: 0 }) - 1
    const b = kind === 'whole' ? u.whole : f.bag
    facts[k].norm = norm(b)
    for (const [w, v] of b) {
      if (!index.has(w)) index.set(w, [])
      index.get(w).push([k, v])
    }
  }
  for (const u of everything) {
    u.facts.forEach((f) => put(u, f, 'fact'))
    if (u.facts.length > 1) put(u, { text: u.title }, 'whole')
  }
  const best = new Map()
  for (const u of mine) {
    const look = (b, text, kind, truth) => {
      const size = norm(b)
      const got = new Map()
      for (const [w, v] of b) {
        const list = index.get(w)
        if (!list || list.length > n / 12) continue
        const x = v * idf(w) ** 2
        for (const [k, y] of list) got.set(k, (got.get(k) ?? 0) + x * y)
      }
      for (const [k, s] of got) {
        const other = facts[k]
        if (other.u.id === u.id || other.kind !== kind) continue
        if (sameSet && other.u.id < u.id) continue
        const like = s / (size * other.norm)
        if (like < min) continue
        const key = u.id + '|' + other.u.id
        const old = best.get(key)
        if (!old || old.like < like) best.set(key, { like, a: u, b: other.u, mine: text, theirs: other.f.text, kind, more: (old?.more ?? 0) + 1 })
        else old.more++
      }
    }
    u.facts.forEach((f) => look(f.bag, f.text, 'fact'))
    if (u.facts.length > 1) look(u.whole, u.title, 'whole')
  }
  return [...best.values()].sort((x, y) => y.like - x.like)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const option = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
  const min = Number(option('min') ?? 0.45)
  const data = args.includes('--data')
  const where = args.find((a) => !a.startsWith('--'))
  if (!data && !where) throw new Error('Give a folder with drafts or ideas, or --data.')
  const old = existing()
  const mine = data ? old.filter((u) => /^n\d/.test(u.id)) : readSet(where).filter((q) => !q.dropped).map((q) => unitOf(q, 'mine'))
  const ids = new Set(mine.map((u) => u.id))
  const others = option('with') ? writers(option('with')).filter((u) => !ids.has(u.id)) : []
  const pairs = nearPairs(mine, [...old.filter((u) => data || !ids.has(u.id)), ...others], { min, sameSet: false })
  const seen = new Set()
  let shown = 0
  for (const p of pairs) {
    const key = [p.a.id, p.b.id].sort().join('|')
    if (seen.has(key)) continue
    seen.add(key)
    shown++
    console.log(`${p.like.toFixed(2)} ${p.a.id} ~ ${p.b.id}${p.b.from && p.b.from !== 'mine' ? ` (${p.b.from})` : ''}${p.kind === 'whole' ? ' whole question' : ''}${p.more > 1 ? ` and ${p.more - 1} more` : ''}\n     ${p.mine.slice(0, 210)}\n     ${p.theirs.slice(0, 210)}`)
  }
  console.log(`${mine.length} compared with ${old.length + others.length}: ${shown} pairs from ${min} up. Read each: a repeat is a question that the other one already answers.`)
}
