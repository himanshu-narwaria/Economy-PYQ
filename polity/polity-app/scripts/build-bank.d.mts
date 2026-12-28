import type { Bank, IndexPoint, Question } from '../src/types'

export function problemsOf(
  q: Partial<Question>,
  known: { formats: Set<string>; points: Map<string, { kind: IndexPoint['kind']; chapter: string }> },
): string[]

/** Whether the note a question names is one of its own chapter. */
export function noteProblem(q: Partial<Question>, chapterOfNote: Map<string, string>): string[]

/** Sets `held` on the questions of the two unseen papers, and returns what is wrong with the list. */
export function holdBack(papers: Record<string, string[]>, questions: Partial<Question>[]): string[]

export function buildBank(dir?: string): { bank: Bank; bad: string[] }

/** The text of data/bank.js, and the way back. */
export function bankFile(bank: Bank): string
export function readBankFile(text: string): Bank
