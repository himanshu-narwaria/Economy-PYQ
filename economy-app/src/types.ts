export type Choice = 'a' | 'b' | 'c' | 'd'
export const CHOICES: Choice[] = ['a', 'b', 'c', 'd']

/**
 * Where a question comes from. The two are never counted together as "asked by UPSC":
 * - upsc: a real question from a UPSC GS Paper 1, 2016 on
 * - new: written by AI for a chapter of the book's index and checked by a second AI
 */
export type QuestionKind = 'upsc' | 'new'

/** How well an answer is verified. `dropped` = UPSC cancelled the question; `ai-checked` = a new question. */
export type AnswerStatus = 'official' | 'provisional' | 'dropped' | 'ai-checked'

export interface Question {
  id: string
  kind: QuestionKind
  /** UPSC questions only: the paper's year, the question's number and the page of the scan it is on */
  year?: number
  number?: number
  page?: number
  stem: string
  options: Record<Choice, string>
  answer: Choice | null
  /** other options the official key also accepts (rare) */
  alsoAccepted?: Choice[]
  answerStatus: AnswerStatus
  answerNote?: string
  /** the pillar's id, "1" to "6" */
  subject: string
  /** the chapter's id as the index numbers it: "10", "40A" */
  topic: string
  format: string
  explanation?: string
  /** the Quick solve card: the fastest sound route to the answer */
  quick?: QuickSolve
  /** the question split into single statements (statement and pair questions only) */
  statements?: StatementSet
  /** new questions: the point of the index it was written for ("10.10") */
  point?: string
  /** new questions: each fact it rests on, and where that fact was found */
  facts?: { claim: string; basis: string }[]
  /** new questions whose facts can change: the day they were checked, yyyy-mm-dd */
  asOf?: string
}

/** One line of the book's index. */
export interface IndexPoint {
  id: string
  title: string
  page: number
  /** settled: will not change; can-change: a rate, limit or scheme that may; no-question: nothing to ask */
  kind: 'settled' | 'can-change' | 'no-question'
}

/** A chapter of the book. The code taken from the Prelims PYQ app calls it a topic. */
export interface Topic {
  id: string
  name: string
  points: IndexPoint[]
}

/** One of the six pillars. The code taken from the Prelims PYQ app calls it a subject. */
export interface Subject {
  id: string
  name: string
  short: string
  topics: Topic[]
}

export interface Format {
  id: string
  name: string
  short: string
}

export interface PaperInfo {
  year: number
  series: string
  answerSources: { name: string; url?: string; kind: string }[]
}

export interface Bank {
  builtAt: string
  taxonomy: { subjects: Subject[]; formats: Format[] }
  papers: PaperInfo[]
  questions: Question[]
  /** the named solving moves a Quick solve card points to */
  solveMoves: SolveMove[]
}

/** A Quick solve card: AI-written, checked by a second AI. */
export interface QuickSolve {
  kind: 'route' | 'recall'
  start: string
  steps: string[]
  needs: string
  watch?: string
  unsure?: string
  moves: string[]
}

export interface SolveMove {
  id: string
  name: string
  how: string
  fails: string
}

export type Confidence = 'sure' | 'fair' | 'guess'
export type Mode = 'practice' | 'mock' | 'revision'

export interface Attempt {
  qid: string
  /** epoch ms */
  t: number
  choice: Choice | null
  /** null when the question was dropped by UPSC or has no answer */
  correct: boolean | null
  confidence: Confidence | null
  mode: Mode
  mockId?: string
  /** how the student judged each statement before choosing (statement questions, optional) */
  marks?: Record<string, Mark>
  /** the student chose to skip instead of answering (choice is null) */
  skipped?: boolean
  /** the answer was shown before the student had ever answered the question (choice is null) */
  seen?: boolean
  /** why the student thinks they got it wrong, tagged after seeing the answer */
  why?: WhyWrong
  /** when the reason was last set or cleared, so the newer choice wins when two tabs are merged */
  wu?: number
}

