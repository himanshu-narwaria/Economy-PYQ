import type { MouseEvent } from 'react'
import type { Choice, Mark, Question } from '../types'
import { attemptAdvice, splitStem } from '../lib/statements'
import { Markdown } from './Markdown'

interface Props {
  q: Question
  marks: Record<string, Mark>
  onMark?: (label: string, m: Mark | null) => void
  /** options still consistent with the marks */
  left: Choice[]
  revealed: boolean
}

/** On a phone the buttons of a statement longer than this stand one above the other, to leave it more width. */
const LONG = 60

/**
 * Judge each statement before choosing an option. Options the marks rule out are struck through, and a
 * line says whether attempting is worth it. After the answer, each row shows the truth and whether the
 * judgement was right: this is how statement questions are cracked in the exam.
 *
 * The statements are the question's own text, printed once with the buttons beside them (QuestionBody puts
 * this between the text above and below them). A table of pairs, or of three columns, keeps its columns on a wide
 * screen; on a phone each row stands on its own with its headings. Where the statements cannot be taken out of the
 * text, they are printed again here, in full.
 */
export function StatementJudge({ q, marks, onMark, left, revealed }: Props) {
  const st = q.statements
  if (!st) return null
  const parts = splitStem(q)
  const table = parts?.table
  const noun = st.kind !== 'pairs' ? 'statement' : (table?.columns.length ?? st.columns?.length ?? 2) > 2 ? 'row' : 'pair'
  const yes = st.kind === 'pairs' ? 'Matched' : 'Correct'
  const no = st.kind === 'pairs' ? 'Not matched' : 'Incorrect'
  const markedCount = Object.keys(marks).length
  const advice = attemptAdvice(left)
  const rightCount = st.items.filter((it) => marks[it.label] && (marks[it.label] === 't') === it.truth).length
  // the same button again takes the mark off, but the second click of a double-click does not
  const mark = (e: MouseEvent, label: string, m: Mark) => {
    if (e.detail > 1) return
    onMark?.(label, marks[label] === m ? null : m)
  }
  const youJudged = revealed && markedCount > 0 && (
    <span className="muted small">
      You judged {rightCount} of {markedCount} right
    </span>
  )

  return (
    <section
      className={'judge' + (revealed ? ' is-revealed' : '') + (parts ? ' is-inline' : '') + (table ? ' is-table' : '')}
      aria-label={`Judge each ${noun}`}
    >
      {!parts && (
        <header className="judge-head">
          <strong>{revealed ? `Each ${noun}, per the key` : `Judge each ${noun} first`}</strong>
          {!revealed && <span className="muted small">Options that don’t fit are struck out.</span>}
          {youJudged}
        </header>
      )}
      {/* the headings of the table; each cell also carries its own for a screen reader and on a phone */}
      {table && (
        <div className="judge-cols" aria-hidden>
          <span className="judge-cells">
            {table.columns.map((c, i) => (
              <Markdown key={i} inline text={c} />
            ))}
          </span>
        </div>
      )}
      <ol className="judge-list">
        {st.items.map((it, i) => {
          const m = marks[it.label]
          const verdict = revealed && m ? ((m === 't') === it.truth ? 'right' : 'wrong') : ''
          const text = parts ? parts.items[i] : it.text
          const label = st.kind === 'sr' ? 'I'.repeat(i + 1) : it.label
          return (
            <li key={it.label} className={'judge-row' + (verdict ? ' is-' + verdict : '') + (text.length > LONG ? ' is-long' : '')}>
              <span className="judge-label">
                {st.kind === 'sr' && <span className="sr-only">Statement </span>}
                {label}
              </span>
              {table ? (
                <span className="judge-text judge-cells">
                  {table.rows[i].map((cell, k) => (
                    <span key={k}>
                      <span className="judge-col">
                        <Markdown inline text={table.columns[k]} />
                        <span className="sr-only">: </span>
                      </span>
                      <Markdown inline text={cell} />
                    </span>
                  ))}
                </span>
              ) : (
                <Markdown inline className="judge-text" text={text} />
              )}
              {revealed ? (
                <span className="judge-truth">
                  {st.kind === 'pairs' ? (it.truth ? 'Matched' : 'Not matched') : it.truth ? 'True' : 'False'}
                  {verdict === 'right' && <em className="judge-you is-right"> · you got it</em>}
                  {verdict === 'wrong' && (
                    <em className="judge-you is-wrong"> · you said {m === 't' ? yes.toLowerCase() : no.toLowerCase()}</em>
                  )}
                </span>
              ) : (
                <span className="judge-buttons" role="group" aria-label={`${noun} ${label}`}>
                  <button
                    type="button"
                    className={'jb jb-t' + (m === 't' ? ' is-on' : '')}
                    aria-pressed={m === 't'}
                    onClick={(e) => mark(e, it.label, 't')}
                    title={yes}
                  >
                    ✓<span className="sr-only"> {yes}</span>
                  </button>
                  <button
                    type="button"
                    className={'jb jb-f' + (m === 'f' ? ' is-on' : '')}
                    aria-pressed={m === 'f'}
                    onClick={(e) => mark(e, it.label, 'f')}
                    title={no}
                  >
                    ✗<span className="sr-only"> {no}</span>
                  </button>
                </span>
              )}
            </li>
          )
        })}
      </ol>
      {/* the status area is there before the first mark, so a screen reader hears the advice when it appears */}
      {!revealed && (
        <div role="status">
          {markedCount > 0 ? (
            <p className={'judge-advice tone-' + advice.tone}>{advice.text}</p>
          ) : (
            parts && <p className="judge-hint muted small">Judge each {noun} first: options that don’t fit are struck out.</p>
          )}
        </div>
      )}
      {parts && youJudged && <p className="judge-hint">{youJudged}</p>}
      {st.disputed && revealed && <p className="muted small">This answer is disputed; see the explanation.</p>}
    </section>
  )
}
