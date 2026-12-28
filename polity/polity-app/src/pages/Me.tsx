import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AccuracyBars } from '../components/Bars'
import { ScrollArea } from '../components/ScrollArea'
import { ShortcutsSetting } from '../components/ShortcutsSetting'
import { FormatTable, WhySection } from '../components/Insights'
import { ExamDate } from '../components/ExamDate'
import { isExtra, sourceLabel, useBank } from '../lib/bank'
import { fmtMarks, MARK } from '../lib/scoring'
import { accuracy, BREAK_EVEN, CONFIDENCE_LABEL, confidenceStats, doneText, NO_TALLY, pct, secondTries, tallyBy, tallyOf, type Tally } from '../lib/stats'
import { dateStamp, downloadJson, exportProgress, isFromOtherApp } from '../lib/backup'
import { bootTheme } from '../lib/boot'
import { cardsMet } from '../lib/cards'
import { dayText } from '../lib/plan'
import { answerCount, countNew } from '../lib/progressData'
import { actions, parseProgress, undoInfo, useProgress, useStorageHealth } from '../lib/store'
import { dayNumber, dayToDate } from '../lib/srs'
import { goalText } from '../lib/goals'
import { activityByDay, DEFAULT_GOAL, GOAL_CHOICES, streak } from '../lib/today'
import { usePractice } from '../lib/usePractice'
import { useToday } from '../lib/useToday'
import type { AnswerStatus, Progress } from '../types'

const STATUS_LABEL: Record<AnswerStatus, string> = {
  official: 'Official UPSC key',
  provisional: 'UPSC provisional key',
  'ai-checked': 'New question: AI-written, checked by a second AI',
  dropped: 'Dropped by UPSC',
}

const some = (n: number, thing: string) => `${n} ${thing}${n === 1 ? '' : 's'}`
/** What is in a backup, or on this device: "120 answers and 34 cards". */
const contents = (p: Progress) => {
  const cards = cardsMet(p)
  return some(answerCount(p), 'answer') + (cards ? ` and ${some(cards, 'memory card')}` : '')
}

function ConfidenceTable() {
  const bank = useBank()
  const progress = useProgress()
  const rows = confidenceStats(bank, progress)
  const total = rows.reduce((s, r) => s + r.attempts, 0)
  if (!total) return <p className="muted">No answers with a confidence mark yet.</p>
  const guess = rows[2]
  const guessAcc = guess.attempts ? guess.correct / guess.attempts : null

  let verdict = 'Mark at least 10 answers as "Guess" to see whether your guessing pays off.'
  if (guess.attempts >= 10 && guessAcc !== null) {
    const per = guess.net / guess.attempts
    verdict =
      guessAcc > BREAK_EVEN
        ? `Your guesses are right ${pct(guessAcc)} of the time and gain ${fmtMarks(per)} marks each on average. Keep attempting them.`
        : `Your guesses are right only ${pct(guessAcc)} of the time and lose ${fmtMarks(-per)} marks each on average. Leave pure guesses blank until this improves.`
  }

  return (
    <>
      <ScrollArea label="Marks by how sure I was">
        <table className="data">
          <thead>
            <tr>
              <th>When I was</th>
              <th>Answers</th>
              <th className="narrow-hide">Right</th>
              <th>Accuracy</th>
              <th className="narrow-hide">Net marks</th>
              <th>Net each</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.level}>
                <th scope="row">{CONFIDENCE_LABEL[r.level]}</th>
                <td>{r.attempts}</td>
                <td className="narrow-hide">{r.correct}</td>
                <td>{r.attempts ? pct(r.correct / r.attempts) : '–'}</td>
                <td className="num-strong narrow-hide">{r.attempts ? fmtMarks(r.net) : '–'}</td>
                <td>{r.attempts ? fmtMarks(r.net / r.attempts) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>
      <p className="verdict verdict-neutral">{verdict}</p>
      <p className="muted small">
        A right answer is worth {MARK} marks and a wrong one costs {fmtMarks(MARK / 3)}, so an answer
        gains marks on average only when you are right more than {pct(BREAK_EVEN)} of the time.
      </p>
    </>
  )
}