/** Reasons a student can give for a wrong answer. */
export type WhyWrong = 'unknown' | 'confused' | 'misread' | 'overthought' | 'slip'

export interface Srs {
  /** 0-based index into the interval ladder */
  box: number
  /** local day number (days since epoch, local time) when it is next due */
  due: number
  /** last miss was answered as "Sure": a misconception, so it is revised first */
  hot?: boolean
}

export interface QState {
  note?: string
  bookmarked?: boolean
  flag?: { text: string; t: number }
  srs?: Srs
  /** set when a question has climbed the whole ladder */
  mastered?: boolean
  /** epoch ms of the last change to this record */
  u?: number
  /**
   * When each part last changed, also when it was removed. Two copies of a record are merged part by part, so
   * a note made on one device is not lost to an answer given later on another. Records saved before December
   * 2026 have no `at`: `u` then stands for every part they hold. "srs" covers `mastered` too.
   */
  at?: Partial<Record<QPart, number>>
}

export type QPart = 'note' | 'bookmarked' | 'flag' | 'srs'

/** A timed test (see lib/tests.ts), running or submitted. */
export interface MockSession {
  id: string
  paperKey: string
  /** its questions, in order */
  ids?: string[]
  title?: string
  startedAt: number
  /** total allowed time */
  durationMs: number
  answers: Record<string, Choice>
  confidence: Record<string, Confidence>
  review: Record<string, boolean>
  /** last question index viewed */
  cursor: number
  /** statement marks per question */
  marks?: Record<string, Record<string, Mark>>
  /** milliseconds spent on each question */
  timeOn?: Record<string, number>
  /** when this copy last changed, so the newer copy wins when two tabs are merged */
  u?: number
  submittedAt?: number
}

export interface Progress {
  version: 1
  attempts: Attempt[]
  q: Record<string, QState>
  mocks: MockSession[]
  /** epoch ms of the last change */
  savedAt?: number
  settings?: Settings
  /** when settings last changed; the newer settings win in a merge */
  settingsAt?: number
  /**
   * Set when progress is reset or replaced by an import. Copies from different epochs are never merged:
   * the later epoch wins outright, so a reset or import is not undone by another open tab.
   */
  epoch?: number
  /** ids of deleted tests, so a merge does not bring them back */
  deletedMocks?: string[]
}

/** One statement, pair or row of a statement question, with whether it is itself correct. */
export interface StatementItem {
  label: string
  text: string
  truth: boolean
  /** the explanation's reason for this item, or empty */
  why: string
}

export interface StatementSet {
  kind: 'statements' | 'pairs' | 'sr'
  /** negative: the question asked which items are NOT correct */
  polarity: 'positive' | 'negative'
  /** the sentence that introduces the items; some items only make sense after it */
  lead: string
  /** the question sentence, without the answer-code line */
  ask?: string
  items: StatementItem[]
  source: string
  disputed?: boolean
  /** match-the-pair questions: the table's two column headings */
  columns?: string[]
  /** what each option says: {label: truth} for coded and Statement-I/II options, {count} for "how many" */
  implies: Partial<Record<Choice, Record<string, boolean | number>>>
}

/** t = the student says the item is correct, f = incorrect */
export type Mark = 't' | 'f'

export interface Settings {
  /** epoch ms of the last export, for the backup reminder */
  lastBackup?: number
  /** questions to answer per day */
  dailyGoal?: number
  /** hide the options until asked for, to force recall first */
  recall?: boolean
  /** revision questions hide their options until you have recalled the answer; on unless turned off */
  recallRevision?: boolean
  /** letter and number shortcut keys (A–D, 1–3) while answering; on unless turned off */
  shortcuts?: boolean
}

export type QStatus = 'unattempted' | 'correct' | 'wrong'
