/**
 * Makes public/data/bank.js, the one file of questions the app reads, from the files in ../data:
 *
 * - syllabus.json        the six pillars, 55 chapters and 646 points of the book's index
 * - upsc-questions.json  the real UPSC Economy questions, copied from the Prelims PYQ app
 * - upsc-chapters.json   which chapter each of those belongs to
 * - questions/<chapter>.json  the new questions, one file per chapter (from step 2 of PLAN.md on)
 *
 * It stops with a list of what is wrong instead of writing a bank with a mistake in it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const app = path.join(import.meta.dirname, '..')
const dataDir = path.join(app, '..', 'data')
const CHOICES = ['a', 'b', 'c', 'd']

const SHORT = {
  1: 'Banking & Finance',
  2: 'Budget & Tax',
  3: 'Trade & BoP',
  4: 'Sectors & GDP',
  5: 'Infrastructure',
  6: 'HRD & Social',
}

/** What is wrong with one question, as a list of sentences (empty when nothing is). */
export function problemsOf(q, { formats, points }) {
  const bad = []
  const say = (text) => bad.push(`${q.id}: ${text}`)
  if (!q.stem?.trim()) say('no question text')
  const texts = CHOICES.map((c) => q.options?.[c]?.trim())
  if (texts.some((t) => !t)) say('an option is missing')
  else if (new Set(texts.map((t) => t.toLowerCase())).size !== 4) say('two options are the same')
  if (Object.keys(q.options ?? {}).some((c) => !CHOICES.includes(c))) say('it has more than four options')
  if (q.answerStatus === 'dropped' ? q.answer !== null : !CHOICES.includes(q.answer)) say(`the answer is "${q.answer}"`)
  if (!formats.has(q.format)) say(`unknown format "${q.format}"`)
  if (!q.explanation?.trim()) say('no explanation')

  const st = q.statements
  if (st && q.answer) {
    // the options must agree with the truth of the single statements: only the answer may fit them
    const truths = Object.fromEntries(st.items.map((i) => [i.label, i.truth]))
    const yes = st.items.filter((i) => i.truth).length
    const fits = CHOICES.filter((c) => {
      const says = st.implies[c]
      if (!says) return false
      if (typeof says.count === 'number') return says.count === yes
      return Object.entries(says).every(([label, t]) => truths[label] === t)
    })
    // Statement-I / II options also say whether one explains the other, so two of them can fit
    if (!st.disputed && (st.kind === 'sr' ? !fits.includes(q.answer) : fits.join() !== q.answer)) say(`its statements point to (${fits.join(', ') || 'none'}), the answer is (${q.answer})`)
  }

  if (q.kind === 'new') {
    if (q.answerStatus !== 'ai-checked') say('a new question must have the status "ai-checked"')
    const point = points.get(q.point)
    if (!point) say(`unknown index point "${q.point}"`)
    else if (point.chapter !== q.topic) say(`index point ${q.point} is not in chapter ${q.topic}`)
    else if (point.kind === 'can-change' && !/^\d{4}-\d{2}-\d{2}$/.test(q.asOf ?? '')) say('its facts can change, so it needs the date they were checked ("asOf")')
    if (!q.facts?.length || q.facts.some((f) => !f.claim?.trim() || !f.basis?.trim())) say('every fact needs a claim and where it was found')
  } else if (!q.year || !q.number || !q.page) say('a UPSC question needs its year, number and page')
  return bad
}