/** How the last 30 days compare with all time: on questions met for the first time, and on those met again. */
function ThenAndNow({ since }: { since: number }) {
  const bank = useBank()
  const progress = useProgress()
  const cell = (right: number, of: number) => (
    <td>
      {of ? (
        <>
          <strong>{pct(right / of)}</strong> <span className="muted small">of {of}</span>
        </>
      ) : (
        '–'
      )}
    </td>
  )
  const rows = [0, since].map((from) => ({
    first: tallyOf(bank.questions, progress, from),
    again: secondTries(bank, progress, from),
  }))
  const [all, now] = rows
  const change = all.first.judged >= 20 && now.first.judged >= 20 && all.first.judged > now.first.judged ? accuracy(now.first)! - accuracy(all.first)! : null
  return (
    <>
      <ScrollArea label="Accuracy, all time and in the last 30 days">
        <table className="data">
          <thead>
            <tr>
              <th>Right answers</th>
              <th>Last 30 days</th>
              <th>All time</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">First try at a question</th>
              {cell(now.first.correct, now.first.judged)}
              {cell(all.first.correct, all.first.judged)}
            </tr>
            <tr>
              <th scope="row">Met again, in revision or a retry</th>
              {cell(now.again.right, now.again.answered)}
              {cell(all.again.right, all.again.answered)}
            </tr>
          </tbody>
        </table>
      </ScrollArea>
      {change !== null && Math.abs(change) >= 0.03 && (
        <p className="verdict verdict-neutral">
          {change > 0
            ? `New questions go better than before: ${Math.round(change * 100)} points above your average of all time.`
            : `New questions went ${Math.round(-change * 100)} points below your average of all time. Read the chapter before you practise it, and revise first.`}
        </p>
      )}
    </>
  )
}

/** Under the daily goal: what each choice brings by the exam, one line each. */
function GoalLines({ goal, today }: { goal: number; today: number }) {
  const bank = useBank()
  const progress = useProgress()
  const lines = GOAL_CHOICES.map((n) => ({ n, text: goalText(bank, progress, n, today) })).filter((x) => x.text)
  if (!lines.length) return null
  return (
    <div className="goal-lines small">
      <p className="muted">By the exam, if you practise every day:</p>
      <ul>
        {lines.map(({ n, text }) => (
          <li key={n} className={n === goal ? 'is-on' : ''} aria-current={n === goal ? 'true' : undefined}>
            <strong>{n} a day:</strong> {text}
          </li>
        ))}
      </ul>
      {bank.questions.some(isExtra) && (
        <p className="muted">Revision always comes first: the more answers are wrong, the fewer extra questions come. You need not do them all.</p>
      )}
    </div>
  )
}

