import type { ChapterNotes, Choice, Question } from '../types'
import { isExtra } from './bank'

/**
 * After a wrong answer: the one key point, trap or table of the chapter's notes that fits the question best. Extra
 * questions name it themselves (`note`). For the others the topic alone does not tell (a topic such as "Important
 * concepts" covers ten ideas), so the texts are compared:
 *
 * - the same Article of the Constitution counts most
 * - then the same words, and the same pairs of words ("joint sitting"). Each is worth more the fewer notes of the chapter
 *   have it, and less when many questions of the chapter have it: "quorum" says much, "Parliament" little
 * - the same topic is a plus, and decides between notes that fit equally well
 *
 * A note about a wrong option is worse than none: one that has a wrong option in its heading and does not name the right
 * answer is never taken.
 *
 * When nothing fits well there is no note, and the screen offers the notes of the chapter as a whole.
 */
export interface ReadAgainNote {
  kind: 'point' | 'trap' | 'table'
  id: string
  /** the text of a key point, the mistake of a trap, the title of a table */
  text: string
  /** what is true instead (traps) */
  right?: string
  /** the row of the table that fits, as [heading, cell] pairs */
  row?: [string, string][]
  score: number
}

/** Words of every question or of plain English: sharing them says nothing. */
const COMMON = new Set(
  `a about above after all also among an and any are as asked asks at based be because been before both but by can cannot code
  conclusion conclusions consider considers correct correctly could decide decides did do does each either every fact first five following
  for four from give gives given had has have he her here his how if in incorrect include includes information into is it its itself know
  least made make makes many matched may more most must name names neither no none nor not of on one only or order other out over own pair
  pairs question reference regard regarding respect right row rows said same say says second select shall she should so some statement statements still
  such text than that the their them then there these they thing things this those three thus to too true two under up upon was way were
  what when where whether which while who whose why will with within without word words would wrong yet you your india indian
  constitution constitutional article articles section rule new need needs take takes taken away name named names call called use used
  put puts keep keeps kept ask asks go goes went come comes came get gets old today later since until during time step steps
  above below exactly also already ever never always own actually example mean means meant official key answer upsc paper ms mr`.split(/\s+/),
)

