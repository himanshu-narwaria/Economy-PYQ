import { useEffect } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Stat } from '../components/Bars'
import { Confetti, Ring } from '../components/Visuals'
import { useBank } from '../lib/bank'
import { CUTOFF_AVERAGE, CUTOFF_YEARS, GS_CUTOFF } from '../lib/cutoffs'
import { testInsight } from '../lib/insights'
import { dayText } from '../lib/plan'
import { fmtMarks, isScorable, judge, MARK, scoreMock } from '../lib/scoring'
import { okToReplace, startSession, type Session } from '../lib/session'
import { dayNumber } from '../lib/srs'
import { CONFIDENCE_LABEL, pct } from '../lib/stats'
import { actions, useProgress } from '../lib/store'
import {
  canJudge,
  cutoffYear,
  guessAdvice,
  markResultSeen,
  MIN_TO_JUDGE,
  seenBefore,
  testMark,
  testQuestions,
  testTitle,
  tooShort as isTooShort,
} from '../lib/tests'
import { usePractice } from '../lib/usePractice'
import type { MockSession, Question } from '../types'

const spell = (sec: number) => (sec >= 60 ? `${Math.floor(sec / 60)} min${sec % 60 ? ` ${sec % 60} s` : ''}` : `${sec} s`)
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
/** as a share of the test's marks */
const WELL_ABOVE = 0.15