/** `extra` is a folder of drafted questions that are not in the data yet; they are read as if they were. */
export function buildBank(dir = dataDir, extra = null) {
  const read = (file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))
  const syllabus = read('syllabus.json')
  const upsc = read('upsc-questions.json')
  const bad = []

  const pillarOf = new Map()
  const points = new Map()
  const subjects = syllabus.pillars.map((p) => ({
    id: String(p.id),
    name: p.name,
    short: SHORT[p.id],
    topics: p.chapters.map((c) => {
      pillarOf.set(c.id, String(p.id))
      for (const t of c.topics) points.set(t.id, { kind: t.kind, chapter: c.id })
      return { id: c.id, name: c.name, points: c.topics }
    }),
  }))
  const formats = new Set(upsc.formats.map((f) => f.id))

  // UPSC questions: each in exactly one chapter
  const chapterOf = new Map()
  for (const { chapter, questions } of read('upsc-chapters.json')) {
    if (!pillarOf.has(chapter)) bad.push(`upsc-chapters.json: there is no chapter ${chapter}`)
    for (const id of questions) {
      if (chapterOf.has(id)) bad.push(`${id}: in two chapters, ${chapterOf.get(id)} and ${chapter}`)
      chapterOf.set(id, chapter)
    }
  }
  const questions = []
  for (const { needsReview, reviewNote, ...q } of upsc.questions) {
    const topic = chapterOf.get(q.id)
    if (!topic) bad.push(`${q.id}: not in any chapter`)
    chapterOf.delete(q.id)
    questions.push({ ...q, kind: 'upsc', subject: pillarOf.get(topic), topic })
  }
  for (const id of chapterOf.keys()) bad.push(`upsc-chapters.json: there is no question ${id}`)

  // new questions, one file per chapter
  const filesIn = (d) => (d && fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.json')).sort().map((f) => path.join(d, f)) : [])
  const drafted = new Set()
  for (const file of [...filesIn(extra), ...filesIn(path.join(dir, 'questions'))]) {
    const draft = extra && path.dirname(file) === path.resolve(extra)
    const topic = path.basename(file, '.json')
    if (!pillarOf.has(topic)) bad.push(`questions/${topic}.json: there is no chapter ${topic}`)
    for (const q of JSON.parse(fs.readFileSync(file, 'utf8'))) {
      if (!q.id?.startsWith(`n${topic}-`)) bad.push(`questions/${topic}.json: the id "${q.id}" must start with n${topic}-`)
      if (draft) drafted.add(q.id)
      else if (drafted.has(q.id)) continue // the draft takes the place of the older version
      questions.push({ ...q, kind: 'new', subject: pillarOf.get(topic), topic })
    }
  }

  const seen = new Set()
  for (const q of questions) {
    if (seen.has(q.id)) bad.push(`${q.id}: used twice`)
    seen.add(q.id)
    bad.push(...problemsOf(q, { formats, points }))
  }
  return {
    bad,
    bank: { builtAt: new Date().toISOString(), taxonomy: { subjects, formats: upsc.formats }, papers: upsc.papers, solveMoves: upsc.solveMoves, questions },
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { bank, bad } = buildBank()
  if (bad.length) {
    console.error(`The bank was not built: ${bad.length} problem${bad.length === 1 ? '' : 's'}.\n` + bad.map((b) => '- ' + b).join('\n'))
    process.exit(1)
  }
  const missing = bank.questions.filter((q) => q.kind === 'upsc' && !fs.existsSync(path.join(app, 'public', 'pages', `${q.year}-gs`, `p${String(q.page).padStart(2, '0')}.webp`)))
  if (missing.length) {
    console.error('Scanned pages are missing for: ' + missing.map((q) => q.id).join(', '))
    process.exit(1)
  }
  const out = path.join(app, 'public', 'data')
  fs.mkdirSync(out, { recursive: true })
  // "<" is escaped so that no text in a question can ever close the script tag
  fs.writeFileSync(path.join(out, 'bank.js'), 'window.__ECO_BANK__=' + JSON.stringify(bank).replace(/</g, '\\u003c') + '\n')
  const count = (kind) => bank.questions.filter((q) => q.kind === kind).length
  console.log(`bank.js: ${count('upsc')} UPSC questions, ${count('new')} new, ${bank.taxonomy.subjects.flatMap((s) => s.topics).length} chapters`)
}
