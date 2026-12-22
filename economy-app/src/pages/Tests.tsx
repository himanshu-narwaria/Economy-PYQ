import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Modal } from '../components/Modal'
import { useBank } from '../lib/bank'
import { CUTOFF_AVERAGE, CUTOFF_YEARS } from '../lib/cutoffs'
import { fmtMarks, isScorable, MARK } from '../lib/scoring'
import { actions, shownOnly, summarize, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import { buildTest, scoreOf, SECONDS_PER_QUESTION, TEST_SIZE, testDurationMs, testMark, testPlans, testTitle, type TestPlan } from '../lib/tests'
import { TimedOutNote } from '../components/TestNotes'

const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

export default function Tests() {
  const bank = useBank()
  const progress = useProgress()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const plans = useMemo(() => testPlans(bank), [bank])
  // a link from a pillar page opens the start box of that pillar's test
  const [starting, setStarting] = useState<TestPlan | null>(() => plans.find((p) => p.key === params.get('start')) ?? null)
  const summary = summarize(progress)
  const shown = shownOnly(progress)
  const running = progress.mocks.filter((m) => !m.submittedAt)
  const done = progress.mocks.filter((m) => m.submittedAt).sort((a, b) => a.submittedAt! - b.submittedAt!)
  const minutes = testDurationMs(TEST_SIZE) / 60_000

  const close = () => {
    setStarting(null)
    if (params.has('start')) setParams({}, { replace: true })
  }
  const begin = (plan: TestPlan) => {
    const questions = buildTest(bank, progress, plan)
    const test = actions.startMock(plan.key, {
      ids: questions.map((q) => q.id),
      title: plan.title,
      durationMs: testDurationMs(questions.length),
    })
    navigate(`/tests/${test.id}`)
  }
  const history = done
    .slice(-12)
    .reverse()
    .map((m) => ({ m, s: scoreOf(bank, m) }))

  return (
    <div className="page">
      <h1>Timed tests</h1>
      <p className="lede muted">
        {TEST_SIZE} questions in {minutes} minutes: UPSC's pace of {SECONDS_PER_QUESTION} seconds a question, and UPSC's marking.
      </p>

      <TimedOutNote />

      {running.map((m) => (
        <Link key={m.id} to={`/tests/${m.id}`} className="continue card">
          <span>
            <span className="eyebrow">Test in progress · the clock is running</span>
            <strong className="truncate">{testTitle(m)}</strong>
          </span>
          <span className="continue-count">
            {Object.keys(m.answers).length} / {m.ids?.length ?? 0} →
          </span>
        </Link>
      ))}

      <section className="card section timed-tests" aria-label="Start a test">
        <h2>Start a test</h2>
        <p className="muted small">
          {running.length > 0
            ? 'Finish the test in progress first. To drop it, open it and choose Submit, then “Abandon without scoring”.'
            : 'Each test takes questions you have not tried yet, UPSC and new ones together. When they run out, it brings back the ones you tried longest ago.'}
        </p>
        <div className="test-grid">
          {plans.map((p) => {
            const questions = bank.questions.filter((q) => isScorable(q) && (p.pillar === null || q.subject === p.pillar))
            const untried = questions.filter((q) => !summary.has(q.id) && !shown.has(q.id)).length
            const last = done.filter((m) => m.paperKey === p.key).at(-1)
            const s = last && scoreOf(bank, last)
            return (
              <div key={p.key} className={'test-card' + (p.pillar ? ' is-pillar' : ' is-mixed')} style={p.pillar ? subjectStyle(p.pillar) : undefined}>
                <strong>{p.title}</strong>
                <span className="muted small">{p.blurb}</span>
                <span className="muted small">
                  {untried} of {questions.length} untried
                  {last && s && ` · last score ${fmtMarks(s.score)} of ${fmtMarks(s.max)}`}
                </span>
                <button
                  className={'btn btn-small' + (p.pillar ? ' btn-quiet' : '')}
                  disabled={running.length > 0}
                  onClick={() => setStarting(p)}
                  aria-label={`Start: ${p.title}`}
                >
                  Start
                </button>
              </div>
            )
          })}
        </div>
      </section>

      {history.length > 0 && (
        <section className="card section">
          <h2>Your tests so far</h2>
          {done.length > history.length && (
            <p className="muted small">
              The latest {history.length} of {done.length}.
            </p>
          )}
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Test</th>
                  <th>Score</th>
                  <th>vs cut-off</th>
                </tr>
              </thead>
              <tbody>
                {history.map(({ m, s }) => {
                  const gap = s.score - testMark(s.max)
                  return (
                    <tr key={m.id}>
                      <th scope="row">{day(m.submittedAt!)}</th>
                      <td>
                        <Link to={`/tests/${m.id}/result`}>{testTitle(m)}</Link>
                      </td>
                      <td className="num-strong">
                        {fmtMarks(s.score)} <span className="muted narrow-hide">/ {fmtMarks(s.max)}</span>
                      </td>
                      <td className={gap < 0 ? 'neg' : 'pos'}>
                        {gap < 0 ? '−' : '+'}
                        {fmtMarks(Math.abs(gap))}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="muted small">
            “vs cut-off” is against the average General cut-off of GS Paper 1 from {CUTOFF_YEARS}: {fmtMarks(CUTOFF_AVERAGE)} of 200, taken as the
            same share of the test's marks.
          </p>
        </section>
      )}

      {starting && running.length === 0 && (
        <Modal label="Before you start" onClose={close}>
          <div className="modal modal-small">
            <div className="pad">
              <p className="eyebrow">Timed test</p>
              <h2>{starting.title}</h2>
              <ul className="rules">
                <li>
                  <strong>
                    {TEST_SIZE} questions, {minutes} minutes.
                  </strong>{' '}
                  The clock starts when you press the button and keeps running if you close the app.
                </li>
                <li>
                  <strong>+{MARK}</strong> for a right answer, <strong>−{fmtMarks(MARK / 3)}</strong> for a wrong one, nothing for a blank.
                </li>
                <li>No answers until you submit. Afterwards a fix set takes you through what you missed.</li>
                <li>Wrong answers and guesses come back in revision.</li>
              </ul>
              <div className="row gap wrap">
                <button className="btn btn-big" onClick={() => begin(starting)}>
                  Start the clock
                </button>
                <button className="btn btn-quiet" onClick={close}>
                  Not now
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