/** Pace and question types: what to do differently in the next test. */
function WhatItSays({ questions, test }: { questions: Question[]; test: MockSession }) {
  const bank = useBank()
  const a = testInsight(questions, test)
  // a type with nothing answered is a row of zeros: leave it out and say how many were left out
  const formats = a.byFormat.filter((r) => r.correct + r.wrong > 0)
  const unanswered = a.byFormat.length - formats.length

  const slowMissed = a.timing?.slow.filter((x) => x.result !== 'right').length ?? 0
  return (
    <section className="card section">
      <h2>What this test says</h2>
      {a.timing && a.timing.answeredAvgSec > 0 && (
        <p>
          <strong>Pace: {spell(a.timing.answeredAvgSec)} per answered question</strong>, against {spell(a.timing.targetSec)} to finish in time.
          {a.timing.slow.length > 0 &&
            ` ${plural(a.timing.slow.length, 'question')} took over three minutes, ${slowMissed} of them not right: in the exam, mark such a question and come back to it.`}
        </p>
      )}
      {a.timing && a.timing.slow.length > 0 && (
        <details className="sources">
          <summary>Slowest questions</summary>
          <ul className="plain-list">
            {a.timing.slow.map((x) => (
              <li key={x.q.id}>
                <span>
                  Question {x.n} · {spell(x.sec)} · <span className={'res-' + x.result}>{x.result}</span>
                </span>
                <Link className="small" to={`/chapter/${x.q.topic}`}>
                  {bank.topicName(x.q.subject, x.q.topic)}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
      <h3 className="h3-gap">By question type</h3>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Type</th>
              <th>Correct</th>
              <th>Wrong</th>
              <th className="narrow-hide">Blank</th>
              <th>Net marks</th>
            </tr>
          </thead>
          <tbody>
            {formats.map((r) => (
              <tr key={r.format}>
                <th scope="row">{bank.formatById.get(r.format)?.short ?? r.format}</th>
                <td>{r.correct}</td>
                <td>{r.wrong}</td>
                <td className="narrow-hide">{r.blank}</td>
                <td className={'num-strong' + (r.net < 0 ? ' neg' : '')}>{fmtMarks(r.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {unanswered > 0 && <p className="muted small">{plural(unanswered, 'type')} with no answers not shown.</p>}
    </section>
  )
}

export default function TestResult() {
  const { id = '' } = useParams()
  const bank = useBank()
  const progress = useProgress()
  const navigate = useNavigate()
  const practise = usePractice()
  const test = progress.mocks.find((m) => m.id === id)
  // opening a result puts away the "ran out of time" notice on Today and Tests
  const submitted = !!test?.submittedAt
  useEffect(() => {
    if (submitted) markResultSeen(id)
  }, [id, submitted])
  if (!test) return <Navigate to="/tests" replace />
  if (!test.submittedAt) return <Navigate to={'/tests/' + id} replace />

  const here = `/tests/${id}/result`
  const name = testTitle(test)
  const questions = testQuestions(bank, test)
  const s = scoreMock(questions, test.answers, test.confidence)
  const answered = s.correct + s.wrong
  // under a fifth answered, a score and a verdict would mislead: say so and offer to throw the test away
  const tooShort = isTooShort(s)
  // on a handful of questions the score is shown, but not held against a cut-off
  const judged = canJudge(s)
  const year = cutoffYear(test)
  const mark = testMark(s.max, year)
  const cleared = judged && s.score >= mark
  // the cut-off is the rate of the whole paper, and polity is one of its easier parts: only well above it is a feast
  const wellAbove = cleared && s.score >= mark + WELL_ABOVE * s.max
  const unseen = test.paperKey.startsWith('unseen-')
  const lost = (s.wrong * MARK) / 3
  const seen = seenBefore(questions, progress, test.startedAt).size
  const wrong = questions.filter((q) => judge(q, test.answers[q.id]) === false)
  const blank = questions.filter((q) => !test.answers[q.id] && isScorable(q))
  // blanks that were on screen come back tomorrow; those never reached stay untried (see fileMock in lib/store.ts)
  const readBlank = progress.attempts.filter((a) => a.mockId === test.id && a.blank).length
  const notReached = blank.length - readBlank
  // the questions to work on straight away: wrong ones, and right ones that were only guesses
  const toFix = questions.filter((q) => {
    const r = judge(q, test.answers[q.id])
    return r === false || (r === true && test.confidence[q.id] === 'guess')
  })
  const units = bank.subjects.filter((x) => s.bySubject[x.id])
  const levels = (['sure', 'fair', 'guess', 'unmarked'] as const).filter((l) => s.byConfidence[l].counted > 0)
  const advice = guessAdvice(s.byConfidence)
  const provisional = questions.filter((q) => q.answerStatus === 'provisional').length
  const at = (v: number) => Math.max(0, Math.min(100, (v / Math.max(s.max, 1)) * 100))

  const review = (list: Question[], title: string) => {
    if (!list.length || !okToReplace()) return
    const given: Session['answered'] = {}
    for (const q of list) {
      const marks = test.marks?.[q.id]
      // statements judged in the test show in review even when the question was left blank
      if (test.answers[q.id] || marks)
        given[q.id] = { choice: test.answers[q.id] ?? null, confidence: test.confidence[q.id] ?? null, ...(marks ? { marks } : {}) }
    }
    startSession({ kind: 'review', title, ids: list.map((q) => q.id), answered: given, back: here })
    navigate('/practice')
  }
  const discard = () => {
    const once = unseen ? ' You have seen its questions now: taken again, it is no longer an unseen paper.' : ''
    if (!window.confirm('Discard this test? Its answers will be deleted and it will not count anywhere.' + once)) return
    actions.deleteMock(id)
    navigate('/tests')
  }

  return (
    <div className="page">
      <p className="eyebrow">
        <Link to="/tests">Tests</Link> · {name} ·{' '}
        {dayText(dayNumber(test.submittedAt), { day: 'numeric', month: 'long', year: 'numeric' })}
      </p>
      {tooShort ? (
        <section className="card result-hero is-short">
          <Ring value={answered / Math.max(s.counted, 1)} size={148} stroke={13} label="Questions answered">
            <strong className="hero-number">{answered}</strong>
            <small>of {s.counted} answered</small>
          </Ring>
          <div className="result-hero-main">
            <h1>Too short to measure</h1>
            <p>
              You answered {answered} of the {s.counted} questions. A score on so little of the test says nothing about the exam, so there is no
              verdict.
            </p>
            <p className="muted small">
              Keep it, and wrong answers and guesses still come back in revision. Discard it, and it is as if you never took it.
            </p>
            <div className="row gap wrap">
              <button className="btn btn-quiet" onClick={discard}>
                Discard this test
              </button>
              <Link className="btn" to="/tests">
                Back to Tests
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <section className={'card result-hero' + (cleared ? ' is-cleared' : '')}>
          {wellAbove && <Confetti />}
          <Ring value={Math.max(0, s.score) / s.max} size={148} stroke={13} label={`Score out of ${s.max}`} className={cleared ? 'is-done' : ''}>
            <strong className="hero-number">{fmtMarks(s.score)}</strong>
            <small>of {fmtMarks(s.max)}</small>
          </Ring>
          <div className="result-hero-main">
            {judged ? (
              <>
                <h1>{wellAbove ? 'Well above the cut-off rate' : cleared ? 'At the cut-off rate' : 'Below the cut-off rate this time'}</h1>
                <p>
                  {year
                    ? `The General cut-off of ${year} was ${fmtMarks(GS_CUTOFF[year])} of 200`
                    : `GS cut-offs from ${CUTOFF_YEARS} averaged ${fmtMarks(CUTOFF_AVERAGE)} of 200`}
                  ; here that is {fmtMarks(mark)} of {fmtMarks(s.max)}. You are{' '}
                  <strong>
                    {fmtMarks(Math.abs(s.score - mark))} {cleared ? 'above' : 'below'}
                  </strong>{' '}
                  it.
                  {cleared && !wellAbove && ' This is the rate for the whole paper. Polity is where marks are easier to win, so aim higher here.'}
                </p>
                <div className="cut-bar" role="img" aria-label={`Your score ${fmtMarks(s.score)} against the mark of ${fmtMarks(mark)}, out of ${fmtMarks(s.max)}`}>
                  <i style={{ width: `${at(s.score)}%` }} />
                  <b style={{ left: `${at(mark)}%` }}>
                    <span>{fmtMarks(mark)}</span>
                  </b>
                  {/* your score, drawn even when it is at or below zero and the fill has no width */}
                  <em className="cut-you" style={{ left: `${at(s.score)}%` }}>
                    <span className={at(s.score) < 12 ? 'at-start' : at(s.score) > 88 ? 'at-end' : undefined}>You {fmtMarks(s.score)}</span>
                  </em>
                </div>
              </>
            ) : (
              <>
                <h1>
                  {s.correct} of {s.counted} right
                </h1>
                <p>
                  With fewer than {MIN_TO_JUDGE} questions one lucky answer moves the score across the cut-off, so there is no verdict here.
                </p>
              </>
            )}
            {seen > 0 && (
              <div className={'fresh-note' + (seen / questions.length >= 0.2 ? ' is-warn' : '')}>
                <strong>
                  You had already seen the answer to {seen} of these {questions.length} questions
                </strong>
                {test.paperKey.startsWith('year-') ? '. The score may flatter you.' : ', because too few untried ones were left. The score may flatter you.'}
              </div>
            )}
            {judged && !cleared && s.wrong > 0 && (
              <p className="muted small">
                Wrong answers cost you {fmtMarks(lost)} marks. Without them your score would be {fmtMarks(s.score + lost)}.
              </p>
            )}
          </div>
        </section>
      )}

      <div className="stats">
        <Stat label="Correct" value={s.correct} sub={`+${fmtMarks(s.correct * MARK)} marks`} />
        <Stat label="Wrong" value={s.wrong} sub={s.wrong ? `−${fmtMarks(lost)} marks` : 'No marks lost'} />
        <Stat
          label="Left blank"
          value={s.blank}
          sub={readBlank ? `${readBlank} you read: back tomorrow` : notReached ? 'Not reached: still untried' : 'No marks, no penalty'}
        />
        <Stat
          label="Time used"
          value={`${Math.round((test.submittedAt - test.startedAt) / 60_000)} min`}
          sub={`of ${Math.round(test.durationMs / 60_000)} min`}
        />
      </div>

      {provisional > 0 && (
        <p className="muted small">
          {provisional === 1 ? '1 question is' : `${provisional} questions are`} scored against UPSC's provisional key, which the final key may change.
        </p>
      )}

      {toFix.length > 0 && (
        <section className="card section fix-set">
          <div>
            <h2>Fix set</h2>
            <p className="muted small">
              The {toFix.length === 1 ? 'question' : `${toFix.length} questions`} you got wrong or only guessed right, to answer again now with the
              explanation after each. They come back in revision as well, from tomorrow.
            </p>
          </div>
          <button className="btn btn-big" onClick={() => practise(toFix, `${name} · fix set`, { kind: 'revision', back: here })}>
            Start the fix set
          </button>
        </section>
      )}

      <div className="row gap wrap section">
        <button className="btn btn-quiet" disabled={!wrong.length} onClick={() => review(wrong, `${name} · wrong answers`)}>
          Review {wrong.length} wrong
        </button>
        <button className="btn btn-quiet" disabled={!blank.length} onClick={() => review(blank, `${name} · left blank`)}>
          Review {blank.length} blank
        </button>
        <button className="btn btn-quiet" onClick={() => review(questions, `${name} · all questions`)}>
          Review the whole test
        </button>
      </div>

      {answered > 0 && (
        <section className="card section">
          <h2>By how sure you were</h2>
          {advice && <p className="guess-advice">{advice}</p>}
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Confidence</th>
                  <th>Correct</th>
                  <th>Wrong</th>
                  <th className="narrow-hide">Accuracy</th>
                  <th>Net marks</th>
                </tr>
              </thead>
              <tbody>
                {levels.map((l) => {
                  const b = s.byConfidence[l]
                  return (
                    <tr key={l}>
                      <th scope="row">{l === 'unmarked' ? 'Not marked' : CONFIDENCE_LABEL[l]}</th>
                      <td>{b.correct}</td>
                      <td>{b.wrong}</td>
                      <td className="narrow-hide">{pct(b.correct / (b.correct + b.wrong))}</td>
                      <td className={'num-strong' + (b.score < 0 ? ' neg' : '')}>{fmtMarks(b.score)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!tooShort && <WhatItSays questions={questions} test={test} />}

      {!tooShort && units.length > 1 && (
        <section className="card section">
          <h2>By unit</h2>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Unit</th>
                  <th>Correct</th>
                  <th>Wrong</th>
                  <th className="narrow-hide">Blank</th>
                  <th>Marks</th>
                </tr>
              </thead>
              <tbody>
                {units.map((p) => {
                  const b = s.bySubject[p.id]
                  return (
                    <tr key={p.id}>
                      <th scope="row">{p.short}</th>
                      <td>{b.correct}</td>
                      <td>{b.wrong}</td>
                      <td className="narrow-hide">{b.blank}</td>
                      <td className="num-strong">
                        {fmtMarks(b.score)} <span className="muted">/ {fmtMarks(b.max)}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}


    </div>
  )
}
