import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Modal } from '../components/Modal'
import { QuestionBody } from '../components/QuestionBody'
import { StatementJudge } from '../components/StatementJudge'
import { announce, focusOn, QUESTION_HEADING, QUESTION_HEADING_SELECTOR } from '../lib/a11y'
import { sourceLabel, useBank } from '../lib/bank'
import { shortcutBlocked } from '../lib/keys'
import { possibleOptions } from '../lib/statements'
import { CONFIDENCE_LABEL } from '../lib/stats'
import { actions, useProgress } from '../lib/store'
import { testQuestions, testTitle } from '../lib/tests'
import { CHOICES, type Choice, type Confidence, type MockSession } from '../types'

const LEVELS: Confidence[] = ['sure', 'fair', 'guess']

function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * The time by the test's own clock. Setting the computer's clock back does not give more time: it never runs
 * behind the time that has really passed since the page opened, nor behind the last change to the test.
 */
function useTestClock(test: MockSession | undefined): { left: number; now: () => number } {
  const opened = useRef({ clock: Math.max(Date.now(), test?.u ?? 0), ticks: performance.now() })
  const now = useCallback(() => Math.max(Date.now(), Math.round(opened.current.clock + performance.now() - opened.current.ticks)), [])
  const [time, setTime] = useState(now)
  useEffect(() => {
    const t = setInterval(() => setTime(now()), 500)
    return () => clearInterval(t)
  }, [now])
  return { left: test ? test.startedAt + test.durationMs - time : 0, now }
}

