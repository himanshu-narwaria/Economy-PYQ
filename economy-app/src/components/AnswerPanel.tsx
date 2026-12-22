import { useEffect, useRef, useState } from 'react'
import { pageImageUrl, useBank } from '../lib/bank'
import { isAccepted } from '../lib/scoring'
import { dayNumber, dayToDate } from '../lib/srs'
import { actions, getProgress, useProgress } from '../lib/store'
import { Modal } from './Modal'
import type { AnswerStatus, Choice, Question, WhyWrong } from '../types'
import { WHY_LABEL } from '../lib/insights'
import { Markdown } from './Markdown'
import { QuickSolveCard } from './QuickSolve'

const STATUS_TEXT: Partial<Record<AnswerStatus, { label: string; detail: string }>> = {
  provisional: {
    label: 'UPSC provisional key',
    detail: 'UPSC’s final key for this paper is not out yet. A few answers may change when it is.',
  },
  'ai-checked': {
    label: 'AI-written, checked by a second AI',
    detail: 'This is a practice question, not a UPSC question. The facts it rests on, with their sources, are below.',
  },
  dropped: {
    label: 'Dropped by UPSC',
    detail: 'UPSC cancelled this question. It carries no marks and is left out of scores.',
  },
}

export function AnswerStatusBadge({ q }: { q: Question }) {
  const s = STATUS_TEXT[q.answerStatus]
  if (!s) {
    // official key: nothing to warn about, but its note can still matter (a contested answer, a fact since changed)
    if (!q.answerNote) return null
    return (
      <div className="status-note status-info">
        <strong>About this answer.</strong> {q.answerNote}
      </div>
    )
  }
  return (
    <div className={'status-note status-' + q.answerStatus}>
      <strong>{s.label}.</strong> {s.detail}
      {q.answerNote && <> {q.answerNote}</>}
    </div>
  )
}

export function PageModal({ q, onClose }: { q: Question; onClose: () => void }) {
  const url = pageImageUrl(q)
  return (
    <Modal label="Original page" onClose={onClose}>
      <div className="modal modal-page">
        <header className="modal-head">
          <span>
            Original scan · {q.year} · page {q.page} · Q{q.number}
          </span>
          <span className="row gap">
            <a href={url} target="_blank" rel="noreferrer">
              Open full size
            </a>
            <button className="btn btn-quiet" onClick={onClose}>
              Close
            </button>
          </span>
        </header>
        <div className="modal-scroll">
          <img src={url} alt={`Scanned page ${q.page} of the ${q.year} paper`} />
        </div>
      </div>
    </Modal>
  )
}

/**
 * Tools that sit under every revealed question: the original page (UPSC questions), a note, a flag.
 * Give it the question's id as its key: each question then has its own, and what was typed is saved when it goes.
 */
export function QuestionTools({ q }: { q: Question }) {
  const progress = useProgress()
  const qs = progress.q[q.id] ?? {}
  const [showPage, setShowPage] = useState(false)
  const [panel, setPanel] = useState<'' | 'note' | 'flag'>('')
  const [note, setNote] = useState('')
  const [flag, setFlag] = useState('')

  // What is typed and not saved yet. It is saved by itself on leaving the question or the app, so that a note
  // is never lost to pressing Next; only Cancel throws it away.
  const typed = useRef<{ note?: string; flag?: string }>({})
  // (a box left empty takes a saved note away only with "Save note")
  const saveTyped = () => {
    const t = typed.current
    typed.current = {}
    if (t.note?.trim()) actions.setNote(q.id, t.note)
    if (t.flag?.trim()) actions.setFlag(q.id, t.flag.trim())
  }
  const save = useRef(saveTyped)
  save.current = saveTyped
  useEffect(() => {
    const leave = () => save.current()
    const hide = () => {
      if (document.visibilityState === 'hidden') leave()
    }
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.removeEventListener('pagehide', leave)
      document.removeEventListener('visibilitychange', hide)
      leave()
    }
  }, [])
  /** Open one of the two boxes with what is saved, or close the open one and keep what was typed. */
  const toggle = (which: 'note' | 'flag') => {
    saveTyped()
    if (panel === which) return setPanel('')
    const now = getProgress().q[q.id]
    setNote(now?.note ?? '')
    setFlag(now?.flag?.text ?? '')
    setPanel(which)
  }
  const cancel = () => {
    typed.current = {}
    setPanel('')
  }

  return (
    <div className="tools">
      {/* one quiet row; bookmarking is the ☆ at the top of the question, so it is not repeated here */}
      <div className="row gap wrap tools-row">
        {q.kind === 'upsc' && (
          <button className="btn btn-quiet btn-small" onClick={() => setShowPage(true)}>
            View original page
          </button>
        )}
        <button className={'btn btn-quiet btn-small' + (qs.note ? ' is-on' : '')} onClick={() => toggle('note')}>
          {qs.note ? 'Edit note' : 'Add note'}
        </button>
        <button className={'btn btn-quiet btn-small' + (qs.flag ? ' is-warn' : '')} onClick={() => toggle('flag')}>
          {qs.flag ? 'Flagged' : 'Report an error'}
        </button>
      </div>

      {qs.note && panel !== 'note' && <p className="note-preview">{qs.note}</p>}

      {panel === 'note' && (
        <div className="tool-panel">
          <label htmlFor="note">My note on this question</label>
          <textarea
            id="note"
            rows={3}
            value={note}
            onChange={(e) => {
              setNote(e.target.value)
              typed.current.note = e.target.value
            }}
            autoFocus
          />
          <div className="row gap">
            <button
              className="btn"
              onClick={() => {
                typed.current = {}
                actions.setNote(q.id, note)
                setPanel('')
              }}
            >
              Save note
            </button>
            <button className="btn btn-quiet" onClick={cancel}>
              Cancel
            </button>
          </div>
          <p className="muted small">Also saved by itself when you move to another question.</p>
        </div>
      )}

      {panel === 'flag' && (
        <div className="tool-panel">
          <label htmlFor="flag">What looks wrong? (text, options or answer)</label>
          <textarea
            id="flag"
            rows={2}
            value={flag}
            onChange={(e) => {
              setFlag(e.target.value)
              typed.current.flag = e.target.value
            }}
            autoFocus
          />
          <div className="row gap">
            <button
              className="btn"
              onClick={() => {
                typed.current = {}
                actions.setFlag(q.id, flag.trim() || 'Flagged')
                setPanel('')
              }}
            >
              Save flag
            </button>
            {qs.flag && (
              <button
                className="btn btn-quiet"
                onClick={() => {
                  typed.current = {}
                  actions.setFlag(q.id, null)
                  setPanel('')
                }}
              >
                Remove flag
              </button>
            )}
          </div>
          <p className="muted small">Flags are saved on this device. Export them from the Me tab to get them fixed.</p>
        </div>
      )}

      {showPage && <PageModal q={q} onClose={() => setShowPage(false)} />}
    </div>
  )
}