export default function Me() {
  const bank = useBank()
  const progress = useProgress()
  const practise = usePractice()
  const fileRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState<{ data: Progress; name: string; dropped: number; fresh: number } | null>(null)
  const [undo, setUndo] = useState<Awaited<ReturnType<typeof undoInfo>>>(null)
  const refreshUndo = () => void undoInfo().then(setUndo)
  const health = useStorageHealth()
  // the offer lapses after a day or once anything new is done, so check again whenever progress changes
  useEffect(refreshUndo, [progress])
  const [allTopics, setAllTopics] = useState(false)
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? 'auto')

  const goal = progress.settings?.dailyGoal ?? DEFAULT_GOAL
  const today = useToday()
  const st = streak(progress, today)
  const activity = activityByDay(progress)
  // 12 full weeks ending this week, one column per week, Monday at the top
  const weekday = (dayToDate(today).getDay() + 6) % 7
  const start = today - weekday - 7 * 11
  const cells = Array.from({ length: 84 }, (_, i) => ({ day: start + i, n: start + i > today ? -1 : (activity.get(start + i) ?? 0) })).filter(
    (c) => c.n >= 0,
  )
  const activeDays = cells.filter((c) => c.n > 0).length

  const flags = Object.entries(progress.q).filter(([, s]) => s.flag)
  // midnight at the start of the 30th day back: the numbers then change once a day, not with every minute
  const monthAgo = dayToDate(today - 29).getTime()
  const [recent, setRecent] = useState(false)
  const since = recent ? monthAgo : 0
  const byUnit = tallyBy(bank.questions, progress, (q) => q.subject, since)
  const subject = tallyBy(bank.questions, progress, (q) => q.subject + '/' + q.topic, since)
  const triedIn = (t: Tally) => t.done + t.extra
  const doneOf = (t: Tally) => (recent ? `${triedIn(t)} new in 30 days` : doneText(t))
  // up to eight chapters below the student's own average, lowest first, among those tried 3+ times
  const tried = bank.subjects
    .flatMap((s) => s.topics.map((t) => ({ s, t, tally: subject.get(s.id + '/' + t.id) })))
    .filter((x): x is { s: (typeof x)['s']; t: (typeof x)['t']; tally: NonNullable<(typeof x)['tally']> } => !!x.tally && triedIn(x.tally) > 0)
  const topicCountTried = tried.length
  const judgedChapters = tried.filter((x) => x.tally.judged >= 3)
  const average = accuracy({
    judged: judgedChapters.reduce((n, x) => n + x.tally.judged, 0),
    correct: judgedChapters.reduce((n, x) => n + x.tally.correct, 0),
  })
  const weakest = judgedChapters
    .filter((x) => (accuracy(x.tally) ?? 0) < (average ?? 0))
    .sort((a, b) => (accuracy(a.tally) ?? 0) - (accuracy(b.tally) ?? 0) || triedIn(b.tally) - triedIn(a.tally))
    .slice(0, 8)

  const chooseTheme = (t: string) => {
    setTheme(t)
    try {
      if (t === 'auto') {
        delete document.documentElement.dataset.theme
        localStorage.removeItem('polity-theme')
      } else {
        document.documentElement.dataset.theme = t
        localStorage.setItem('polity-theme', t)
      }
    } catch {
      /* theme then applies to this visit only */
    }
    // the browser bar's colour follows the choice
    bootTheme(t)
  }

  const onImport = async (file: File | undefined) => {
    if (!file) return
    try {
      const report = { dropped: 0 }
      const raw = JSON.parse(await file.text())
      const parsed = parseProgress(raw, report)
      if (!parsed) throw new Error('not a progress file')
      if (isFromOtherApp(raw, (id) => bank.byId.has(id))) {
        setPending(null)
        setMessage('That backup is from another app, such as Prelims PYQ or Economy Practice. Each keeps its own progress, so nothing was changed.')
        return
      }
      const fresh = countNew(progress, parsed).attempts
      setPending({ data: parsed, name: file.name, dropped: report.dropped, fresh })
      setMessage('')
    } catch {
      setPending(null)
      setMessage('That file is not a backup from this app.')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const finishImport = async (how: 'merge' | 'replace') => {
    if (!pending) return
    await actions.importProgress(pending.data, how)
    setMessage(
      how === 'merge'
        ? `Merged: added ${some(pending.fresh, 'answer')}${cardsMet(pending.data) ? ' and what is new about the memory cards' : ''} from the file. Nothing here was removed.`
        : `Replaced with the file: ${contents(pending.data)}.`,
    )
    setPending(null)
    refreshUndo()
  }

  const exportNow = () => {
    exportProgress(progress)
    setMessage('Backup saved to your Downloads folder.')
  }

  const lastBackup = progress.settings?.lastBackup
  const backupAge = lastBackup ? Math.floor((Date.now() - lastBackup) / 86_400_000) : null

  const statusCounts = new Map<AnswerStatus, number>()
  for (const q of bank.bank.questions) statusCounts.set(q.answerStatus, (statusCounts.get(q.answerStatus) ?? 0) + 1)
  const written = bank.bank.questions.filter((q) => q.kind === 'new').length
  const extra = bank.bank.questions.filter(isExtra).length
  // the number Today shows, so that the two screens agree; the unseen papers that are not taken yet are not in it
  const firstRound = tallyOf(bank.questions, progress).total
  const waiting = bank.bank.questions.length - bank.questions.length
  const bookLeavesOut = bank.subjects.flatMap((s) => s.topics).filter((t) => t.added).length
  const chaptersOfBook = bank.subjects.flatMap((s) => s.topics).length - bookLeavesOut

  return (
    <div className="page">
      <PlanJump />
      <div className="row between wrap">
        <h1>My numbers</h1>
        <button className="link small" onClick={() => document.getElementById('backup-settings')?.scrollIntoView({ behavior: 'smooth' })}>
          Settings and backup ↓
        </button>
      </div>

      <section className="card section">
        <div className="section-head">
          <h2>Last 12 weeks</h2>
          <span className="muted small">
            {st.current} day streak · best {st.best}
          </span>
        </div>
        <div className="calendar" role="img" aria-label={`Answers per day over the last 12 weeks. ${activeDays} active days.`}>
          {cells.map((c) => (
            <i
              key={c.day}
              className={'cal-' + (c.n === 0 ? 0 : c.n < goal / 2 ? 1 : c.n < goal ? 2 : 3) + (c.day === today ? ' is-today' : '')}
              title={`${dayText(c.day, { weekday: 'short', day: 'numeric', month: 'long' })}: ${c.n} answered`}
            />
          ))}
        </div>
        <p className="muted small cal-legend">
          <i className="cal-0" /> none <i className="cal-1" /> some <i className="cal-2" /> half the goal <i className="cal-3" /> goal met
        </p>
      </section>

      <section className="card section">
        <h2>Does guessing pay off?</h2>
        <p className="muted small">
          Counts only your first answer to each question. Revision and retries come after you have seen the answer, so
          they would make guesses look better than they are.
        </p>
        <ConfidenceTable />
      </section>

      <section className="card section">
        <h2>Which types of question pay</h2>
        <p className="muted small">First answers only. “Skipped” counts the times you moved on without answering.</p>
        <FormatTable />
      </section>

      <section className="card section">
        <h2>Why I get things wrong</h2>
        <WhySection />
      </section>

      <section className="card section">
        <h2>Accuracy</h2>
        <ThenAndNow since={monthAgo} />
      </section>

      <section className="card section">
        <div className="section-head">
          <h2>Accuracy by unit and chapter</h2>
          <div className="seg seg-small" role="radiogroup" aria-label="From when">
            <button role="radio" aria-checked={!recent} className={recent ? '' : 'is-on'} onClick={() => setRecent(false)}>
              All time
            </button>
            <button role="radio" aria-checked={recent} className={recent ? 'is-on' : ''} onClick={() => setRecent(true)}>
              Last 30 days
            </button>
          </div>
        </div>
        <p className="muted small">Right on the first try. Retrying a question after reading its explanation does not change this.</p>
        <AccuracyBars
          rows={bank.subjects.map((s) => {
            const t = byUnit.get(s.id) ?? NO_TALLY
            return { id: s.id, label: s.name, value: accuracy(t), detail: doneOf(t), to: `/unit/${s.id}` }
          })}
        />

        {!allTopics && (
          <>
            {weakest.length > 0 ? (
              <>
                <h3 className="h3-gap">Your weakest chapters</h3>
                <AccuracyBars
                  rows={weakest.map(({ s, t, tally }) => ({
                    id: s.id + '/' + t.id,
                    label: `${t.id} ${t.name}`,
                    value: accuracy(tally),
                    detail: doneOf(tally),
                    to: `/chapter/${t.id}`,
                  }))}
                />
              </>
            ) : (
              <p className="muted small">
                {judgedChapters.length > 1
                  ? 'No chapter is weaker than the others so far.'
                  : `Your weakest chapters show here once you have tried 3 or more questions in at least two chapters${recent ? ' within 30 days' : ''}.`}
              </p>
            )}
            {topicCountTried > 0 && (
              <button className="btn btn-quiet" onClick={() => setAllTopics(true)}>
                Show every chapter tried ({topicCountTried})
              </button>
            )}
          </>
        )}
        {allTopics && bank.subjects.map((s) => {
          const rows = s.topics
            .map((t) => ({ t, tally: subject.get(s.id + '/' + t.id) }))
            .filter((x) => x.tally && triedIn(x.tally) > 0)
          if (!rows.length) return null
          return (
            <div key={s.id} className="topic-group">
              <h3>{s.name}</h3>
              <AccuracyBars
                rows={rows.map(({ t, tally }) => ({
                  id: t.id,
                  label: `${t.id} ${t.name}`,
                  value: accuracy(tally!),
                  detail: doneOf(tally!),
                  to: `/chapter/${t.id}`,
                }))}
              />
            </div>
          )
        })}
        {allTopics && (
          <button className="btn btn-quiet" onClick={() => setAllTopics(false)}>
            Show only the weakest
          </button>
        )}
      </section>

      <h2 className="h1-second" id="backup-settings">
        Settings
      </h2>

      <section className="card section" id="my-plan">
        <h2>My plan</h2>
        <div className="settings-grid">
          <label>
            Daily goal
            <select value={goal} onChange={(e) => actions.setSettings({ dailyGoal: Number(e.target.value) })}>
              {GOAL_CHOICES.map((n) => (
                <option key={n} value={n}>
                  {n} questions a day
                </option>
              ))}
            </select>
          </label>
          <ExamDate />
        </div>
        <GoalLines goal={goal} today={today} />
      </section>

      <section className="card section">
        <h2>Back up my progress</h2>
        <p>
          Your answers, memory cards, notes and bookmarks live only in this browser on this device. Export a backup
          every few days. To combine phone and laptop, export on one and <strong>merge</strong> it on the other.
        </p>
        <p className={'small ' + (backupAge === null || backupAge > 7 ? 'backup-warn' : 'muted')}>
          {backupAge === null ? 'Never backed up.' : backupAge === 0 ? 'Last backup: today.' : `Last backup: ${backupAge} day${backupAge > 1 ? 's' : ''} ago.`}
          {health.persisted === false && ' This browser may clear the data if the disk gets full, so keep backups.'}
          {health.localFailed &&
            (health.idbFailed
              ? ' Saving on this device is failing (its storage is full or blocked), so new answers will be lost when this page closes: export a backup now.'
              : ' Saving to the quick store failed (it is probably full); your work is still kept in the browser database, but export a backup now.')}
        </p>
        <div className="row gap wrap">
          <button className="btn" onClick={exportNow}>
            Export progress
          </button>
          <button className="btn btn-quiet" onClick={() => fileRef.current?.click()}>
            Import a backup
          </button>
          {undo && (
            <button
              className="btn btn-quiet"
              onClick={async () => {
                const when = new Date(undo.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
                const what = undo.kind === 'import' ? `the import at ${when}` : `the reset at ${when}`
                if (!window.confirm(`Undo ${what}? Your progress goes back exactly to how it was just before it.`)) return
                const ok = await actions.undoImport()
                setUndo(null)
                setMessage(
                  ok
                    ? 'Undone: your progress is back to how it was before.'
                    : 'Undo is no longer possible: something new was done since (an answer, a note or a bookmark), so undoing would lose it.',
                )
              }}
            >
              {undo.kind === 'import' ? 'Undo the import' : 'Undo the reset'}
            </button>
          )}
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => onImport(e.target.files?.[0])} />
        </div>
        {pending && (
          <div className="import-choice">
            <p>
              <strong>{pending.name}</strong> holds {contents(pending.data)}. {some(pending.fresh, 'answer')} in it {pending.fresh === 1 ? 'is' : 'are'} not on
              this device yet.
              {pending.dropped > 0 && ` ${pending.dropped} damaged records in the file will be skipped.`}
            </p>
            <div className="row gap wrap">
              <button className="btn" onClick={() => finishImport('merge')}>
                Merge into my progress
              </button>
              <button className="btn btn-quiet" onClick={() => finishImport('replace')}>
                Replace my progress with it
              </button>
              <button className="btn btn-quiet" onClick={() => setPending(null)}>
                Cancel
              </button>
            </div>
            <p className="muted small">
              Merge keeps everything on both sides.{' '}
              {health.idbFailed
                ? 'This browser cannot keep a copy to undo it, so export your progress first if you may want it back.'
                : 'Either way you can undo it for a day, as long as you do nothing new first.'}
            </p>
          </div>
        )}
        {message && <p role="status">{message}</p>}
        <p className="muted small">
          {contents(progress)} on this device.
        </p>
      </section>

      <section className="card section">
        <h2>Questions I flagged</h2>
        {flags.length === 0 ? (
          <p className="muted">None. Use "Report an error" under any question whose text or answer looks wrong.</p>
        ) : (
          <>
            <ul className="plain-list">
              {flags.map(([id, s]) => (
                <li key={id}>
                  {bank.byId.has(id) ? (
                    <button
                      className="link"
                      onClick={() => {
                        const q = bank.byId.get(id)!
                        practise([q], sourceLabel(q), { back: '/me' })
                      }}
                    >
                      {id}
                    </button>
                  ) : (
                    <strong>{id}</strong>
                  )}
                  <span className="muted">{s.flag!.text}</span>
                </li>
              ))}
            </ul>
            <button
              className="btn btn-quiet"
              onClick={() =>
                downloadJson(
                  `polity-practice-flags-${dateStamp()}.json`,
                  flags.map(([id, s]) => ({ id, note: s.flag!.text, flaggedAt: new Date(s.flag!.t).toISOString() })),
                )
              }
            >
              Export flags
            </button>
          </>
        )}
      </section>

      <section className="card section">
        <h2>Practice</h2>
        <label className="check-row">
          <input
            type="checkbox"
            checked={progress.settings?.recallRevision !== false}
            onChange={(e) => actions.setSettings({ recallRevision: e.target.checked })}
          />
          <span>
            <strong>Recall first when revising.</strong> A question you are revising hides its options until you have thought of
            the answer. Seeing the same four options again mostly tests whether you remember the letter.
          </span>
        </label>
        <ShortcutsSetting />
      </section>

      <section className="card section">
        <h2>Appearance</h2>
        <div className="seg seg-small" role="radiogroup" aria-label="Theme">
          {[
            ['auto', 'Match device'],
            ['light', 'Light'],
            ['dark', 'Dark'],
          ].map(([v, l]) => (
            <button key={v} role="radio" aria-checked={theme === v} className={theme === v ? 'is-on' : ''} onClick={() => chooseTheme(v)}>
              {l}
            </button>
          ))}
        </div>
      </section>

      <section className="card section">
        <h2>About the data</h2>
        <p>
          The {bank.total('upsc')} UPSC questions are the polity questions of GS Paper 1, {bank.yearsAsc[0]} to {bank.yearsAsc[bank.yearsAsc.length - 1]}, copied from
          the Prelims PYQ app. AI sorted them into chapters; a question that fits two chapters is in only one.
          {written > 0 && ` The ${written} new questions are written by AI, checked by a second AI, and never counted in “Asked”.`}
        </p>
        {extra > 0 && (
          <p>
            The first round has {firstRound} questions, UPSC's own and the first of the new ones: “done” counts these.
            {waiting > 0 && ` ${waiting} more wait in the unseen papers.`} The other {extra} are extra. After the first round Today brings some of them, where
            you need them most, when revision leaves room. Mixed and unit tests take them first. You need not finish them.
          </p>
        )}
        <p>
          {chaptersOfBook} chapters follow the index of your book. {bookLeavesOut} more, and the topics marked “Added”, are in UPSC's syllabus or its papers but not in
          the book.
        </p>
        <ScrollArea label="Answers by how well they are verified">
          <table className="data">
            <thead>
              <tr>
                <th>Answer status</th>
                <th>Questions</th>
              </tr>
            </thead>
            <tbody>
              {(Object.keys(STATUS_LABEL) as AnswerStatus[])
                .filter((st) => statusCounts.has(st))
                .map((st) => (
                  <tr key={st}>
                    <th scope="row">{STATUS_LABEL[st]}</th>
                    <td>{statusCounts.get(st)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </ScrollArea>
        <details className="sources">
          <summary>Where the UPSC answers come from, by year</summary>
          <ul className="plain-list">
            {bank.bank.papers.map((p) => (
              <li key={p.year}>
                <strong>
                  {p.year} (Series {p.series})
                </strong>
                <span className="muted">
                  {p.answerSources.length
                    ? p.answerSources.map((s, i) => (
                        <span key={i}>
                          {i > 0 && '; '}
                          {s.url ? (
                            <a href={s.url} target="_blank" rel="noreferrer">
                              {s.name}
                            </a>
                          ) : (
                            s.name
                          )}
                        </span>
                      ))
                    : 'No source recorded'}
                </span>
              </li>
            ))}
          </ul>
        </details>
        <p className="muted small">Bank built on {dayText(dayNumber(Date.parse(bank.bank.builtAt)), { day: 'numeric', month: 'long', year: 'numeric' })}.</p>
      </section>

      <section className="card section">
        <h2>Start over</h2>
        <button
          className="btn btn-danger"
          onClick={() => {
            const canUndo = !health.idbFailed
            const ask = canUndo
              ? 'Delete all answers, notes and bookmarks on this device? You can undo this from the backup section for a day, as long as you do nothing new first (no answer, note or bookmark).'
              : 'Delete all answers, notes and bookmarks on this device? This browser cannot keep a copy, so it CANNOT be undone. Export a backup first if you may want them back.'
            if (window.confirm(ask)) {
              void actions.resetAll().then((kept) => {
                refreshUndo()
                setMessage(
                  kept
                    ? 'All progress deleted. "Undo the reset" above brings it back for a day, as long as you do nothing new first (no answer, note or bookmark).'
                    : 'All progress deleted. This browser could not keep a copy, so it cannot be undone.',
                )
              })
            }
          }}
        >
          Delete all my progress
        </button>
      </section>
    </div>
  )
}

/** "Change your goal" on Today opens Me at the plan (/me?at=plan), which sits under Settings. */
function PlanJump() {
  const [params] = useSearchParams()
  const at = params.get('at')
  useEffect(() => {
    if (at !== 'plan') return
    const el = document.getElementById('my-plan')
    el?.scrollIntoView({ block: 'start' })
    el?.querySelector<HTMLElement>('select')?.focus({ preventScroll: true })
  }, [at])
  return null
}
