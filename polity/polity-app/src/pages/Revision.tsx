import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Stat } from '../components/Bars'
import { newestFirst, useBank } from '../lib/bank'
import { bankLink, dueQuestions } from '../lib/filters'
import { dayText, dayTextFrom, planOf } from '../lib/plan'
import { okToReplace, startSession } from '../lib/session'
import { FAIR_ENTRY, GUESS_ENTRY, INTERVALS, SWEEP_DAYS } from '../lib/srs'
import { useProgress } from '../lib/store'
import { dayOf, MORE, sweepLeft } from '../lib/today'
import { useToday } from '../lib/useToday'
import type { Question } from '../types'

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']
/** "1 day", "a week", "6 weeks" */
const wait = (days: number) => (days === 7 ? 'a week' : days % 7 === 0 ? `${WORDS[days / 7] ?? days / 7} weeks` : days === 1 ? 'a day' : `${days} days`)

export default function Revision() {
  const bank = useBank()
  const progress = useProgress()
  const navigate = useNavigate()
  const today = useToday()
  const plan = planOf(bank, progress, today)
  const due = dueQuestions(bank.questions, progress, today)
  const { state, part } = dayOf(bank, progress, progress.settings?.dailyGoal, today)
  const states = Object.entries(progress.q).filter(([id]) => bank.byId.has(id))
  const queued = states.filter(([, s]) => s.srs)
  const mastered = states.filter(([, s]) => s.mastered).length
  const bookmarked = states.filter(([, s]) => s.bookmarked).length
  const noted = states.filter(([, s]) => s.note).length

  // how many fall due on each of the coming days
  const upcoming = new Map<number, number>()
  for (const [, s] of queued) {
    if (s.srs!.due > today) upcoming.set(s.srs!.due, (upcoming.get(s.srs!.due) ?? 0) + 1)
  }
  const days = [...upcoming.entries()].sort((a, b) => a[0] - b[0]).slice(0, 8)
  const perStep = INTERVALS.map((_, i) => queued.filter(([, s]) => s.srs!.box === i).length)

  const open = (list: Question[], title: string) => {
    if (!list.length || !okToReplace()) return
    startSession({ kind: 'revision', title, ids: list.map((q) => q.id), back: '/revision' })
    navigate('/practice')
  }
  const hot = part.filter((q) => progress.q[q.id]?.srs?.hot).length

  // every question ever answered wrong, whatever its state now: the pre-exam sweep
  const everWrong = new Set(progress.attempts.filter((a) => a.correct === false).map((a) => a.qid))
  // confident mistakes first, then the newest papers: if the sweep is not finished, what is left is
  // the older, less likely material
  const sureWrong = new Set(progress.attempts.filter((a) => a.correct === false && a.confidence === 'sure').map((a) => a.qid))
  const sweep = bank.questions
    .filter((q) => everWrong.has(q.id))
    .sort((a, b) => Number(sureWrong.has(b.id)) - Number(sureWrong.has(a.id)) || newestFirst(a, b))
  // in the last three weeks: those not met since they began. Going through them again starts with what is left
  const inSweep = plan.phase === 'sweep'
  // from then on the whole queue is no task any more, so its size and dates are not shown either
  const showQueue = plan.phase === 'first-pass' || plan.phase === 'revise'
  const left = inSweep ? sweepLeft(bank, progress, plan.exam) : []
  const startSweep = (list: Question[]) => open(list, 'Everything I ever got wrong')
  const sweepCard = sweep.length > 0 && (
    <section className="card section sweep">
      <h2>Everything I ever got wrong</h2>
      {inSweep ? (
        <>
          {/* no number of what is left: in these weeks only today's part counts */}
          <p>
            {left.length > 0
              ? 'Today’s set brings a share of them every day, those you were sure about first. Here you can do a few more.'
              : 'You have been through every question you ever missed. Nothing more is needed.'}
          </p>
          {left.length > 0 && (
            <button className="btn btn-quiet" onClick={() => startSweep(left.slice(0, MORE))}>
              {left.length > MORE ? `${MORE} more of them` : 'Go through the last ones'}
            </button>
          )}
        </>
      ) : (
        <>
          <p>
            Every question you have ever missed, also those that have left the queue.{' '}
            {plan.phase !== 'over' && `From ${dayTextFrom(today, plan.exam - SWEEP_DAYS)}, three weeks before the exam, today’s set brings them back.`}
          </p>
          <button className="btn btn-quiet" onClick={() => startSweep(sweep)}>
            Go through all {sweep.length}
          </button>
        </>
      )}
    </section>
  )
  // the schedule is explained open once; afterwards it waits behind its one line
  const [firstVisit] = useState(() => {
    try {
      const seen = localStorage.getItem('polity-revise-intro') === 'seen'
      if (!seen) localStorage.setItem('polity-revise-intro', 'seen')
      return !seen
    } catch {
      return true
    }
  })

  return (
    <div className="page">
      <h1>Revision</h1>
      {/* how the schedule works: open on the first visit, a one-line disclosure after that */}
      <details className="plan-more how-revision" open={firstVisit}>
        <summary>How revision works</summary>
        <ul className="lede">
          <li>
            <strong>Wrong:</strong> it comes back the next day. Right then, and it comes again after {INTERVALS.slice(1).map(wait).join(', then after ')}.
          </li>
          <li>
            <strong>Guessed right:</strong> it comes back after {wait(INTERVALS[GUESS_ENTRY])}, then after {INTERVALS.slice(GUESS_ENTRY + 1).map(wait).join(', then after ')}.
          </li>
          <li>
            <strong>Right, but only fairly sure:</strong> it comes back once, after {wait(INTERVALS[FAIR_ENTRY])}.
          </li>
          <li>
            <strong>Left blank in a test, or answer only looked at:</strong> it comes back the next day. It does not count as wrong.
          </li>
          <li>
            Right at the last step, and it leaves the queue; a guess does not count there. Wrong at any step, and it starts again.
          </li>
          {plan.phase !== 'over' && <li>Nothing is planned for after your exam on {dayText(plan.exam, { day: 'numeric', month: 'long', year: 'numeric' })}.</li>}
        </ul>
      </details>

      {inSweep && sweepCard}

      <div className="card due-card">
        {part.length > 0 && (
          <div>
            <span className="hero-number">{part.length}</span>
            <span className="hero-of">for today</span>
          </div>
        )}
        {hot > 0 && (
          <p className="small hot-line">
            {hot} of them you got wrong while marking yourself <strong>Sure</strong>. {hot === 1 ? 'It comes' : 'They come'} first: a confident mistake is the
            costliest kind under negative marking.
          </p>
        )}
        {part.length > 0 ? (
          <>
            {due.length > part.length && <p className="muted">These matter most today. The others wait their turn.</p>}
            <div className="row gap wrap">
              <button className="btn" onClick={() => open(part, "Today's revision")}>
                Start revision
              </button>
            </div>
          </>
        ) : due.length > 0 ? (
          <>
            <p>{state === 'done' ? 'Today’s questions are done. What else is due waits its turn.' : 'Nothing you must do today.'}</p>
            <div className="row gap wrap">
              <button className="btn btn-quiet" onClick={() => open(due.slice(0, MORE), 'More revision')}>
                {due.length > MORE ? `Revise ${MORE} more` : 'Revise what is due'}
              </button>
            </div>
          </>
        ) : (
          <p className="muted">
            {queued.length ? 'Nothing due today. Come back tomorrow, or practise something new.' : 'Your queue is empty. It fills up as you practise.'}{' '}
            <Link to="/">Go to Today</Link>
          </p>
        )}
      </div>

      {!inSweep && sweepCard}

      <div className="stats">
        {showQueue && <Stat label="In the queue" value={queued.length} sub="Still being revised" to={bankLink({ status: 'revision' })} />}
        <Stat label="Retired" value={mastered} sub="Answered right at every step" />
        <Stat label="Bookmarked" value={bookmarked} sub="Open in Questions" to={bankLink({ status: 'bookmarked' })} />
        <Stat label="With notes" value={noted} sub="Open in Questions" to={bankLink({ status: 'noted' })} />
      </div>

      {showQueue && queued.length > 0 && (
        <section className="card section">
          <h2>The ladder</h2>
          <p className="muted small">
            Each right answer on its due day moves a question one step up. A wrong answer sends it back to the start.
          </p>
          <ol className="ladder">
            {INTERVALS.map((d, i) => (
              <li key={d} className={perStep[i] ? 'has' : ''}>
                <strong>{perStep[i]}</strong>
                <span>waiting {d} day{d > 1 ? 's' : ''}</span>
              </li>
            ))}
            <li className={'ladder-done' + (mastered ? ' has' : '')}>
              <strong>{mastered}</strong>
              <span>retired</span>
            </li>
          </ol>
        </section>
      )}

      {showQueue && queued.length > 0 && (
        <section className="card section">
          <h2>What is coming</h2>
          {days.length === 0 ? (
            <p className="muted">Everything in the queue is due now.</p>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Questions due</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map(([d, n]) => (
                    <tr key={d}>
                      <th scope="row">
                        {d === today + 1
                          ? 'Tomorrow'
                          : dayText(d, { weekday: 'short', day: 'numeric', month: 'long' })}
                      </th>
                      <td>{n}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