/** One tap to say why a question was missed; the Me page turns these into a pattern. */
function WhyChips({ q }: { q: Question }) {
  const progress = useProgress()
  let current: WhyWrong | undefined
  for (let i = progress.attempts.length - 1; i >= 0; i--) {
    const a = progress.attempts[i]
    if (a.qid === q.id && a.correct === false) {
      current = a.why
      break
    }
  }
  const options: WhyWrong[] = ['unknown', 'confused', 'misread', 'overthought']
  return (
    <div className="why-chips" role="group" aria-label="Why did you miss it?">
      <span className="muted small">Why did you miss it?</span>
      {options.map((w) => (
        <button
          key={w}
          type="button"
          className={'chip chip-soft' + (current === w ? ' is-on' : '')}
          aria-pressed={current === w}
          onClick={() => actions.tagMistake(q.id, current === w ? null : w)}
        >
          {WHY_LABEL[w]}
        </button>
      ))}
    </div>
  )
}

/** Text with its web addresses made into links. */
function SourceText({ text }: { text: string }) {
  // a closing bracket or full stop right after a link belongs to the sentence, unless the link has an opening bracket
  const parts: string[] = []
  for (const piece of text.split(/(https?:\/\/[^\s]+)/g)) {
    if (!/^https?:\/\//.test(piece)) {
      parts.push(piece)
      continue
    }
    let url = piece.replace(/[.,;]+$/, '')
    while (url.endsWith(')') && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0)) url = url.slice(0, -1).replace(/[.,;]+$/, '')
    parts.push(url, piece.slice(url.length))
  }
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noreferrer">
            {p.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48)}
            {p.length > 56 ? '…' : ''}
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  )
}

/** New questions: what the answer rests on, where each fact was found, and the day it was checked. */
function Sources({ q }: { q: Question }) {
  if (!q.facts?.length) return null
  return (
    <details className="sources">
      <summary>Facts and sources ({q.facts.length})</summary>
      <ul className="plain-list">
        {q.facts.map((f, i) => (
          <li key={i}>
            <span>
              {f.claim}{' '}
              <span className="muted">
                Source: <SourceText text={f.basis} />
              </span>
            </span>
          </li>
        ))}
      </ul>
      {q.asOf && (
        <p className="muted small">
          Checked on {new Date(q.asOf + 'T00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}. Rates, limits and
          schemes can change after that.
        </p>
      )}
    </details>
  )
}

/** Everything shown once an answer is revealed. */
export function AnswerPanel({ q, choice }: { q: Question; choice: Choice | null }) {
  const progress = useProgress()
  const bank = useBank()
  const srs = progress.q[q.id]?.srs
  const scorable = q.answer !== null && q.answerStatus !== 'dropped'
  const correct = scorable && isAccepted(q, choice)
  const format = bank.formatById.get(q.format)
  const answerText = [q.answer, ...(q.alsoAccepted ?? [])].map((c) => `(${c})`).join(' or ')

  let verdict: { cls: string; text: string }
  if (!scorable) verdict = { cls: 'neutral', text: q.answerStatus === 'dropped' ? 'Not scored' : 'No answer available' }
  else if (!choice) verdict = { cls: 'neutral', text: `Answer: ${answerText}` }
  else if (correct) verdict = { cls: 'good', text: 'Correct' }
  else verdict = { cls: 'bad', text: `Wrong. The answer is ${answerText}` }

  let revisionLine = ''
  if (srs) {
    const days = srs.due - dayNumber()
    revisionLine =
      days <= 0
        ? 'Due for revision today.'
        : `Comes back for revision ${days === 1 ? 'tomorrow' : 'on ' + dayToDate(srs.due).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}.`
  }

  return (
    <div className="answer-panel">
      {/* spoken through the page's message area and given focus by useQuestionFocus: no status role here */}
      <div className={'verdict verdict-' + verdict.cls}>{verdict.text}</div>
      {verdict.cls === 'bad' && <WhyChips q={q} />}
      <AnswerStatusBadge q={q} />
      {revisionLine && <p className="muted small">{revisionLine}</p>}
      {q.quick && <QuickSolveCard q={q} />}
      {q.explanation && (
        <section className="explanation">
          <h3>
            Explanation <span className="tag">AI-written study note, not an official solution</span>
          </h3>
          <Markdown text={q.explanation} />
        </section>
      )}
      <Sources q={q} />
      {format && <p className="muted small">Format: {format.name}</p>}
      <QuestionTools key={q.id} q={q} />
    </div>
  )
}
