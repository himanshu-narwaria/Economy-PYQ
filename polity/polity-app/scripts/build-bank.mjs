/**
 * Makes public/data/bank.js, the one file of questions the app reads, from the files in ../data:
 *
 * - syllabus.json        the seven units, 31 chapters and their topics: the book's index, and what was added to it
 * - upsc-questions.json  the real UPSC Polity questions, copied from the Prelims PYQ app
 * - upsc-chapters.json   which chapter each of those belongs to
 * - upsc-points.json      which topic of the chapter each UPSC question is on
 * - questions/<chapter>.json  the new questions, one file per chapter
 * - notes/<chapter>.json      the notes of a chapter: key points, tables, traps, changes and recall cards
 * - held-back.json       the questions of the two unseen papers, { "1": [25 ids], "2": [25 ids] }; without it there are none
 *
 * It stops with a list of what is wrong instead of writing a bank with a mistake in it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const app = path.join(import.meta.dirname, '..')
const dataDir = path.join(app, '..', 'data')
const CHOICES = ['a', 'b', 'c', 'd']

const CARD_TYPES = ['article', 'case', 'amendment', 'body', 'number', 'term', 'where', 'list']

/** What is wrong with a chapter's notes, as a list of sentences (empty when nothing is). */
export function noteProblems(n, chapter, points) {
  const bad = []
  const say = (t) => bad.push(`notes/${chapter}.json: ${t}`)
  if (n.chapter !== chapter) say(`its chapter is "${n.chapter}"`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(n.asOf ?? '')) say('no date of the check ("asOf")')
  for (const k of ['about', 'howAsked']) if (!n[k]?.trim()) say(`"${k}" is empty`)
  const seen = new Set()
  const each = (list, letter, fields, name) => {
    for (const x of list ?? []) {
      if (!new RegExp(`^${letter}${chapter}-\\d+$`).test(x.id ?? '')) say(`the id "${x.id}" of a ${name} must look like ${letter}${chapter}-1`)
      if (seen.has(x.id)) say(`the id ${x.id} is used twice`)
      seen.add(x.id)
      for (const f of fields) if (!x[f]?.trim?.()) say(`${x.id}: "${f}" is empty`)
      if (x.point && points.get(x.point)?.chapter !== chapter) say(`${x.id}: topic ${x.point} is not in this chapter`)
    }
  }
  each(n.points, 'k', ['point', 'text', 'basis'], 'key point')
  each(n.tables, 't', ['title', 'basis'], 'table')
  each(n.traps, 'x', ['wrong', 'right', 'basis'], 'trap')
  each(n.changes, 'g', ['before', 'now', 'date', 'basis'], 'change')
  each(n.cards, 'c', ['type', 'front', 'back', 'basis'], 'card')
  for (const t of n.tables ?? []) if (!(t.columns?.length >= 2) || !t.rows?.length || t.rows.some((r) => r.length !== t.columns.length || r.some((c) => typeof c !== 'string'))) say(`${t.id}: every row needs ${t.columns?.length} cells`)
  for (const c of n.cards ?? []) if (!CARD_TYPES.includes(c.type)) say(`${c.id}: unknown card type "${c.type}"`)
  return bad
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
      if (typeof says.count === 'number' && says.count !== yes) return false
      return Object.entries(says).every(([label, t]) => label === 'count' || truths[label] === t)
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

/**
 * The note a question names must be one of its own chapter: the app looks for it there, and would otherwise show whatever
 * fits the words best. `chapterOfNote` says of every key point, table and trap which chapter it is in.
 */
export function noteProblem(q, chapterOfNote) {
  if (q.note === undefined || q.note === null) return []
  const chapter = chapterOfNote.get(q.note)
  if (!chapter) return [`${q.id}: there is no key point, table or trap ${q.note}`]
  return chapter === q.topic ? [] : [`${q.id}: its note ${q.note} is in chapter ${chapter}, the question is in chapter ${q.topic}; take one of its own chapter, or null`]
}

/** The long texts of a question: what it asks, and what is shown once it is answered. */
const TEXTS = [
  ['stem', 'options', 'statements'],
  ['explanation', 'facts', 'quick', 'answerNote', 'asOf'],
]
const pick = (q, wanted) => Object.fromEntries(Object.entries(q).filter(([k]) => wanted(k)))

/**
 * The text of bank.js. A browser reads text much faster than program code, so all of it is JSON inside quotes. The long
 * texts of the questions are kept apart, chapter by chapter, and the app reads a chapter when it is needed (`unpack` in
 * src/lib/bank.ts): with 1,900 questions that opens as fast as with 750.
 */
export function bankFile(bank) {
  // "<" is escaped so that no text in a question can ever close the script tag
  const quoted = (value) => "'" + JSON.stringify(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/</g, '\\x3c') + "'"
  const long = new Set(TEXTS.flat())
  const chapters = [...new Set(bank.questions.map((q) => q.topic))]
  const packs = chapters.map((c) => {
    const own = bank.questions.filter((q) => q.topic === c)
    return `${JSON.stringify(c)}:[${TEXTS.map((names) => quoted(Object.fromEntries(own.map((q) => [q.id, pick(q, (k) => names.includes(k))])))).join()}]`
  })
  return (
    `window.__POLITY_BANK__=JSON.parse(${quoted({ ...bank, questions: bank.questions.map((q) => pick(q, (k) => !long.has(k))) })})\n` +
    `window.__POLITY_TEXTS__={names:${JSON.stringify(TEXTS)},chapters:{\n${packs.join(',\n')}}}\n`
  )
}

/** The bank in the text of a bank.js, with every question whole; for the checks. */
export function readBankFile(text) {
  const window = {}
  new Function('window', text)(window)
  const { __POLITY_BANK__: bank, __POLITY_TEXTS__: texts } = window
  if (!texts) return bank
  const whole = Object.assign({}, ...Object.values(texts.chapters).flatMap((c) => JSON.parse(c[0])))
  const after = Object.assign({}, ...Object.values(texts.chapters).flatMap((c) => JSON.parse(c[1])))
  return { ...bank, questions: bank.questions.map((q) => ({ ...q, ...whole[q.id], ...after[q.id] })) }
}

/** How many questions an unseen paper has. */
export const PAPER_SIZE = 25

/** Marks the questions of the two unseen papers, and says what is wrong with the list (empty when nothing is). */
export function holdBack(papers, questions) {
  const bad = []
  const say = (text) => bad.push(`held-back.json: ${text}`)
  const byId = new Map(questions.map((q) => [q.id, q]))
  const taken = new Map()
  for (const paper of Object.keys(papers)) if (!['1', '2'].includes(paper)) say(`there is no paper "${paper}", only "1" and "2"`)
  for (const paper of ['1', '2']) {
    const ids = papers[paper] ?? []
    if (ids.length !== PAPER_SIZE) say(`paper ${paper} has ${ids.length} questions, not ${PAPER_SIZE}`)
    for (const id of ids) {
      const q = byId.get(id)
      if (!q) say(`there is no question ${id}`)
      else if (q.kind === 'upsc') say(`${id} is a UPSC question; an unseen paper has new ones only`)
      else if (taken.has(id)) say(taken.get(id) === paper ? `${id} is twice in paper ${paper}` : `${id} is in both papers`)
      else q.held = Number(paper)
      taken.set(id, paper)
    }
  }
  return bad
}

/** `extra` is a folder of drafted questions that are not in the data yet; they are read as if they were. */
export function buildBank(dir = dataDir, extra = null) {
  const read = (file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))
  const syllabus = read('syllabus.json')
  const upsc = read('upsc-questions.json')
  const bad = []

  const unitOf = new Map()
  const points = new Map()
  const subjects = syllabus.units.map((p) => ({
    id: String(p.id),
    name: p.name,
    short: p.short,
    topics: p.chapters.map((c) => {
      unitOf.set(c.id, String(p.id))
      for (const t of c.topics) points.set(t.id, { kind: t.kind, chapter: c.id })
      return { id: c.id, name: c.name, ...(c.added ? { added: true } : {}), points: c.topics }
    }),
  }))
  const formats = new Set(upsc.formats.map((f) => f.id))

  // UPSC questions: each in exactly one chapter
  const pointOf = fs.existsSync(path.join(dir, 'upsc-points.json')) ? read('upsc-points.json') : {}
  const chapterOf = new Map()
  for (const { chapter, questions } of read('upsc-chapters.json')) {
    if (!unitOf.has(chapter)) bad.push(`upsc-chapters.json: there is no chapter ${chapter}`)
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
    const point = pointOf[q.id]
    if (points.get(point)?.chapter !== topic) bad.push(`${q.id}: upsc-points.json puts it on topic ${point}, its chapter is ${topic}`)
    questions.push({ ...q, kind: 'upsc', subject: unitOf.get(topic), topic, point })
  }
  for (const id of chapterOf.keys()) bad.push(`upsc-chapters.json: there is no question ${id}`)

  // new questions, one file per chapter
  const filesIn = (d) => (d && fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.json')).sort().map((f) => path.join(d, f)) : [])
  const drafted = new Set()
  for (const file of [...filesIn(extra), ...filesIn(path.join(dir, 'questions'))]) {
    const draft = extra && path.dirname(file) === path.resolve(extra)
    const topic = path.basename(file, '.json')
    if (!unitOf.has(topic)) bad.push(`questions/${topic}.json: there is no chapter ${topic}`)
    for (const q of JSON.parse(fs.readFileSync(file, 'utf8'))) {
      if (!q.id?.startsWith(`n${topic}-`)) bad.push(`questions/${topic}.json: the id "${q.id}" must start with n${topic}-`)
      if (draft) drafted.add(q.id)
      else if (drafted.has(q.id)) continue // the draft takes the place of the older version
      // the idea a question was planned from is for its writers only
      const { plan, idea, ...shown } = q
      questions.push({ ...shown, kind: 'new', subject: unitOf.get(topic), topic })
    }
  }

  // the notes of each chapter; a drafted file takes the place of the one in the data
  const notes = {}
  for (const d of [path.join(dir, 'notes'), extra && path.join(extra, 'notes')]) {
    for (const file of filesIn(d)) {
      const chapter = path.basename(file, '.json')
      if (!unitOf.has(chapter)) bad.push(`notes/${chapter}.json: there is no chapter ${chapter}`)
      notes[chapter] = JSON.parse(fs.readFileSync(file, 'utf8'))
    }
  }
  for (const [chapter, n] of Object.entries(notes)) bad.push(...noteProblems(n, chapter, points))
  const chapterOfNote = new Map(Object.entries(notes).flatMap(([chapter, n]) => [...n.points, ...n.tables, ...n.traps].map((x) => [x.id, chapter])))

  const seen = new Set()
  for (const q of questions) {
    if (seen.has(q.id)) bad.push(`${q.id}: used twice`)
    seen.add(q.id)
    bad.push(...problemsOf(q, { formats, points }))
    if (q.round !== undefined && q.round !== 2) bad.push(`${q.id}: its round is "${q.round}"; only the second one is written down, as 2`)
    bad.push(...noteProblem(q, chapterOfNote))
    if (q.held !== undefined) bad.push(`${q.id}: "held" is not written here; list the question in held-back.json`)
  }
  if (fs.existsSync(path.join(dir, 'held-back.json'))) bad.push(...holdBack(read('held-back.json'), questions))
  return {
    bad,
    bank: { builtAt: new Date().toISOString(), taxonomy: { subjects, formats: upsc.formats }, papers: upsc.papers, solveMoves: upsc.solveMoves, notes, questions },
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
  fs.writeFileSync(path.join(out, 'bank.js'), bankFile(bank))
  const count = (kind) => bank.questions.filter((q) => q.kind === kind).length
  const held = bank.questions.filter((q) => q.held).length
  const extra = bank.questions.filter((q) => q.round === 2).length
  console.log(`bank.js: ${count('upsc')} UPSC questions, ${count('new')} new${extra ? `, ${extra} of them extra ones for after the first round` : ''}${held ? ` (${held} of them held back for the unseen papers)` : ''}, ${bank.taxonomy.subjects.flatMap((s) => s.topics).length} chapters, notes on ${Object.keys(bank.notes).length}, ${Object.values(bank.notes).reduce((n, x) => n + (x.cards?.length ?? 0), 0)} cards`)
}