/** A timed test being taken: one question at a time, no answers, until it is submitted or the time is over. */
export default function TestRun() {
  const { id = '' } = useParams()
  const bank = useBank()
  const progress = useProgress()
  const navigate = useNavigate()
  const test = progress.mocks.find((m) => m.id === id)
  const questions = useMemo(() => (test ? testQuestions(bank, test) : []), [bank, test])
  const { left, now } = useTestClock(test)
  const [confirm, setConfirm] = useState(false)
  const [palette, setPalette] = useState(false)

  // time on each question: the clock for the question on screen is added when you leave it
  const visit = useRef<{ qid: string; at: number } | null>(null)
  const flushTime = useCallback(() => {
    const v = visit.current
    if (!v) return
    visit.current = null
    // a single visit longer than 20 minutes is the tab left open, not time on the question
    const ms = Math.min(Date.now() - v.at, 20 * 60_000)
    if (ms < 500) return
    actions.updateMock(id, (m) => ({ ...m, timeOn: { ...(m.timeOn ?? {}), [v.qid]: (m.timeOn?.[v.qid] ?? 0) + ms } }))
  }, [id])

  const submit = useCallback(() => {
    flushTime()
    actions.submitMock(id, questions, now())
    navigate(`/tests/${id}/result`, { replace: true })
  }, [id, questions, navigate, flushTime, now])

  const live = !!test && !test.submittedAt
  useEffect(() => {
    if (live && left <= 0) submit()
  }, [live, left, submit])

  const cursor = test ? Math.min(test.cursor, questions.length - 1) : 0
  const q = questions[cursor]

  // the clock is not read out as it ticks; a screen reader hears it at 10, 5 and 1 minutes to go
  const minutesLeft = left <= 60_000 ? 1 : left <= 5 * 60_000 ? 5 : left <= 10 * 60_000 ? 10 : 0
  const warned = useRef(minutesLeft)
  useEffect(() => {
    if (live && minutesLeft && minutesLeft !== warned.current) announce(minutesLeft === 1 ? '1 minute left' : `${minutesLeft} minutes left`)
    warned.current = minutesLeft
  }, [live, minutesLeft])

  // the list of all questions closed without choosing one: its button gets focus back (Modal does that).
  // After choosing one, focus belongs on the new question's heading.
  const picked = useRef(false)
  const paletteOpen = useRef(false)
  paletteOpen.current = palette
  useEffect(() => {
    if (!palette && picked.current) focusOn(QUESTION_HEADING_SELECTOR)
    picked.current = false
  }, [palette])

  useEffect(() => {
    if (!q || !live) return
    const start = () => void (visit.current = { qid: q.id, at: Date.now() })
    start()
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushTime()
      else if (!visit.current) start()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      flushTime()
    }
  }, [q?.id, live, flushTime])

  const goto = useCallback(
    (i: number) => {
      if (i < 0 || i >= questions.length) return
      actions.updateMock(id, (m) => ({ ...m, cursor: i }))
      picked.current = paletteOpen.current
      setPalette(false)
      window.scrollTo(0, 0)
    },
    [id, questions.length],
  )

  // Only "Clear answer" leaves the question blank. Choosing the chosen option again changes nothing: a
  // double-click, or a letter key held a moment too long, must not take the answer away.
  const choose = useCallback(
    (c: Choice | null) => {
      if (!q) return
      actions.updateMock(id, (m) => {
        const answers = { ...m.answers }
        const confidence = { ...m.confidence }
        if (c === null) {
          delete answers[q.id]
          delete confidence[q.id]
        } else answers[q.id] = c
        return { ...m, answers, confidence }
      })
    },
    [id, q],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (confirm || palette || shortcutBlocked(e)) return
      const k = e.key.toLowerCase()
      if ('abcd'.includes(k) && k.length === 1) choose(k as Choice)
      else if (k === 'arrowright' || k === 'enter') goto(cursor + 1)
      else if (k === 'arrowleft') goto(cursor - 1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirm, palette, choose, goto, cursor])

  if (test?.submittedAt) return <Navigate to={`/tests/${id}/result`} replace />
  if (!test || !q) return <Navigate to="/tests" replace />

  const answered = Object.keys(test.answers).length
  const marked = Object.values(test.review).filter(Boolean).length
  const chosen = test.answers[q.id] ?? null
  const qMarks = test.marks?.[q.id] ?? {}
  const optionsLeft = q.statements ? possibleOptions(q.statements, qMarks) : CHOICES
  const forReview = !!test.review[q.id]

  const setConfidence = (c: Confidence) =>
    actions.updateMock(id, (m) => {
      const confidence = { ...m.confidence }
      if (confidence[q.id] === c) delete confidence[q.id]
      else confidence[q.id] = c
      return { ...m, confidence }
    })
  const toggleReview = () => {
    announce(`Question ${cursor + 1} ${forReview ? 'is no longer' : 'is'} marked for review`)
    actions.updateMock(id, (m) => ({ ...m, review: { ...m.review, [q.id]: !m.review[q.id] } }))
  }

  // every state is in the button's name, not only in its colour: "Question 4, answered, marked for review"
  const paletteGrid = (
    <div className="palette-grid">
      {questions.map((x, i) => (
        <button
          key={x.id}
          className={'pal' + (i === cursor ? ' is-current' : '') + (test.answers[x.id] ? ' is-answered' : '') + (test.review[x.id] ? ' is-marked' : '')}
          onClick={() => goto(i)}
          aria-label={`Question ${i + 1}, ${test.answers[x.id] ? 'answered' : 'not answered'}${test.review[x.id] ? ', marked for review' : ''}`}
          aria-current={i === cursor ? 'true' : undefined}
        >
          {i + 1}
        </button>
      ))}
    </div>
  )

  return (
    <div className="page mock-run">
      <header className="session-bar mock-bar">
        <div className="session-title">
          <h1 className="truncate">{testTitle(test)}</h1>
          <span className="muted">
            {answered} / {questions.length} answered
          </span>
        </div>
        <div className={'timer' + (left < 5 * 60_000 ? ' is-low' : '')} role="timer" aria-live="off">
          {clock(left)}
        </div>
        {/* quiet on purpose: the control that ends the test should not be the loudest on screen */}
        <button className="btn btn-quiet btn-small" onClick={() => setConfirm(true)}>
          Submit
        </button>
      </header>

      <div className="mock-layout">
        <div>
          <article className="card q-card">
            <div className="q-meta">
              <h2 className="q-meta-strong" tabIndex={-1} {...QUESTION_HEADING}>
                Question {cursor + 1}
                <span className="sr-only"> of {questions.length}</span>
                <span className="muted"> · {q.kind === 'upsc' ? sourceLabel(q) : 'New question, not from UPSC'}</span>
              </h2>
              {forReview && <span className="tag tag-warn">Marked for review</span>}
            </div>
            <QuestionBody
              q={q}
              selected={chosen}
              onSelect={choose}
              heading={null}
              ruledOut={new Set(CHOICES.filter((c) => !optionsLeft.includes(c)))}
              between={
                q.statements && (
                  <StatementJudge
                    q={q}
                    marks={qMarks}
                    left={optionsLeft}
                    revealed={false}
                    onMark={(label, mark) =>
                      actions.updateMock(id, (m) => {
                        const one = { ...(m.marks?.[q.id] ?? {}) }
                        if (mark) one[label] = mark
                        else delete one[label]
                        return { ...m, marks: { ...(m.marks ?? {}), [q.id]: one } }
                      })
                    }
                  />
                )
              }
            />

            <div className="mock-controls">
              <div className="row gap wrap">
                <button className={'btn btn-quiet btn-small' + (forReview ? ' is-warn' : '')} onClick={toggleReview}>
                  {forReview ? 'Unmark review' : 'Mark for review'}
                </button>
                <button className="btn btn-quiet btn-small" disabled={!chosen} onClick={() => choose(null)}>
                  Clear answer
                </button>
              </div>
              {chosen && (
                <div className="row gap wrap conf-inline">
                  <span className="muted small">How sure? (optional)</span>
                  {LEVELS.map((l) => (
                    <button
                      key={l}
                      className={'chip' + (test.confidence[q.id] === l ? ' is-on' : '')}
                      aria-pressed={test.confidence[q.id] === l}
                      // (the second click of a double-click does not take the mark off again)
                      onClick={(e) => e.detail < 2 && setConfidence(l)}
                    >
                      {CONFIDENCE_LABEL[l]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </article>

          <footer className="pager">
            <button className="btn btn-quiet pager-prev" disabled={cursor === 0} onClick={() => goto(cursor - 1)}>
              ← <span className="pager-word">Previous</span>
            </button>
            <button className="btn btn-quiet palette-toggle" onClick={() => setPalette(true)}>
              All questions
            </button>
            {cursor === questions.length - 1 ? (
              <button className="btn" onClick={() => setConfirm(true)}>
                Submit test
              </button>
            ) : (
              <button className="btn" onClick={() => goto(cursor + 1)}>
                Next →
              </button>
            )}
          </footer>
        </div>

        <aside className="palette card" aria-label="All questions of the test">
          <div className="palette-legend">
            <span>
              <i className="pal is-answered" /> Answered
            </span>
            <span>
              <i className="pal is-marked" /> Review
            </span>
            <span>
              <i className="pal" /> Blank
            </span>
          </div>
          {paletteGrid}
        </aside>
      </div>

      {palette && (
        <Modal label="All questions" onClose={() => setPalette(false)}>
          <div className="modal">
            <header className="modal-head">
              <span>
                {answered} answered · {marked} marked · {questions.length - answered} blank
              </span>
              <button className="btn btn-quiet" onClick={() => setPalette(false)}>
                Close
              </button>
            </header>
            <div className="modal-scroll pad">{paletteGrid}</div>
          </div>
        </Modal>
      )}

      {confirm && (
        <Modal label="Submit the test" onClose={() => setConfirm(false)}>
          <div className="modal modal-small">
            <div className="pad">
              <h2>Submit this test?</h2>
              <p>
                {answered} answered, {questions.length - answered} blank{marked ? `, ${marked} marked for review` : ''}. {clock(left)} left. You cannot
                change answers after submitting.
              </p>
              <div className="row gap wrap">
                <button className="btn" onClick={submit}>
                  Submit and see score
                </button>
                <button className="btn btn-quiet" onClick={() => setConfirm(false)}>
                  Keep going
                </button>
              </div>
              <p className="small muted">
                <Link
                  className="abandon-link"
                  to="/tests"
                  onClick={(e) => {
                    const once = test.paperKey.startsWith('unseen-') ? ' You have seen its questions now: started again, it is no longer an unseen paper.' : ''
                    if (window.confirm('Abandon this test? Its answers will be deleted and nothing is scored.' + once)) actions.deleteMock(id)
                    else e.preventDefault()
                  }}
                >
                  Abandon without scoring
                </Link>
              </p>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
