import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import StorageWarning from '../components/StorageWarning'
import { TimedOutNote } from '../components/TestNotes'
import { Flame, HeatChip, Ring, YearSpark } from '../components/Visuals'
import { backupDue, exportProgress } from '../lib/backup'
import { useBank } from '../lib/bank'
import { applyFilter, DEFAULT_FILTER } from '../lib/filters'
import { isScorable } from '../lib/scoring'
import { openSession } from '../lib/session'
import { accuracy, pct, tallyBy } from '../lib/stats'
import { summarize, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import { TEST_SIZE, testDurationMs, testTitle } from '../lib/tests'
import { buildMission, DEFAULT_GOAL, greeting, quickSet, streak } from '../lib/today'
import { usePractice } from '../lib/usePractice'
import { useToday } from '../lib/useToday'

export default function Home() {
  const bank = useBank()
  const progress = useProgress()
  const practise = usePractice()
  const [welcomeDone, setWelcomeDone] = useState(() => {
    try {
      return localStorage.getItem('eco-welcome') === 'done'
    } catch {
      return false
    }
  })
  const dismissWelcome = () => {
    setWelcomeDone(true)
    try {
      localStorage.setItem('eco-welcome', 'done')
    } catch {
      /* shown again next visit until something is answered */
    }
  }

  const goal = progress.settings?.dailyGoal ?? DEFAULT_GOAL
  const today = useToday()
  const st = streak(progress, today)
  const goalDone = st.today >= goal
  const mission = useMemo(() => buildMission(bank, progress, goal, today), [bank, progress, goal, today])
  const missionTotal = mission.due.length + mission.fresh.length
  const session = openSession((id) => bank.byId.has(id))
  const summary = summarize(progress)
  const running = progress.mocks.filter((m) => !m.submittedAt)
  const backup = backupDue(progress)

  const byPillar = tallyBy(bank.questions, progress, (q) => q.subject)
  const overall = tallyBy(bank.questions, progress, () => 'all').get('all') ?? { total: 0, attempted: 0, correct: 0 }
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

  const headline = !missionTotal
    ? 'Everything here is done'
    : mission.behind
      ? `Revision first: ${mission.backlog} questions are waiting`
      : `${missionTotal} questions, picked for you`

  return (
    <div className="page home">
      <header className="hello">
        <div>
          <p className="eyebrow">{greeting()}</p>
          <h1>{goalDone ? 'Goal done for today.' : st.today ? 'Keep going.' : 'Ready when you are.'}</h1>
          <p className="hello-meta">
            <span className={'count-pill streak' + (st.current ? ' is-on' : '')} title={`Best streak: ${st.best} day${st.best === 1 ? '' : 's'}`}>
              <Flame />
              <strong>{st.current}</strong> day streak
              {st.atRisk && <em> · practise today</em>}
            </span>
          </p>
        </div>
        <Link to="/me?at=plan" className="goal" title="Change your daily goal">
          <Ring value={st.today / goal} size={92} stroke={9} label="Today's goal" className={goalDone ? 'is-done' : ''}>
            <strong>{st.today}</strong>
            <small>of {goal}</small>
          </Ring>
          <span className="goal-label">answered today</span>
        </Link>
      </header>

      <StorageWarning />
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

      {session && (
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

      <section className="mission card" style={mission.focus ? subjectStyle(mission.focus.subject) : undefined} aria-label="Do this next">
        <div className="mission-head">
          <p className="eyebrow">Do this next</p>
          <h2>{headline}</h2>
        </div>
        {missionTotal > 0 ? (
          <>
            <ol className="mission-steps">
              {mission.due.length > 0 && (
                <li>
                  <span className="step-n">{mission.due.length}</span>
                  <span>
                    <strong>Revise</strong> what is due
                    <small>
                      {mission.backlog > mission.due.length
                        ? `The most urgent ${mission.due.length} of the ${mission.backlog} due.`
                        : 'Questions you got wrong or guessed, back on schedule.'}
                    </small>
                  </span>
                </li>
              )}
              {mission.focus && mission.fresh.length > 0 && (
                <li>
                  <span className="step-n">{mission.fresh.length}</span>
                  <span>
                    <strong>New</strong>, mostly from {bank.topicName(mission.focus.subject, mission.focus.topic)}
                    <small>
                      {mission.reason}
                      {mission.mixed > 0 && ` ${mission.mixed} of them ${mission.mixed === 1 ? 'is' : 'are'} mixed in from other chapters you have started.`}
                    </small>
                  </span>
                </li>
              )}
            </ol>
            <div className="row gap wrap">
              <button className="btn btn-big" onClick={() => practise([...mission.due, ...mission.fresh], "Today's set", { back: '/' })}>
                Start today's set
              </button>
            </div>
          </>
        ) : (
          <p className="next-why">You have tried every question and nothing is due. Come back tomorrow for revision.</p>
        )}
      </section>

      {summary.size === 0 && !welcomeDone && (
        <section className="card welcome" aria-label="How this works">
          <h2>How this works</h2>
          <ul>
            <li>
              <strong>Start today's set, or open a pillar.</strong> The set picks for you: revision first, then new questions where UPSC
              asks most. A pillar shows every chapter of the book.
            </li>
            <li>
              <strong>Pick an answer, then lock it in as Sure, Fairly sure or Guess.</strong> That is how the app knows what to
              bring back for revision, and whether your guesses pay under negative marking.
            </li>
            <li>
              <strong>“Asked 9×” counts real UPSC questions only.</strong> Any question not from UPSC says so.
            </li>
            <li>
              <strong>Your progress lives only in this browser.</strong> Back it up now and then from Me; a reminder comes after
              a week.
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
            {backup.days === null ? 'You have never backed up your progress.' : `Your last backup was ${backup.days} days ago.`} It lives only in
            this browser.
          </span>
          <button className="btn btn-small" onClick={() => exportProgress(progress)}>
            Back up now
          </button>
        </div>
      )}

      <section className="section-plain">
        <div className="section-head">
          <h2>Six pillars</h2>
          <span className="muted small">
            {overall.attempted} of {overall.total} done
            {overall.attempted > 0 && ` · ${pct(accuracy(overall))} right first time`}
          </span>
        </div>
        <div className="subject-grid">
          {bank.subjects.map((s) => {
            const t = byPillar.get(s.id) ?? { total: 0, attempted: 0, correct: 0 }
            return (
              <Link key={s.id} to={`/pillar/${s.id}`} className="subject-card card" style={subjectStyle(s.id)}>
                <span className="subject-card-main">
                  <strong>
                    {s.id}. {s.name}
                  </strong>
                  <span className="muted small">
                    {s.topics.length} chapters ·{' '}
                    {t.attempted ? `${t.attempted} / ${t.total} done · ${pct(accuracy(t))} first try` : `${t.total} questions, none tried yet`}
                  </span>
                </span>
                {/* a ring at 0% says nothing: it appears with the first answer */}
                {t.attempted > 0 && (
                  <Ring value={t.attempted / t.total} size={44} stroke={5} label={`${s.name} covered`}>
                    <small>{Math.round((t.attempted / t.total) * 100)}%</small>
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
            const qs = bank.inTopic(h.subject, h.topic).filter(isScorable)
            const done = qs.filter((q) => summary.has(q.id)).length
            return (
              <li key={h.topic} style={subjectStyle(h.subject)}>
                <Link to={`/pillar/${h.subject}?chapter=${h.topic}`} className="hot-row">
                  <span className="hot-main">
                    <strong>{bank.topicName(h.subject, h.topic)}</strong>
                    <span className="muted small">
                      Chapter {h.topic} · {done} of {qs.length} done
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
