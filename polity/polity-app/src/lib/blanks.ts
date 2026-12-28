// The **bold** words of a note, and which of them recall mode hides. Without imports, because scripts/check-new.mjs
// reads this file as well.

export interface Piece {
  text: string
  bold: boolean
}

/** A text cut at its **bold** words. A lone pair of stars stays as it is. */
export function pieces(text: string): Piece[] {
  return text
    .split(/(\*\*[^*]+(?:\*[^*]+)*\*\*)/)
    .filter(Boolean)
    .map((t) => (/^\*\*.+\*\*$/s.test(t) ? { text: t.slice(2, -2), bold: true } : { text: t, bold: false }))
}

export const plain = (text: string): string => pieces(text).map((p) => p.text).join('')

/** Where a sentence ends: not after an initial ("B. R. Ambedkar") or a short form ("Dr. Ambedkar"). */
const SENTENCE_END = /(?<!\b(?:[A-Z]|Dr|Mr|Mrs|Smt|St|No|Art|vs?))[.?!]["”’')]*\s+(?=["“‘'(]*[\p{Lu}\d])/gu

/**
 * Which pieces of a key point recall mode hides, by their number in pieces(). A blank must be answerable from the
 * words that stay, so these bold parts stay in sight:
 * - what the point is about: a bold part it begins with ("Article 131 is for ...")
 * - a question, and a label: a bold part before a colon at the beginning of a sentence. In the middle of a sentence it
 *   is an answer ("It is **never dissolved**: one-third retires every second year")
 * - a whole sentence in bold, or all of it but "The": nothing would be left to go by
 * - what a sentence begins with, when the sentence hides something else as well ("Demands for grants need ..."),
 *   or when it is a "No" or "Not" that turns the sentence round
 */
export function blanks(text: string): Set<number> {
  const list = pieces(text)
  const all = plain(text)
  const ends = [...all.matchAll(SENTENCE_END)].map((m) => m.index + m[0].length)
  let at = 0
  const bold = list.flatMap((p, i) => {
    const from = at
    at += p.text.length
    return p.bold ? [{ i, from, to: at, text: p.text }] : []
  })
  const words = (s: string) => /[\p{L}\p{N}]/u.test(s)
  const startOf = (b: { from: number }) => Math.max(0, ...ends.filter((e) => e <= b.from))
  const isLabel = (b: { from: number; to: number; text: string }) =>
    !words(all.slice(startOf(b), b.from)) && (/:["”’')]*\s*$/.test(b.text) || /^["”’')]*:/.test(all.slice(b.to)))
  const asks = bold.filter((b) => words(all.slice(0, b.from)) && !/\?["”’')]*\s*$/.test(b.text) && !isLabel(b))
  return new Set(
    asks
      .filter((b) => {
        const start = startOf(b)
        const end = Math.min(all.length, ...ends.filter((e) => e >= b.to))
        if (!words(`${all.slice(start, b.from)} ${all.slice(b.to, end)}`.replace(/\b(the|an?)\b/gi, ''))) return false
        if (words(all.slice(start, b.from))) return true
        return words(all.slice(b.to, end)) && !/^(no|not|never)\b/i.test(b.text) && !asks.some((x) => x.from >= b.to && x.to <= end)
      })
      .map((b) => b.i),
  )
}
