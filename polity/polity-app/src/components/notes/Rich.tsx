import { Fragment, useContext, type ReactNode } from 'react'
import { useBank } from '../../lib/bank'
import { blanks, markWords, pieces } from '../../lib/notes'
import { usePractice } from '../../lib/usePractice'
import { SourceText } from '../AnswerPanel'
import { RecallContext } from './Recall'

/**
 * Something recall mode hides. The text keeps its place while it is hidden, so nothing moves when it opens; it is
 * invisible, not just faint, so it cannot be read, selected or heard before that.
 */
export function Hidden({ k, label, className = '', children }: { k: string; label: string; className?: string; children: ReactNode }) {
  const recall = useContext(RecallContext)
  if (!recall.on) return <>{children}</>
  const open = recall.open.has(k)
  return (
    <button
      type="button"
      className={'hid' + (open ? ' is-open' : '') + (className && ' ' + className)}
      aria-expanded={open}
      aria-label={open ? undefined : label}
      onClick={() => recall.toggle(k)}
    >
      <span className="hid-text">{children}</span>
    </button>
  )
}

/** Plain text with the words of a search marked. */
export function Marks({ text, words = [] }: { text: string; words?: string[] }) {
  if (!words.length) return <>{text}</>
  return <>{markWords(text, words).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : <Fragment key={i}>{p.text}</Fragment>))}</>
}

/** Brackets, quotes and stops that touch a button belong on its line: a browser would break the line there. */
function touching(parts: string[], i: number): { before: string; after: string } {
  const before = parts[i - 1]?.match(/[([“‘"']+$/)?.[0] ?? ''
  const after = parts[i + 1]?.match(/^[)\]”’"'.,;:!?%]+/)?.[0] ?? ''
  if (before) parts[i - 1] = parts[i - 1].slice(0, -before.length)
  if (after) parts[i + 1] = parts[i + 1].slice(after.length)
  return { before, after }
}
const Together = ({ before, after, children }: { before: string; after: string; children: ReactNode }) =>
  before || after ? (
    <span className="together">
      {before}
      {children}
      {after}
    </span>
  ) : (
    <>{children}</>
  )

/** "2024 Q68" in a note opens that question. */
function WithQuestions({ text, words }: { text: string; words?: string[] }) {
  const bank = useBank()
  const practise = usePractice()
  const parts = text.split(/\b(20\d\d,? Q\.?\s?\d{1,3})\b/)
  if (parts.length === 1) return <Marks text={text} words={words} />
  const near = parts.map((_, i) => (i % 2 ? touching(parts, i) : null))
  return (
    <>
      {parts.map((part, i) => {
        const m = i % 2 ? part.match(/^(\d{4}).*?(\d+)$/) : null
        const q = m && bank.questions.find((x) => x.year === Number(m[1]) && x.number === Number(m[2]))
        const plainly = <Marks text={part} words={words} />
        return near[i] ? (
          <Together key={i} {...near[i]}>
            {q ? (
              <button type="button" className="q-ref" title="Open this UPSC question" onClick={() => practise([q], `UPSC ${q.year}, question ${q.number}`)}>
                {part}
              </button>
            ) : (
              plainly
            )}
          </Together>
        ) : (
          <Fragment key={i}>{plainly}</Fragment>
        )
      })}
    </>
  )
}

/** A note's text. With `id`, recall mode hides its key words. */
export function Rich({ text, id, words }: { text: string; id?: string; words?: string[] }) {
  const list = pieces(text)
  const parts = list.map((p) => p.text)
  const hides = id ? blanks(text) : null
  const near = list.map((_, i) => (hides?.has(i) ? touching(parts, i) : null))
  return (
    <>
      {list.map((p, i) =>
        !p.bold ? (
          <WithQuestions key={i} text={parts[i]} words={words} />
        ) : near[i] ? (
          <Together key={i} {...near[i]}>
            <Hidden k={`${id}:${i}`} label="Hidden word. Show it.">
              <strong>
                <Marks text={p.text} words={words} />
              </strong>
            </Hidden>
          </Together>
        ) : (
          <strong key={i}>
            <Marks text={p.text} words={words} />
          </strong>
        ),
      )}
    </>
  )
}

export interface Source {
  basis: string
  /** words copied from the source */
  quote?: string
}

/** Where some notes come from: one line until it is opened. */
export function NoteSources({ list }: { list: Source[] }) {
  const own = new Map<string, Source>()
  for (const s of list) if (s.basis.trim()) own.set(s.basis.trim() + '|' + (s.quote ?? ''), s)
  if (!own.size) return null
  return (
    <details className="note-sources">
      <summary>{own.size === 1 ? 'Source' : `Sources (${own.size})`}</summary>
      <ul>
        {[...own].map(([key, s]) => (
          <li key={key}>
            {s.quote && <q>{s.quote.trim().replace(/^["“]|["”]$/g, '')}</q>} <SourceText text={s.basis} />
          </li>
        ))}
      </ul>
    </details>
  )
}
