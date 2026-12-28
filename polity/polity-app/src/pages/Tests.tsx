import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Modal } from '../components/Modal'
import { TimedOutNote } from '../components/TestNotes'
import { isExtra, useBank } from '../lib/bank'
import { CUTOFF_AVERAGE, CUTOFF_YEARS, GS_CUTOFF } from '../lib/cutoffs'
import { dayText, planOf } from '../lib/plan'
import { fmtMarks, MARK } from '../lib/scoring'
import { dayNumber } from '../lib/srs'
import { actions, papersTaken, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import {
  buildTest,
  canJudge,
  cutoffYear,
  scoreOf,
  SECONDS_PER_QUESTION,
  TEST_SIZE,
  testDurationMs,
  testMark,
  testOffer,
  testPlans,
  testTitle,
  tooShort,
  type TestPlan,
} from '../lib/tests'
import { useToday } from '../lib/useToday'

const day = (t: number) => dayText(dayNumber(t), { day: 'numeric', month: 'short' })
/** The month in which an unseen paper is best taken: the first about six weeks before the exam, the second about two. */
const bestMonth = (p: TestPlan, exam: number) => dayText(exam - (p.paper === 1 ? 43 : 14), { month: 'long' })
/** Well before that day it is too early for it. */
const isEarly = (p: TestPlan, daysLeft: number) => p.kind === 'unseen' && daysLeft > (p.paper === 1 ? 53 : 22)

export default function Tests() {
  const bank = useBank()
  const progress = useProgress()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const plans = useMemo(() => testPlans(bank), [bank])
  // a link from a unit page opens the start box of that unit's test
  const [starting, setStarting] = useState<TestPlan | null>(() => plans.find((p) => p.key === params.get('start')) ?? null)
  const today = useToday()
  const running = progress.mocks.filter((m) => !m.submittedAt)
  const done = progress.mocks.filter((m) => m.submittedAt).sort((a, b) => a.submittedAt! - b.submittedAt!)
  const taken = papersTaken(progress)
  const { daysLeft, exam } = planOf(bank, progress, today)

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

  /** the last time this test was taken */
  const lastOf = (p: TestPlan) => done.filter((m) => m.paperKey === p.key).at(-1)
  const lastScore = (p: TestPlan) => {
    const last = lastOf(p)
    if (!last) return null
    const s = scoreOf(bank, last)
    return tooShort(s) ? 'left early last time' : `last score ${fmtMarks(s.score)} of ${fmtMarks(s.max)}`
  }
  const start = (p: TestPlan, quiet: boolean, label = 'Start') => (
    <button className={'btn btn-small' + (quiet ? ' btn-quiet' : '')} disabled={running.length > 0} onClick={() => setStarting(p)} aria-label={`${label}: ${p.title}`}>
      {label}
    </button>
  )
  const unseen = plans.filter((p) => p.kind === 'unseen')
  const years = plans.filter((p) => p.kind === 'year')
  const offer = starting && testOffer(bank, progress, starting)

  return (
    <div className="page">
      <h1>Timed tests</h1>
      <p className="lede muted">
        UPSC's pace, {SECONDS_PER_QUESTION} seconds a question, and UPSC's marking. {TEST_SIZE} questions take {testDurationMs(TEST_SIZE) / 60_000} minutes.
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
            : `Each test takes questions you have not tried yet; when they run out, the ones you tried longest ago come back.${bank.questions.some(isExtra) ? ' The mixed test and those on a unit take extra questions first, so your first round stays whole.' : ''}`}
        </p>
        <div className="test-grid">
          {plans
            .filter((p) => p.kind === 'mixed' || p.kind === 'upsc' || p.kind === 'unit')
            .map((p) => {
              const { size, minutes, untried, total } = testOffer(bank, progress, p)
              if (!total) return null
              const last = lastScore(p)
              return (
                <div key={p.key} className={'test-card' + (p.unit ? ' is-unit' : p.kind === 'mixed' ? ' is-mixed' : '')} style={p.unit ? subjectStyle(p.unit) : undefined}>
                  <strong>{p.title}</strong>
                  <span className="muted small">{p.blurb}</span>
                  <span className="muted small">
                    {size} question{size === 1 ? '' : 's'}, {minutes} min
                    {untried < size && (untried ? ` · ${untried} of them not tried yet` : ' · all met before')}
                    {last && ` · ${last}`}
                  </span>
                  {start(p, p.kind !== 'mixed')}
                </div>
              )
            })}
        </div>
      </section>

      {unseen.length > 0 && (
        <section className="card section" aria-label="Unseen papers">
          <h2>Two papers you have not seen</h2>
          <p className="muted small">
            Their questions are shown nowhere else in the app until you take them, so the score is the most honest one you can get here. Take the first about
            six weeks before the exam and the second about two weeks before it.
          </p>
          <div className="test-grid is-wide">
            {unseen.map((p) => {
              const { size, minutes } = testOffer(bank, progress, p)
              const last = lastOf(p)
              const early = isEarly(p, daysLeft)
              return (
                <div key={p.key} className="test-card">
                  <strong>
                    {p.title} <span className="muted">(best kept for {bestMonth(p, exam)})</span>
                  </strong>
                  <span className="muted small">
                    {size} questions, {minutes} min
                    {last ? ` · ${lastScore(p)}` : early && daysLeft > 0 ? ' · better later: an unseen paper works only once' : ''}
                  </span>
                  {last && taken.includes(String(p.paper)) ? (
                    <Link className="btn btn-small btn-quiet" to={`/tests/${last.id}/result`} aria-label={`See the result: ${p.title}`}>
                      See the result
                    </Link>
                  ) : (
                    start(p, early)
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      <section className="card section" aria-label="UPSC’s own polity, year by year">
        <h2>UPSC's own polity, year by year</h2>
        <p className="muted small">Every polity question of one paper, in the order it was printed, and that year's cut-off beside your score.</p>
        <ul className="year-tests">
          {years.map((p) => {
            const { size, minutes, untried } = testOffer(bank, progress, p)
            const last = lastScore(p)
            return (
              <li key={p.key}>
                <span className="year-tests-main">
                  <strong>{p.year}</strong>
                  <span className="muted small">
                    {size} questions, {minutes} min · {untried === size ? 'none tried yet' : untried ? `${untried} not tried yet` : 'all met before'}
                    {last && ` · ${last}`}
                  </span>
                </span>
                {start(p, true)}
              </li>
            )
          })}
        </ul>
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
                  const gap = s.score - testMark(s.max, cutoffYear(m))
                  return (
                    <tr key={m.id}>
                      <th scope="row">{day(m.submittedAt!)}</th>
                      <td>
                        <Link to={`/tests/${m.id}/result`}>{testTitle(m)}</Link>
                      </td>
                      <td className="num-strong">
                        {fmtMarks(s.score)} <span className="muted narrow-hide">/ {fmtMarks(s.max)}</span>
                      </td>
                      {canJudge(s) ? (
                        <td className={gap < 0 ? 'neg' : 'pos'}>
                          {gap < 0 ? '−' : '+'}
                          {fmtMarks(Math.abs(gap))}
                        </td>
                      ) : (
                        <td className="muted">too short</td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="muted small">
            “vs cut-off” is against the General cut-off of GS Paper 1, taken as the same share of the test's marks: the average of {CUTOFF_YEARS},{' '}
            {fmtMarks(CUTOFF_AVERAGE)} of 200, or for the paper of one year that year's own. A test with very few questions or answers gets no verdict.
          </p>
        </section>
      )}

      {starting && offer && running.length === 0 && (
        <Modal label="Before you start" onClose={close}>
          <div className="modal modal-small">
            <div className="pad">
              <p className="eyebrow">Timed test</p>
              <h2>{starting.title}</h2>
              <ul className="rules">
                <li>
                  <strong>
                    {offer.size} question{offer.size === 1 ? '' : 's'}, {offer.minutes} minutes.
                  </strong>{' '}
                  The clock starts when you press the button and keeps running if you close the app.
                </li>
                <li>
                  <strong>+{MARK}</strong> for a right answer, <strong>−{fmtMarks(MARK / 3)}</strong> for a wrong one, nothing for a blank.
                </li>
                <li>Mark how sure you are of each answer: afterwards you see what guessing gained or cost you.</li>
                <li>No answers until you submit. Then a fix set takes you through what you missed.</li>
                <li>Wrong answers, guesses and questions you read but left blank come back in revision.</li>
                {starting.kind === 'unseen' && (
                  <li>
                    <strong>This paper is unseen only once.</strong> Take it on a day when you have the full {offer.minutes} minutes.
                    {isEarly(starting, daysLeft) &&
                      ` Best kept for ${bestMonth(starting, exam)}. Today is ${dayText(today)}.`}
                  </li>
                )}
                {starting.year && !GS_CUTOFF[starting.year] && <li>UPSC has not published the cut-off of {starting.year} yet, so the average of {CUTOFF_YEARS} is used.</li>}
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
