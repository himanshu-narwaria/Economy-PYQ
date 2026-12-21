import type { Bank, IndexPoint, Question } from '../src/types'

export function problemsOf(
  q: Partial<Question>,
  known: { formats: Set<string>; points: Map<string, { kind: IndexPoint['kind']; chapter: string }> },
): string[]

export function buildBank(dir?: string): { bank: Bank; bad: string[] }