/** "powers" and "power", "ministries" and "ministry", "nominated" and "nominates" are one word. */
function stem(w: string): string {
  if (w.length < 4 || /\d/.test(w)) return w
  let s = w.replace(/ies$/, 'y').replace(/(ss|sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1')
  if (s.length > 5) s = s.replace(/(ation|ion|ing|ed|al|ment)$/, '').replace(/e$/, '')
  return s.length >= 3 ? s : w
}

const plainText = (s: string) => s.replace(/<[^>]+>/g, '').replace(/\*\*/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')

const NUMBER = String.raw`\d{1,3}[A-Z]{0,3}(?:\(\w{1,4}\))*`
const ARTICLES = new RegExp(String.raw`\bArt(?:icles?|s)?\.?\s+(${NUMBER}(?:\s*(?:,\s*and|,|and|or|to|-|–|&|read with)\s*${NUMBER})*)`, 'g')

/** The Articles a text names, "Articles 93 to 96" one by one. Clauses are left out: 110(1) is Article 110. */
export function articlesIn(text: string): string[] {
  const out: string[] = []
  for (const m of plainText(text).matchAll(ARTICLES)) {
    const parts = m[1].replace(/\(\w{1,4}\)/g, '').split(/\s*(,\s*and|,|and|or|to|-|–|&|read with)\s*/)
    for (let i = 0; i < parts.length; i += 2) {
      const from = Number(parts[i - 2])
      const to = Number(parts[i])
      if (/^(to|-|–)$/.test(parts[i - 1] ?? '') && to > from && to - from <= 40) for (let n = from + 1; n < to; n++) out.push(String(n))
      out.push(parts[i])
    }
  }
  return out
}

/** Notes save words: "free legal aid (39A), separation of powers (50)". Such numbers are Articles too. */
const bareArticles = (text: string): string[] => [
  ...[...plainText(text).matchAll(/\b(\d{1,3}[A-Z]{1,2})\b/g)].map((m) => m[1]),
  ...[...plainText(text).matchAll(/\((\d{2,3})(?:\(\w{1,3}\))*\)/g)].map((m) => m[1]),
]

/** The words that say something, and each two of them that stand side by side. */
function wordsIn(text: string): Set<string> {
  const out = new Set<string>()
  for (const part of plainText(text).replace(ARTICLES, ' ').toLowerCase().replace(/[’']s\b/g, '').split(/[.;:!?|\n]+/)) {
    const words = part
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 1 && !COMMON.has(w))
      .map(stem)
    words.forEach((w, i) => {
      out.add(w)
      if (i) out.add(`${words[i - 1]} ${w}`)
    })
  }
  return out
}

interface Entry {
  note: Omit<ReadAgainNote, 'score'>
  /** the words of its heading: what a key point begins with in bold, the first cell of a table's row */
  head: Set<string>
  topic?: string
  words: Set<string>
  articles: Set<string>
  /** Articles only its source names */
  basis: Set<string>
}

interface Index {
  entries: Entry[]
  /** from 0 (every note has it) to 1 (one note has it) */
  rare: (kind: 'words' | 'articles', what: string) => number
}
const indexes = new WeakMap<ChapterNotes, Index>()

function indexOf(notes: ChapterNotes, chapter: Question[]): Index {
  // (the extra questions name their note themselves, so they need not be weighed, and the others keep what they had)
  const questions = chapter.filter((q) => !isExtra(q))
  let index = indexes.get(notes)
  if (index) return index
  const entry = (note: Entry['note'], text: string, basis: string, topic?: string, head = ''): Entry => ({
    note,
    head: wordsIn(head),
    topic,
    words: wordsIn(text),
    articles: new Set([...articlesIn(text), ...bareArticles(text)]),
    basis: new Set(articlesIn(basis)),
  })
  const entries = [
    ...(notes.points ?? []).map((p) => entry({ kind: 'point', id: p.id, text: p.text }, p.text, p.basis, p.point, p.text.match(/^\*\*([^*]+)\*\*/)?.[1])),
    ...(notes.traps ?? []).map((x) => entry({ kind: 'trap', id: x.id, text: x.wrong, right: x.right }, `${x.wrong} ${x.right}`, x.basis, x.point)),
    // each row of a table for itself: that is what the student should look at
    ...(notes.tables ?? []).flatMap((t) =>
      t.rows.map((r) =>
        entry({ kind: 'table', id: t.id, text: t.title, row: r.map((cell, i): [string, string] => [t.columns[i], cell]) }, `${t.title} ${r.join(' . ')}`, '', undefined, r[0]),
      ),
    ),
  ]
  const counts = { words: new Map<string, number>(), articles: new Map<string, number>() }
  for (const e of entries) {
    for (const w of e.words) counts.words.set(w, (counts.words.get(w) ?? 0) + 1)
    for (const a of e.articles) counts.articles.set(a, (counts.articles.get(a) ?? 0) + 1)
  }
  // a word that many questions of the chapter have, such as the name of its main law, tells none of them apart
  const asked = new Map<string, number>()
  for (const q of questions) for (const w of wordsIn([q.stem, ...Object.values(q.options)].join('\n'))) asked.set(w, (asked.get(w) ?? 0) + 1)
  const most = Math.log(entries.length + 1)
  index = {
    entries,
    rare: (kind, what) => {
      const inNotes = Math.log((entries.length + 1) / Math.max(1, counts[kind].get(what) ?? 1)) / most
      const share = kind === 'words' && questions.length >= 5 ? (asked.get(what) ?? 0) / questions.length : 0
      return inNotes * (1 - Math.min(0.8, 2 * share))
    },
  }
  indexes.set(notes, index)
  return index
}

/** How much each thing counts. Tuned on 79 real questions of 27 chapters, read one by one (December 2026). */
const WEIGHT = {
  /** an Article the question and the note both name */
  article: 2,
  /** an Article only the note's source names */
  basis: 0.2,
  topic: 1.2,
  words: 4,
  /** two words side by side, on top of the two words */
  pair: 0.6,
  /** evens out long and short notes: the smaller, the better for short ones */
  spread: 2,
  /** the same for the rows of a table, which are the shortest and match by chance most often */
  rowSpread: 5,
  // where in the question a word stands (its text counts 1)
  answer: 1.6,
  wrongOption: 0.4,
  idea: 0.9,
  explanation: 0.35,
  /** bold words of the idea, and of the rest of the explanation */
  bold: 1.3,
  boldLater: 0.8,
  fact: 0.7,
}
/** below this score a note has too little to do with the question */
const ENOUGH = 2.4

/** What the question is about: its words and Articles, each with a weight. */
function subjectOf(q: Question) {
  const words = new Map<string, number>()
  const articles = new Map<string, number>()
  const add = (text: string | undefined, weight: number) => {
    if (!text) return
    for (const w of wordsIn(text)) words.set(w, Math.max(words.get(w) ?? 0, weight))
    for (const a of new Set(articlesIn(text))) articles.set(a, Math.max(articles.get(a) ?? 0, weight))
  }
  add(q.stem, 1)
  for (const [c, text] of Object.entries(q.options)) add(text, c === q.answer ? WEIGHT.answer : WEIGHT.wrongOption)
  // the explanation begins with the idea that decides the question; what follows goes further afield
  const [first, ...more] = (q.explanation ?? '').split(/\n\s*\n/)
  add(first, WEIGHT.idea)
  add(more.join('\n'), WEIGHT.explanation)
  // and its bold words are the ones that decide ("Statement 1: correct" goes with the common words)
  const bold = (text: string, weight: number) => [...text.matchAll(/\*\*([^*]+)\*\*/g)].forEach((m) => add(m[1], weight))
  bold(first, WEIGHT.bold)
  bold(more.join('\n'), WEIGHT.boldLater)
  for (const f of q.facts ?? []) {
    add(f.claim, WEIGHT.fact)
    for (const a of articlesIn(f.basis)) articles.set(a, Math.max(articles.get(a) ?? 0, WEIGHT.fact))
  }
  return { words, articles }
}

/** For each option the words that no other option has: "1833" of "The Charter Act of 1833". "1 and 2 only" has none. */
function ownWords(q: Question): Map<string, string[]> {
  const all = Object.entries(q.options).map(([c, text]) => [c, [...wordsIn(text)].filter((w) => !w.includes(' '))] as const)
  return new Map(all.map(([c, words]) => [c, words.filter((w) => all.every(([other, theirs]) => other === c || !theirs.includes(w)))]))
}

/** Whether a note is about a wrong option: its heading names one, and the right answer is nowhere in it. */
function misleads(e: Entry, own: Map<string, string[]>, q: Question): boolean {
  const rights = [q.answer, ...(q.alsoAccepted ?? [])]
  const names = (words: Set<string>, c: string) => !!own.get(c)?.length && own.get(c)!.every((w) => words.has(w))
  if (!q.answer || !own.get(q.answer)?.length || rights.some((c) => c && names(e.words, c))) return false
  return [...own.keys()].some((c) => !rights.includes(c as Choice) && names(e.head, c))
}

/** `questions` are those of the chapter: they show which words tell its questions apart. `chosen` is the one note to rank. */
export function rankNotes(notes: ChapterNotes | undefined, q: Question, questions: Question[] = [], chosen?: string): ReadAgainNote[] {
  if (!notes) return []
  const { entries, rare } = indexOf(notes, questions)
  const about = subjectOf(q)
  const own = ownWords(q)
  return entries
    .filter((e) => (chosen ? e.note.id === chosen : !misleads(e, own, q)))
    .map((e) => {
      let words = 0
      let all = 0
      for (const w of e.words) {
        const worth = rare('words', w) ** 2 * (w.includes(' ') ? WEIGHT.pair : 1)
        all += worth
        words += worth * (about.words.get(w) ?? 0)
      }
      let articles = 0
      for (const [a, weight] of about.articles) {
        if (e.articles.has(a)) articles += weight * rare('articles', a)
        else if (e.basis.has(a)) articles += (WEIGHT.basis * weight) / Math.sqrt(e.basis.size)
      }
      // a long note shares more words by chance
      const score = (WEIGHT.words * words) / Math.sqrt((e.note.kind === 'table' ? WEIGHT.rowSpread : WEIGHT.spread) + all) + WEIGHT.article * Math.min(1.5, articles) + (q.point && e.topic === q.point ? WEIGHT.topic : 0)
      return { ...e.note, score }
    })
    .sort((a, b) => b.score - a.score)
}

/**
 * Set by hand, after reading what the words had led to for every UPSC question, and for the new ones
 * with a weak match (26 December 2026): the note that holds
 * the reason, or null where no note does.
 */
export const BY_HAND: Record<string, string | null> = {
  '2017-gs-036': 'k10-1', // no way to enforce the duties, not where they come from
  '2020-gs-004': 'k8-12', // untouchability is Article 17
  '2020-gs-006': null, // the Act on fiscal responsibility
  '2020-gs-012': 'k9-2', // the welfare State is Article 38
  '2020-gs-019': 'k14-3', // a Minister for six months without a seat
  '2024-gs-072': null, // which languages the 71st Amendment added
  '2026-gs-051': 'k26-5', // the vaccine contract
  '2026-gs-059': 't15-2', // the committee has a row of its own
  'n8-5': null, // Article 15(5)
  'n13-13': null, // what the Vice-President does while acting as President
  'n15-61': null, // the rights of a nominated member
  'n20-61': null, // where the Election Commission gives an opinion or a certificate
  'n28-13': null, // maternity benefit
  'n29-2': null, // which offences can bring community service
}

/** The note that was set for a question by its writer, or by hand: null when no note has the point, undefined when nobody has looked. */
const setNote = (q: Question): string | null | undefined => (q.note !== undefined ? q.note : BY_HAND[q.id])

/** Whether it is known that the notes of its chapter do not teach what the question asks: then they are not offered at all. */
export const notInNotes = (q: Question): boolean => setNote(q) === null

/**
 * Of a table that the writer of a question set, the words may choose a row only when they do so clearly: the next row has at
 * most half of its score. A wrong row says the opposite of the answer ("two doctors" where one is right); without a row the
 * student gets the title and opens the table.
 */
const CLEARLY = 2

export function noteToRead(notes: ChapterNotes | undefined, q: Question, questions: Question[] = []): ReadAgainNote | undefined {
  // set by whoever wrote the question, or by hand: of a table the words choose only the row
  const set = setNote(q)
  if (set === null) return undefined
  const [chosen, next] = set ? rankNotes(notes, q, questions, set) : []
  if (chosen?.row && q.note && next && (chosen.score < ENOUGH || chosen.score < CLEARLY * next.score)) return { ...chosen, row: undefined }
  if (chosen) return chosen
  const [best] = rankNotes(notes, q, questions)
  return best?.score >= ENOUGH ? best : undefined
}
