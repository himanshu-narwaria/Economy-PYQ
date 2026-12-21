import { useEffect, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { HeatChip, HeatLegend, Ring, SubjectBadge, YearSpark } from '../components/Visuals'
import { newestFirst, useBank } from '../lib/bank'
import { bankLink } from '../lib/filters'
import { isScorable } from '../lib/scoring'
import { accuracy, pct } from '../lib/stats'
import { summarize, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import { quickSet } from '../lib/today'
import { usePractice } from '../lib/usePractice'
import type { Topic } from '../types'

type Level = 'new' | 'learning' | 'shaky' | 'recovering' | 'strong'
const LEVEL_TEXT: Record<Level, string> = {
  new: 'Not started',
  learning: 'In progress',
  shaky: 'Needs work',
  recovering: 'Recovering',
  strong: 'Strong',
}

/**
 * A plain-words label for where you stand on a chapter. First tries decide whether it needs work; a chapter
 * that needed work but whose questions are now mostly put right (latest answer right) shows as
 * recovering, so revision visibly pays off instead of the label staying "Needs work" for good.
 */
function levelOf(total: number, attempted: number, correct: number, nowRight: number): Level {
  if (!attempted) return 'new'
  const acc = correct / attempted
  if (attempted >= Math.min(4, total) && acc < 0.5) return nowRight / attempted >= 0.8 ? 'recovering' : 'shaky'
  if (attempted / total >= 0.7 && acc >= 0.7) return 'strong'
  return 'learning'
}

/** The lines of the book's index under a chapter: what the chapter covers, so nothing in the book is out of sight. */
function BookPoints({ chapter }: { chapter: Topic }) {
  return (
    <details className="sources book-points">
      <summary>In the book: {chapter.points.length} topics</summary>
      <ul>
        {chapter.points.map((p) => (
          <li key={p.id}>
            <span className="muted">{p.id}</span> {p.title}
          </li>
        ))}
      </ul>
    </details>
  )
}

export default function Pillar() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const bank = useBank()
  const progress = useProgress()
  const practise = usePractice()
  const [byAsked, setByAsked] = useState(false)
  const subject = bank.subjectById.get(id)
  const summary = summarize(progress)

  // a link to one chapter (from Today) opens the page at that chapter
  const target = params.get('chapter')
  useEffect(() => {
    if (target) document.getElementById('chapter-' + target)?.scrollIntoView({ block: 'center' })
  }, [target, id])

  if (!subject) return <Navigate to="/" replace />

  const questions = bank.questions.filter((q) => q.subject === id && isScorable(q))
  const done = questions.filter((q) => summary.has(q.id))
  // accuracy is judged on first tries; 'to fix' is whatever is still wrong now
  const right = done.filter((q) => summary.get(q.id)!.firstCorrect)
  const wrong = done.filter((q) => summary.get(q.id)!.status === 'wrong')
  const fresh = questions.filter((q) => !summary.has(q.id)).sort(newestFirst)
  const acc = accuracy({ attempted: done.length, correct: right.length })

  const chapters = subject.topics.map((t) => {
    const all = bank.inTopic(id, t.id)
    const qs = all.filter(isScorable)
    const att = qs.filter((q) => summary.has(q.id))
    return {
      t,
      all,
      qs,
      untried: qs.filter((q) => !summary.has(q.id)).sort(newestFirst),
      tried: [...att].sort(newestFirst),
      attempted: att.length,
      correct: att.filter((q) => summary.get(q.id)!.firstCorrect).length,
      nowRight: att.filter((q) => summary.get(q.id)!.status === 'correct').length,
      upsc: bank.topicCount(id, t.id),
    }
  })
  if (byAsked) chapters.sort((a, b) => b.upsc - a.upsc)

  return (
    <div className="page subject-page" style={subjectStyle(id)}>
      <p className="eyebrow">
        <Link to="/">Today</Link> · Pillar {subject.id}
      </p>
      <header className="subject-hero card">
        <div className="subject-hero-main">
          <h1>
            <SubjectBadge id={id} size={16} /> {subject.name}
          </h1>
          <p className="muted">
            {subject.topics.length} chapters · {questions.length} questions
          </p>
        </div>
        <Ring value={questions.length ? done.length / questions.length : 0} size={84} stroke={8} label="Covered">
          <strong>{Math.round((done.length / Math.max(questions.length, 1)) * 100)}%</strong>
          <small>covered</small>
        </Ring>
        <div className="subject-hero-stats">
          <span>
            <strong>{done.length}</strong> done
          </span>
          <span>
            <strong>{pct(acc)}</strong> right first time
          </span>
          <span>
            <strong>{wrong.length}</strong> to fix
          </span>
        </div>
        <div className="row gap wrap subject-hero-actions">
          <button className="btn" disabled={!questions.length} onClick={() => practise(quickSet(questions, progress), `Quick 10 · ${subject.short}`)}>
            Quick 10
          </button>
          <button className="btn btn-quiet" disabled={!fresh.length} onClick={() => practise(fresh, `${subject.short} · not yet tried`)}>
            All untried ({fresh.length})
          </button>
          <button className="btn btn-quiet" disabled={!wrong.length} onClick={() => practise(wrong, `${subject.short} · my mistakes`)}>
            My mistakes ({wrong.length})
          </button>
        </div>
      </header>

      <div className="section-head section-plain">
        <h2>Chapters</h2>
        <HeatLegend />
      </div>
      <div className="seg seg-small chapter-order" role="radiogroup" aria-label="Order of the chapters">
        <button role="radio" aria-checked={!byAsked} className={byAsked ? '' : 'is-on'} onClick={() => setByAsked(false)}>
          Book order
        </button>
        <button role="radio" aria-checked={byAsked} className={byAsked ? 'is-on' : ''} onClick={() => setByAsked(true)}>
          Most asked first
        </button>
      </div>

      <ul className="topic-list">
        {chapters.map(({ t, all, qs, untried, tried, attempted, correct, nowRight, upsc }) => {
          const level = levelOf(qs.length, attempted, correct, nowRight)
          const written = all.length - upsc
          return (
            <li key={t.id} id={'chapter-' + t.id} className={'topic-card card' + (target === t.id ? ' is-target' : '')}>
              <div className="topic-top">
                <div className="topic-title">
                  <strong>
                    <span className="chapter-n">{t.id}</span> {t.name}
                  </strong>
                  {qs.length > 0 && <span className={'level level-' + level}>{LEVEL_TEXT[level]}</span>}
                </div>
                {upsc > 0 && <YearSpark subject={id} topic={t.id} />}
                <HeatChip subject={id} topic={t.id} />
              </div>
              {qs.length > 0 ? (
                <>
                  <div className="topic-progress">
                    <span className="meter" aria-hidden>
                      <i className="meter-right" style={{ width: `${(correct / qs.length) * 100}%` }} />
                      <i className="meter-wrong" style={{ width: `${((attempted - correct) / qs.length) * 100}%` }} />
                    </span>
                    <span className="muted small">
                      {attempted} of {qs.length} done
                      {written > 0 && upsc > 0 && ` · ${upsc} from UPSC, ${written} new`}
                      {attempted > 0 && ` · first try: ${correct} right, ${attempted - correct} wrong`}
                      {attempted > correct && ` · now ${nowRight} of ${attempted} right`}
                    </span>
                  </div>
                  <div className="row gap wrap">
                    <button className="btn btn-small" onClick={() => practise([...untried, ...tried], `${t.id} · ${t.name}`)}>
                      {untried.length ? `Practise (${untried.length} untried)` : 'Practise again'}
                    </button>
                    <Link className="btn btn-small btn-quiet" to={bankLink({ subject: id, topic: t.id })}>
                      See all {all.length}
                    </Link>
                  </div>
                </>
              ) : (
                <p className="muted small chapter-empty">
                  UPSC has not asked from this chapter since {bank.yearsAsc[0]}. Its practice questions are still being written.
                </p>
              )}
              <BookPoints chapter={t} />
            </li>
          )
        })}
      </ul>
    </div>
  )
}
