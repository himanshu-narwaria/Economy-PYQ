import { buildBank } from '../../scripts/build-bank.mjs'
import type { Bank, Question } from '../types'
import { isExtra } from './bank'
import { isScorable } from './scoring'

/** For tests only: the app itself never loads this file. */

const { bank } = buildBank()

/** What is in the data folder now. */
export const realBank: Bank = bank

/** UPSC's questions alone. */
export const upscBank: Bank = { ...bank, questions: bank.questions.filter((q) => q.kind === 'upsc') }

/** An answer that is wrong for this question. */
export const wrongOf = (q: Question) => (['a', 'b', 'c', 'd'] as const).find((c) => c !== q.answer && !q.alsoAccepted?.includes(c))!

/** The bank with extra questions (Question.round): those of the data, or as many made-up ones as it has new ones. */
export function withExtra(b: Bank): Bank {
  if (b.questions.some(isExtra)) return b
  const made = b.questions
    .filter((q) => q.kind === 'new' && !q.held)
    .map((q): Question => ({ ...q, id: q.id.replace(/\d+$/, (n) => String(Number(n) + 1000)), round: 2, note: null }))
  return { ...b, questions: [...b.questions, ...made] }
}

/**
 * UPSC's questions with made-up new ones in every chapter, so that a test does not depend on how many new questions
 * have been written. `held` of them are kept back for each of the two unseen papers.
 */
export function fullBank(perChapter = 18, held = 0): Bank {
  const like = bank.questions.find((q) => q.kind === 'upsc' && isScorable(q))!
  const made = bank.taxonomy.subjects.flatMap((s) =>
    s.topics.flatMap((t) =>
      Array.from({ length: perChapter }, (_, i): Question => {
        const q: Question = { ...like, id: `x${t.id}-${i + 1}`, kind: 'new', subject: s.id, topic: t.id }
        delete q.year
        delete q.number
        delete q.page
        const point = t.points[i % Math.max(t.points.length, 1)]?.id
        if (point) q.point = point
        else delete q.point
        return q
      }),
    ),
  )
  // spread over the chapters: every eleventh question
  const at = (n: number) => made[(n * 11 + 3) % made.length]
  for (let n = 0; n < held * 2; n++) at(n).held = n < held ? 1 : 2
  return { ...bank, questions: [...upscBank.questions, ...made] }
}
