import { useEffect, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { HeatChip, HeatLegend, Ring, SubjectBadge, YearSpark } from '../components/Visuals'
import { isExtra, newestFirst, useBank } from '../lib/bank'
import { bankLink } from '../lib/filters'
import { LEVEL_TEXT, levelOf } from '../lib/level'
import { isScorable } from '../lib/scoring'
import { accuracy, doneText, pct, tallyOf } from '../lib/stats'
import { summarize, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import { extraLabel, extraPortion, quickSet } from '../lib/today'
import { usePractice } from '../lib/usePractice'
import type { Topic } from '../types'

/** What a chapter covers: the lines of the book's index with their pages, and the topics added to them. */
function TopicLines({ chapter, asked }: { chapter: Topic; asked: Set<string | undefined> }) {
  const added = chapter.points.filter((p) => p.added).length
  if (!chapter.points.length) return null
  return (
    <details className="sources book-points">
      <summary>
        {chapter.points.length} topics
        {added > 0 && added < chapter.points.length ? `, ${added} of them added` : ''}
      </summary>
      <ul>
        {chapter.points.map((p) => (
          <li key={p.id}>
            <span className="muted">{p.id}</span> {asked.has(p.id) ? <Link to={bankLink({ point: p.id })}>{p.title}</Link> : p.title}{' '}
            {p.added ? (
              // (in a chapter that is added as a whole the line above says it once for all of them)
              added < chapter.points.length && <span className="tag tag-first">Added</span>
            ) : (
              p.page !== null && <span className="muted small">page {p.page}</span>
            )}
          </li>
        ))}
      </ul>
    </details>
  )
}

export default function Unit() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const bank = useBank()
  const progress = useProgress()
  const practise = usePractice()
  const [byAsked, setByAsked] = useState(false)
  const subject = bank.subjectById.get(id)
  const summary = summarize(progress)

  // a link to one chapter opens the page at that chapter; its outline goes away again after a moment
  const target = params.get('chapter')
  const [lit, setLit] = useState(target)
  useEffect(() => {
    setLit(target)
    if (!target) return
    document.getElementById('chapter-' + target)?.scrollIntoView({ block: 'center' })
    const t = setTimeout(() => setLit(null), 4000)
    return () => clearTimeout(t)
  }, [target, id])

  if (!subject) return <Navigate to="/" replace />

  const questions = bank.questions.filter((q) => q.subject === id && isScorable(q))
  // accuracy is judged on first tries (without those whose answer was looked at first); 'to fix' is whatever is still wrong now
  const unit = tallyOf(questions, progress)
  const wrong = questions.filter((q) => summary.get(q.id)?.status === 'wrong')
  const untried = questions.filter((q) => !isExtra(q) && !summary.has(q.id)).sort(newestFirst)
  const extras = questions.filter(isExtra).length
  // one round at a time: the extra questions are offered here once the first round is done
  const firstDone = unit.done === unit.total
  const extrasLeft = questions.filter((q) => isExtra(q) && !summary.has(q.id))

  const chapters = subject.topics.map((t) => {
    const all = bank.inTopic(id, t.id)
    const qs = all.filter(isScorable)
    const tried = qs.filter((q) => summary.has(q.id))
    return {
      t,
      all,
      qs,
      tally: tallyOf(qs, progress),
      untried: qs.filter((q) => !isExtra(q) && !summary.has(q.id)).sort(newestFirst),
      extrasLeft: qs.filter((q) => isExtra(q) && !summary.has(q.id)),
      tried: [...tried].sort(newestFirst),
      correct: tried.filter((q) => summary.get(q.id)!.firstCorrect).length,
      // (the bar shows the first round: the extra questions are not measured against anything)
      correctOfFirst: tried.filter((q) => !isExtra(q) && summary.get(q.id)!.firstCorrect).length,
      nowRight: tried.filter((q) => summary.get(q.id)!.status === 'correct').length,
      upsc: bank.topicCount(id, t.id),
    }
  })
  if (byAsked) chapters.sort((a, b) => b.upsc - a.upsc)

  return (
    <div className="page subject-page" style={subjectStyle(id)}>
      <p className="eyebrow">
        <Link to="/">Today</Link> · Unit {subject.id}
      </p>
      <header className="subject-hero card">
        <div className="subject-hero-main">
          <h1>
            <SubjectBadge id={id} size={16} /> {subject.name}
          </h1>
          <p className="muted">
            {subject.topics.length} chapters · {unit.total} questions
            {extras > 0 && ` · ${extras} extra${firstDone ? '' : ', for after the first round'}`}
          </p>
        </div>
        <Ring value={unit.total ? unit.done / unit.total : 0} size={84} stroke={8} label="Covered" className={firstDone ? 'is-full' : ''}>
          <strong>{Math.round((unit.done / Math.max(unit.total, 1)) * 100)}%</strong>
          <small>covered</small>
        </Ring>
        <div className="subject-hero-stats">
          <span>
            <strong>{unit.done}</strong> done{unit.extra > 0 && ` + ${unit.extra} extra`}
          </span>
          <span>
            <strong>{pct(accuracy(unit))}</strong> right first time
          </span>
          <span>
            <strong>{wrong.length}</strong> to fix
          </span>
        </div>
        <div className="row gap wrap subject-hero-actions">
          <button className="btn" disabled={!questions.length} onClick={() => practise(quickSet(questions, progress), `Quick 10 · ${subject.short}`)}>
            Quick 10
          </button>
          {firstDone && extrasLeft.length > 0 ? (
            <button className="btn btn-quiet" onClick={() => practise(extraPortion(bank, progress, extrasLeft), `${subject.short} · extra questions`)}>
              {extraLabel(extrasLeft.length)}
            </button>
          ) : (
            <button className="btn btn-quiet" disabled={!untried.length} onClick={() => practise(untried, `${subject.short} · not yet tried`)}>
              All untried ({untried.length})
            </button>
          )}
          <button className="btn btn-quiet" disabled={!wrong.length} onClick={() => practise(wrong, `${subject.short} · my mistakes`)}>
            My mistakes ({wrong.length})
          </button>
          <Link className="btn btn-quiet" to={`/tests?start=unit-${id}`}>
            Timed test
          </Link>
        </div>
      </header>

      <div className="section-head section-plain">
        <h2>Chapters</h2>
        <HeatLegend />
      </div>
      <div className="seg seg-small chapter-order" role="radiogroup" aria-label="Order of the chapters">
        <button role="radio" aria-checked={!byAsked} className={byAsked ? '' : 'is-on'} onClick={() => setByAsked(false)}>
          In order
        </button>
        <button role="radio" aria-checked={byAsked} className={byAsked ? 'is-on' : ''} onClick={() => setByAsked(true)}>
          Most asked first
        </button>
      </div>

      <ul className="topic-list">
        {chapters.map(({ t, all, qs, tally, untried, extrasLeft, tried, correct, correctOfFirst, nowRight, upsc }) => {
          const level = levelOf(qs, progress)
          const written = all.filter((q) => q.kind === 'new' && !isExtra(q)).length
          return (
            <li key={t.id} id={'chapter-' + t.id} className={'topic-card card' + (lit === t.id ? ' is-target' : '')}>
              <div className="topic-top">
                <div className="topic-title">
                  <strong>
                    <Link to={`/chapter/${t.id}`}>
                      <span className="chapter-n">{t.id}</span> {t.name}
                    </Link>
                  </strong>
                  <span className="topic-labels">
                    <span className={'level level-' + level}>{LEVEL_TEXT[level]}</span>
                    {t.added && <span className="tag tag-first">Not in your book</span>}
                  </span>
                </div>
                {upsc > 0 && <YearSpark subject={id} topic={t.id} />}
                <HeatChip subject={id} topic={t.id} />
              </div>
              <div className="topic-progress">
                {tally.total > 0 && (
                  <span className="meter" aria-hidden>
                    <i className="meter-right" style={{ width: `${(correctOfFirst / tally.total) * 100}%` }} />
                    <i className="meter-wrong" style={{ width: `${((tally.done - correctOfFirst) / tally.total) * 100}%` }} />
                  </span>
                )}
                <span className="muted small">
                  {qs.length ? doneText(tally) : 'No questions here yet'}
                  {written > 0 && upsc > 0 && ` · ${upsc} from UPSC, ${written} new`}
                  {tried.length > 0 && ` · first try: ${correct} right, ${tried.length - correct} not`}
                  {tried.length > correct && ` · now ${nowRight} of ${tried.length} right`}
                </span>
              </div>
              <div className="row gap wrap">
                <Link className="btn btn-small" to={`/chapter/${t.id}`} aria-label={`Learn: ${t.name}`}>
                  Learn
                </Link>
                {qs.length > 0 && (
                  // what the button says and no more: first the first round, then the extra questions, then all of them again
                  <button
                    className="btn btn-small btn-quiet"
                    onClick={() => practise(untried.length ? untried : extrasLeft.length ? extraPortion(bank, progress, extrasLeft) : tried, `${t.id} · ${t.name}`)}
                  >
                    {untried.length ? `Practise (${untried.length} untried)` : extrasLeft.length ? extraLabel(extrasLeft.length) : 'Practise again'}
                  </button>
                )}
                {all.length > 0 && (
                  <Link className="btn btn-small btn-quiet" to={bankLink({ subject: id, topic: t.id })}>
                    See all {all.length}
                  </Link>
                )}
              </div>
              <TopicLines chapter={t} asked={new Set(all.map((q) => q.point))} />
            </li>
          )
        })}
      </ul>
    </div>
  )
}
