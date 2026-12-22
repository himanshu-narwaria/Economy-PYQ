/**
 * Turns a short draft of a question into the full form kept in ../data/questions/<chapter>.json, so that the
 * question text, the options, the "judge each statement" data and the explanation can never disagree.
 *
 * A chapter's draft is a list made with the five functions below, passed to write().
 */
import fs from 'node:fs'
import path from 'node:path'

const CHOICES = ['a', 'b', 'c', 'd']
const both = (text) => text.trim().replace(/\s+/g, ' ')

/** What a coded option such as "1 and 3 only" says about each of the n statements. */
export function readCode(option, n) {
  const said = new Set((option.match(/\d/g) ?? []).map(Number))
  if (/^neither\b/i.test(option)) said.clear()
  return Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i + 1), said.has(i + 1)]))
}

/** The four "how many" options for n statements, in the order UPSC prints them. */
export function countOptions(n, noun = '') {
  const s = (word) => (noun ? ` ${noun}${word === 'one' ? '' : 's'}` : '')
  const all = { 3: 'All three', 4: 'All four' }[n]
  return n === 3
    ? { a: `Only one${s('one')}`, b: `Only two${s('two')}`, c: `${all}${s('all')}`, d: noun ? `None of the ${noun}s` : 'None' }
    : { a: `Only one${s('one')}`, b: `Only two${s('two')}`, c: `Only three${s('three')}`, d: `${all}${s('all')}` }
}
const countImplies = (n) => (n === 3 ? { a: { count: 1 }, b: { count: 2 }, c: { count: 3 }, d: { count: 0 } } : { a: { count: 1 }, b: { count: 2 }, c: { count: 3 }, d: { count: 4 } })

const SR_OPTIONS = {
  a: 'Both Statement I and Statement II are correct and Statement II explains Statement I',
  b: 'Both Statement I and Statement II are correct but Statement II does not explain Statement I',
  c: 'Statement I is correct but Statement II is not correct',
  d: 'Statement I is not correct but Statement II is correct',
}
const SR_IMPLIES = { a: { 1: true, 2: true }, b: { 1: true, 2: true }, c: { 1: true, 2: false }, d: { 1: false, 2: true } }

/** items: [text, true or false, why]. `yes`/`no` are the verdict words, for lists that are not statements. */
function explain(key, items, { word, yes = 'correct', no = 'not correct' }, close) {
  const lines = items.map((i) => `- **${word(i)}: ${i.truth ? yes : no}.** ${i.why}`)
  return [key, lines.join('\n'), close].filter(Boolean).map((t) => t.trim()).join('\n\n')
}
const toItems = (rows) => rows.map(([text, truth, why], i) => ({ label: String(i + 1), text: both(text), truth, why: both(why) }))
const base = (d, rest) => ({ point: d.point, asOf: d.asOf, stem: rest.stem, options: rest.options, answer: d.answer, answerStatus: 'ai-checked', format: rest.format, explanation: rest.explanation, ...(rest.statements ? { statements: rest.statements } : {}), facts: d.facts.map(([claim, basis]) => ({ claim, basis })) })

export function direct(d) {
  return base(d, { stem: d.stem, options: d.options, format: 'direct', explanation: [d.key, d.others].filter(Boolean).join('\n\n') })
}

/** d.lead + numbered items + d.ask; options are codes. */
export function code(d) {
  const items = toItems(d.items)
  const ask = d.ask ?? 'Which of the statements given above is/are correct?'
  return base(d, {
    stem: [d.lead, ...items.map((i) => `${i.label}. ${i.text}`), ask].join('\n\n'),
    options: d.options,
    format: 'statements-code',
    explanation: explain(d.key, items, { word: (i) => `${d.word ?? 'Statement'} ${i.label}`, ...d.verdict }, d.close),
    statements: { kind: 'statements', polarity: 'positive', lead: d.lead, ask, items, source: 'ai', implies: Object.fromEntries(CHOICES.map((c) => [c, readCode(d.options[c], items.length)])) },
  })
}

export function howMany(d) {
  const items = toItems(d.items)
  const ask = d.ask ?? 'How many of the above statements are correct?'
  return base(d, {
    stem: [d.lead, ...items.map((i) => `${i.label}. ${i.text}`), ask].join('\n\n'),
    options: countOptions(items.length),
    format: 'statements-how-many',
    explanation: explain(d.key, items, { word: (i) => `${d.word ?? 'Statement'} ${i.label}`, ...d.verdict }, d.close),
    statements: { kind: 'statements', polarity: 'positive', lead: d.lead, ask, items, source: 'ai', implies: countImplies(items.length) },
  })
}

export function reason(d) {
  const items = toItems(d.items)
  const lead = 'Consider the following statements:'
  const ask = 'Which one of the following is correct in respect of the above statements?'
  return base(d, {
    stem: `${lead}\n\n**Statement I:**  \n${items[0].text}\n\n**Statement II:**  \n${items[1].text}\n\n${ask}`,
    options: SR_OPTIONS,
    format: 'statement-reason',
    explanation: explain(d.key, items, { word: (i) => `Statement ${i.label === '1' ? 'I' : 'II'}` }, d.close),
    statements: { kind: 'sr', polarity: 'positive', lead, ask, items, source: 'ai', implies: SR_IMPLIES },
  })
}

/** d.columns = two headings; d.items: [left, right, true or false, why]; coded options, or none for "how many pairs". */
export function pairs(d) {
  const items = toItems(d.items.map(([left, right, truth, why]) => [`${left} – ${right}`, truth, why]))
  const lead = d.lead ?? 'Consider the following pairs:'
  const ask = d.options ? 'Which of the pairs given above are correctly matched?' : 'How many of the above pairs are correctly matched?'
  const table = [`|  | ${d.columns.join(' | ')} |`, '| --- | --- | --- |', ...d.items.map(([left, right], i) => `| ${i + 1}. | ${left} | ${right} |`)].join('\n')
  return base(d, {
    stem: [lead, table, ask].join('\n\n'),
    options: d.options ?? countOptions(items.length, 'pair'),
    format: d.options ? 'pairs-code' : 'pairs-how-many',
    explanation: explain(d.key, items, { word: (i) => `Pair ${i.label}` }, d.close),
    statements: {
      kind: 'pairs',
      polarity: 'positive',
      lead,
      ask,
      items,
      source: 'ai',
      implies: d.options ? Object.fromEntries(CHOICES.map((c) => [c, readCode(d.options[c], items.length)])) : countImplies(items.length),
      columns: d.columns,
    },
  })
}

/**
 * Writes the chapter's file into the draft folder `dir`; ids follow the order of the list, from `first` on.
 * Never into ../data/questions: the file there holds the whole chapter and would be written over.
 */
export function write(chapter, questions, dir, first = 1) {
  if (!dir) throw new Error(`write('${chapter}', …) needs the folder of the draft as its third argument.`)
  if (path.resolve(dir) === path.join(import.meta.dirname, '..', '..', 'data', 'questions'))
    throw new Error('write() makes drafts. Add a checked draft to data/questions with add-questions.mjs.')
  fs.mkdirSync(dir, { recursive: true })
  const out = questions.map((q, i) => ({ id: q.id ?? `n${chapter}-${i + first}`, ...q }))
  for (const q of out) if (q.asOf === undefined) delete q.asOf
  // one kind of apostrophe in every set
  fs.writeFileSync(path.join(dir, `${chapter}.json`), JSON.stringify(out, null, 1).replace(/[‘’]/g, "'") + '\n')
  return out
}
