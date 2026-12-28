import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CardsDue, LastDayOffer, LearnNext } from '../components/notes/TodayCards'
import StorageWarning from '../components/StorageWarning'
import { TimedOutNote } from '../components/TestNotes'
import { Flame, HeatChip, Ring, YearSpark } from '../components/Visuals'
import { backupDue, exportProgress } from '../lib/backup'
import { useBank } from '../lib/bank'
import { applyFilter, DEFAULT_FILTER } from '../lib/filters'
import { chapterLink, chapters, nextToLearn } from '../lib/notes'
import { planOf, planText } from '../lib/plan'

import { openSession } from '../lib/session'
import { accuracy, doneText, NO_TALLY, pct, tallyBy, tallyOf } from '../lib/stats'
import { dayNumber } from '../lib/srs'
import { summarize, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import { TEST_SIZE, testDurationMs, testTitle } from '../lib/tests'
import { dayOf, DEFAULT_GOAL, greeting, quickSet, streak, TODAYS_SET } from '../lib/today'
import { usePractice } from '../lib/usePractice'
import { useToday } from '../lib/useToday'


export default function Home() {
  const bank = useBank()
  const progress = useProgress()
  const practise = usePractice()
  const [welcomeDone, setWelcomeDone] = useState(() => {
    try {
      return localStorage.getItem('polity-welcome') === 'done'
    } catch {
      return false
    }
  })
  const dismissWelcome = () => {
    setWelcomeDone(true)
    try {
      localStorage.setItem('polity-welcome', 'done')
    } catch {
      /* shown again next visit until something is answered */
    }
  }

  const goal = progress.settings?.dailyGoal ?? DEFAULT_GOAL
  const today = useToday()
  const st = streak(progress, today)
  const day = useMemo(() => dayOf(bank, progress, goal, today), [bank, progress, goal, today])
  const { state, mission, size } = day
  const plan = useMemo(() => planOf(bank, progress, today), [bank, progress, today])
  const time = planText(plan, goal)
  const inSweep = plan.phase === 'sweep'
  // on a day with fewer questions than the goal, the ring is full when those are answered
  const target = state === 'free' ? goal : Math.min(goal, st.today + (state === 'done' ? 0 : size))
  const session = openSession((id) => bank.byId.has(id))
  const summary = summarize(progress)
  // today's set, left before its end: "Finish today's set" goes on with it, so it is not offered twice
  const half = state === 'left' && session?.title === TODAYS_SET && session.ids.some((id) => session.answered[id]?.choice && dayNumber(summary.get(id)?.last.t ?? 0) === today)
  const list = chapters(bank).some((c) => c.notes)
  // a done day offers the next chapter; once the first round is met, or all chapters are learnt, a test
  const toRead = state === 'done' && !inSweep ? nextToLearn(bank, progress) : null
  const testNow = state === 'done' && !inSweep && (plan.phase === 'revise' || !plan.left || !toRead)
  const next = testNow ? null : toRead
  const running = progress.mocks.filter((m) => !m.submittedAt)
  const backup = backupDue(progress)

  const byUnit = tallyBy(bank.questions, progress, (q) => q.subject)
  const overall = tallyOf(bank.questions, progress)
  const mistakes = applyFilter(bank.questions, { ...DEFAULT_FILTER, status: 'wrong' }, progress)
  const bookmarks = applyFilter(bank.questions, { ...DEFAULT_FILTER, status: 'bookmarked' }, progress)

  const hot = useMemo(
    () =>
      bank.subjects
        .flatMap((s) => s.topics.map((t) => ({ subject: s.id, topic: t.id, count: bank.topicCount(s.id, t.id) })))
        .sort((a, b) => b.count - a.count)
        .slice(0, 6),
    [bank],
  )

  /** the chapters of the new questions by name, the first three written out */
  const names = mission.chapters.map((c) => bank.topicName(c.subject, c.topic))
  const others = names.length - 3
  const start = (title = TODAYS_SET) => practise([...mission.due, ...mission.fresh], title, { back: '/' })

  const tests = running.map((m) => (
    <Link key={m.id} to={`/tests/${m.id}`} className="continue card">
      <span>
        <span className="eyebrow">Test in progress · the clock is running</span>
        <strong className="truncate">{testTitle(m)}</strong>
      </span>
      <span className="continue-count">
        {Object.keys(m.answers).length} / {m.ids?.length ?? 0} →
      </span>
    </Link>
  ))

  // the last two days, the day of the exam and the time after it: one thing to read, and nothing that counts or asks
  if (state === 'stop' || state === 'exam' || state === 'over')
    return (
      <div className="page home">
        <header className="hello">
          <div>
            <p className="eyebrow">{state === 'stop' ? time.days : greeting()}</p>
            <h1>{day.title}</h1>
          </div>
        </header>
        <StorageWarning />
        <TimedOutNote />
        {tests}
        {state === 'stop' ? (
          <>
            <section className="mission card" aria-label="Do this next">
              <div className="mission-head">
                <p className="eyebrow">Do this next</p>
                <h2>{list ? day.headline : 'Go over your own notes. Then stop.'}</h2>
              </div>
              {list && (
                <div className="row gap wrap">
                  <Link className="btn btn-big" to="/last-day">
                    Open the last day list
                  </Link>
                </div>
              )}
            </section>
            {size > 0 && (
              <button className="btn btn-quiet calm-row" onClick={() => start()}>
                {day.text}
              </button>
            )}
          </>
        ) : (
          <div className="calm">
            <p>{day.text}</p>
            {state === 'over' ? (
              <Link className="btn btn-quiet" to="/me?at=plan">
                Set the new date
              </Link>
            ) : (
              list && (
                <Link className="btn btn-quiet" to="/last-day">
                  Last day list
                </Link>
              )
            )}
          </div>
        )}
      </div>
    )

  return (
    <div className="page home">
      <header className="hello">
        <div>
          <p className="eyebrow">{greeting()}</p>
          <h1>{day.title}</h1>
          <p className="hello-meta">
            <span className={'count-pill streak' + (st.current ? ' is-on' : '')} title={`Best streak: ${st.best} day${st.best === 1 ? '' : 's'}`}>
              <Flame />
              <strong>{st.current}</strong> day streak
              {st.atRisk && (
                <em>
                  <span className="pill-dot">· </span>practise today
                </em>
              )}
            </span>
          </p>
        </div>
        <Link to="/me?at=plan" className="goal" title="Change your daily goal or the date of the exam">
          <Ring value={st.today / target} size={92} stroke={9} label="Today's goal" className={state === 'done' ? 'is-done' : ''}>
            <strong>{st.today}</strong>
            <small>of {target}</small>
          </Ring>
          <span className="goal-label">answered today</span>
        </Link>
      </header>

      <p className="exam-line">
        <strong>{time.days}</strong>
        {time.pace && <span> · {time.pace}</span>}
        {time.behind && <span className="exam-behind"> {time.behind}</span>}
      </p>

      <StorageWarning />
      <TimedOutNote />

      {tests}

      {session && !half && (
        <Link to="/practice" className="continue card">
          <span>
            <span className="eyebrow">Continue where you stopped</span>
            <strong className="truncate">{session.title}</strong>
          </span>
          <span className="continue-count">
            {session.index + 1} / {session.ids.length} →
          </span>
        </Link>
      )}

      <section
        className="mission card"
        style={next ? subjectStyle(next.chapter.subject.id) : mission.focus ? subjectStyle(mission.focus.subject) : undefined}
        aria-label={state === 'done' ? 'Today is done' : 'Do this next'}
      >
        <div className="mission-head">
          {state !== 'done' && <p className="eyebrow">Do this next</p>}
          <h2>{day.headline}</h2>
        </div>
        {state === 'done' ? (
          <>
            <p className="next-why">
              {day.text}
              {next ? ` If you have time now, ${next.opened ? 'go on with your chapter' : 'read the next chapter'}.` : testNow ? ' If you have time now, take a timed test.' : inSweep && list ? ' If you have time now, read the last day list.' : ''}
            </p>
            <div className="row gap wrap">
              {next ? (
                <Link className="btn btn-big" to={chapterLink(next.chapter.id)}>
                  {next.opened ? 'Go on with' : 'Read'}: {next.chapter.topic.name}
                </Link>
              ) : testNow ? (
                <Link className="btn btn-big" to="/tests">
                  Take a timed test
                </Link>
              ) : (
                inSweep &&
                list && (
                  <Link className="btn btn-big" to="/last-day">
                    Open the last day list
                  </Link>
                )
              )}
              {size > 0 && (
                <button className="btn btn-quiet" onClick={() => start(`${size} more`)}>
                  {size === 1 ? 'One more question' : `${size} more questions`}
                </button>
              )}
            </div>
          </>
        ) : half ? (
          <>
            <p className="next-why">You stopped at question {session.index + 1} of {session.ids.length}. Your answers are saved.</p>
            <div className="row gap wrap">
              <Link className="btn btn-big" to="/practice">
                Finish today's set
              </Link>
            </div>
          </>
        ) : size > 0 ? (
          <>
            {day.text && <p className="next-why">{day.text}</p>}
            <ol className="mission-steps">
              {mission.due.length > 0 && (
                <li>
                  <span className="step-n">{mission.due.length}</span>
                  <span>
                    <strong>Revise</strong> {mission.sweep === mission.due.length ? 'what you got wrong before' : 'what is due'}
                    <small>{day.revise}</small>
                  </span>
                </li>
              )}
              {mission.focus && mission.fresh.length > 0 && (
                <li>
                  <span className="step-n">{mission.fresh.length}</span>
                  <span>
                    <strong>{mission.extra === mission.fresh.length ? 'Extra' : 'New'}</strong>, {names.length > 1 ? `from ${names.length} chapters` : `from ${names[0]}`}
                    <small>
                      {names.length > 1 && `${names.slice(0, 3).join(' · ')}${others > 0 ? ` · ${others} more` : ''}. Most from the first: `}
                      {names.length > 1 ? mission.reason.replace(/^You/, 'you') : mission.reason}
                    </small>
                  </span>
                </li>
              )}
            </ol>
            <div className="row gap wrap">
              <button className="btn btn-big" onClick={() => start()}>
                {state === 'left' ? "Finish today's set" : "Start today's set"}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="next-why">{day.text}</p>
            <div className="row gap wrap">
              <Link className="btn btn-big" to="/tests">
                Take a timed test
              </Link>
            </div>
          </>
        )}
      </section>

      {/* in the last three weeks: the last day list and the cards that are due, nothing to learn. A done day has the chapter above */}
      <div className="today-rows">
        {!(inSweep && state === 'done') && <LastDayOffer />}
        <CardsDue />
        {!inSweep && !next && <LearnNext />}
      </div>

      {summary.size === 0 && !welcomeDone && (
        <section className="card welcome" aria-label="How this works">
          <h2>How this works</h2>
          <ul>
            <li>
              <strong>Start today's set, or open a unit.</strong> The set picks for you: revision first, then new questions where UPSC
              asks most, from several chapters.
              {plan.extra && ` The first round has ${overall.total} questions; extra ones wait until it is done.`} A unit shows its
              chapters: those of your book, and those it leaves out.
            </li>
            <li>
              <strong>Learn a chapter before you practise it.</strong> Its notes are short: key points, tables, traps and what has changed after the
              book. Today's set then asks about the chapter you have just opened.
            </li>
            <li>
              <strong>Pick an answer, then lock it in as Sure, Fairly sure or Guess.</strong> That is how the app knows what to
              bring back for revision, and whether your guesses pay under negative marking.
            </li>
            <li>
              <strong>“Asked 9×” counts real UPSC questions only.</strong> Any question not from UPSC says so.
            </li>
            <li>
              <strong>Your progress lives only in this browser.</strong> Back it up from Me; a reminder comes every week when there is something new
              to save.
            </li>
          </ul>
          <button className="btn" onClick={dismissWelcome}>
            Got it
          </button>
        </section>
      )}

      {backup.due && (
        <div className="backup-nudge" role="note">
          <span>
            {backup.days === null
              ? 'You have never backed up your progress.'
              : `Your last backup was ${backup.days} days ago, and there is new work since.`}{' '}
            It lives only in this browser.
          </span>
          <button className="btn btn-small" onClick={() => exportProgress(progress)}>
            Back up now
          </button>
        </div>
      )}

      <section className="section-plain">
        <div className="section-head">
          <h2>Seven units</h2>
          <span className="muted small">
            {doneText(overall)}
            {overall.judged > 0 && ` · ${pct(accuracy(overall))} right first time`}
          </span>
        </div>
        <div className="subject-grid">
          {bank.subjects.map((s) => {
            const t = byUnit.get(s.id) ?? NO_TALLY
            return (
              <Link key={s.id} to={`/unit/${s.id}`} className="subject-card card" style={subjectStyle(s.id)}>
                <span className="subject-card-main">
                  <strong>
                    {s.id}. {s.name}
                  </strong>
                  <span className="muted small">
                    {t.done + t.extra
                      ? `${doneText(t)} · ${pct(accuracy(t))} first try`
                      : `${s.topics.length} chapters · ${t.total} questions, none tried yet`}
                  </span>
                </span>
                {/* a ring at 0% says nothing: it appears with the first answer */}
                {t.done > 0 && (
                  <Ring value={t.done / t.total} size={44} stroke={5} label={`${s.name} covered`}>
                    <small>{t.done === t.total ? '✓' : `${Math.round((t.done / t.total) * 100)}%`}</small>
                  </Ring>
                )}
              </Link>
            )
          })}
        </div>
      </section>

      <div className={'quick' + (bookmarks.length ? '' : ' is-3')}>
        <button className="quick-tile" disabled={!mistakes.length} onClick={() => practise(mistakes, 'My mistakes', { back: '/' })}>
          {/* an empty tile says what will fill it, not a big 0 */}
          {mistakes.length ? <strong>{mistakes.length}</strong> : <strong className="is-quiet">None yet</strong>}
          <span>My mistakes</span>
          <small>{mistakes.length ? 'last answer wrong' : 'wrong answers gather here'}</small>
        </button>
        {bookmarks.length > 0 && (
          <button className="quick-tile" onClick={() => practise(bookmarks, 'Bookmarks', { back: '/' })}>
            <strong>{bookmarks.length}</strong>
            <span>Bookmarked</span>
            <small>your saved questions</small>
          </button>
        )}
        <button className="quick-tile" onClick={() => practise(quickSet(bank.questions, progress), 'Quick 10', { back: '/' })}>
          <strong>10</strong>
          <span>Quick 10</span>
          <small>any chapter, untried</small>
        </button>
        <Link className="quick-tile" to="/tests">
          <strong>{TEST_SIZE}</strong>
          <span>Timed test</span>
          <small>{testDurationMs(TEST_SIZE) / 60_000} minutes, UPSC marking</small>
        </Link>
      </div>

      <section className="section-plain">
        <div className="section-head">
          <h2>What UPSC asks most</h2>
          <span className="muted small">
            six chapters, {bank.yearsAsc[0]} to {bank.yearsAsc[bank.yearsAsc.length - 1]}
          </span>
        </div>
        <ul className="hot-list card">
          {hot.map((h) => {
            return (
              <li key={h.topic} style={subjectStyle(h.subject)}>
                <Link to={`/chapter/${h.topic}`} className="hot-row">
                  <span className="hot-main">
                    <strong>{bank.topicName(h.subject, h.topic)}</strong>
                    <span className="muted small">
                      Chapter {h.topic} · {doneText(tallyOf(bank.inTopic(h.subject, h.topic), progress))}
                    </span>
                  </span>
                  <YearSpark subject={h.subject} topic={h.topic} />
                  <HeatChip subject={h.subject} topic={h.topic} />
                </Link>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
