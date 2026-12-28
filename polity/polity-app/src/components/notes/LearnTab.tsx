import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { cardState, drillLink, kindName } from '../../lib/cards'
import { FIRST_POINTS, hiddenKeys, isLearnt, setLearnt, type Chapter } from '../../lib/notes'
import { useProgress } from '../../lib/store'
import { quickSet } from '../../lib/today'
import { usePractice } from '../../lib/usePractice'
import type { ChapterNotes, IndexPoint, NotePoint, Question } from '../../types'
import { ChangeItem, CompareTable, place, Points, Traps, wordsFor, type Found } from './NoteParts'
import { RecallArea } from './Recall'
import { Marks, NoteSources, Rich } from './Rich'

/** The key points under the topics they are on: topics as in the book, points in the order of their value. */
function groupPoints(points: NotePoint[], topics: IndexPoint[]): { topic: IndexPoint; points: NotePoint[] }[] {
  return topics.map((topic) => ({ topic, points: points.filter((p) => p.point === topic.id) })).filter((g) => g.points.length)
}

interface Part {
  id: string
  name: string
  sub?: { id: string; name: string }[]
}

/** The parts of the page, to jump to. */
function Contents({ parts }: { parts: Part[] }) {
  const go = (id: string) => {
    const el = document.getElementById(id)
    if (!el) return
    el.scrollIntoView({ block: 'start' })
    el.tabIndex = -1
    el.focus({ preventScroll: true })
  }
  const jump = (p: Part) => (
    <button type="button" onClick={() => go(p.id)}>
      {p.name}
    </button>
  )
  return (
    <ul>
      {parts.map((p) => (
        <li key={p.id}>
          {jump(p)}
          {p.sub && (
            <ul>
              {p.sub.map((s) => (
                <li key={s.id}>{jump(s)}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  )
}

const longDay = (iso: string) => new Date(iso + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

export function LearnTab({ chapter, notes, questions, found }: { chapter: Chapter; notes: ChapterNotes; questions: Question[]; found: Found | null }) {
  const progress = useProgress()
  const practise = usePractice()
  const keys = useMemo(() => hiddenKeys(notes), [notes])

  // the file is in order of value: what decides most questions first, then the rest by topic
  const first = notes.points.slice(0, FIRST_POINTS)
  const groups = groupPoints(notes.points.slice(FIRST_POINTS), chapter.topic.points)
  const learnt = isLearnt(progress, chapter.id)
  const ten = Math.min(10, questions.length)
  const parts: Part[] = [
    ...(first.length ? [{ id: 'part-first', name: 'Know these first' }] : []),
    ...(groups.length ? [{ id: 'part-points', name: 'More key points', sub: groups.map((g) => ({ id: 'points-' + g.topic.id, name: g.topic.title })) }] : []),
    ...(notes.tables.length ? [{ id: 'part-tables', name: 'Compare', sub: notes.tables.map((t) => ({ id: t.id, name: t.title })) }] : []),
    ...(notes.traps.length ? [{ id: 'part-traps', name: 'Traps' }] : []),
    ...(notes.changes.length ? [{ id: 'part-changes', name: 'What changed after the book' }] : []),
    ...(notes.cards.length ? [{ id: 'part-cards', name: 'Cards' }] : []),
  ]

  return (
    <div className="learn">
      <div className="learn-main">
        <section className="learn-intro">
          <h2>What it is about</h2>
          <p className="learn-about">
            <Rich text={notes.about} />
          </p>
          <h2>How UPSC asks it</h2>
          <p>
            <Rich text={notes.howAsked} />
          </p>
        </section>

        <details className="contents-small">
          <summary>On this page</summary>
          <Contents parts={parts} />
        </details>

        <RecallArea keys={keys} plain={!!found}>
          {first.length > 0 && (
            <section>
              <h2 id="part-first">Know these first</h2>
              <Points points={first} topics={chapter.topic.points} found={found} />
              <NoteSources list={first} />
            </section>
          )}

          {groups.length > 0 && (
            <section>
              <h2 id="part-points">More key points</h2>
              {groups.map(({ topic, points }) => (
                <section key={topic.id} className="point-group">
                  <h3 id={'points-' + topic.id}>
                    {topic.title}
                    {topic.added && !chapter.topic.added && <span className="tag">Added</span>}
                  </h3>
                  <Points points={points} found={found} />
                  <NoteSources list={points} />
                </section>
              ))}
            </section>
          )}

          {notes.tables.length > 0 && (
            <section>
              <h2 id="part-tables">Compare</h2>
              {notes.tables.map((t) => (
                <CompareTable key={t.id} t={t} found={found} />
              ))}
            </section>
          )}

          {notes.traps.length > 0 && (
            <section>
              <h2 id="part-traps">Traps</h2>
              <Traps traps={notes.traps} found={found} />
              <NoteSources list={notes.traps} />
            </section>
          )}
        </RecallArea>

        {notes.changes.length > 0 && (
          <section>
            <h2 id="part-changes">What changed after the book</h2>
            <ul className="changes">
              {notes.changes.map((g) => (
                <li key={g.id} {...place(g.id, found, 'change')}>
                  <ChangeItem g={g} found={found} />
                  <NoteSources list={[g]} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {notes.cards.length > 0 && (
          <section className="chapter-cards">
            <h2 id="part-cards">Cards</h2>
            <details className="card-list" open={notes.cards.some((c) => c.id === found?.id) || undefined}>
              <summary>See {notes.cards.length === 1 ? 'the card' : `all ${notes.cards.length} cards`} with the answers</summary>
              <ul>
                {notes.cards.map((c) => {
                  const state = cardState(progress.q[c.id])
                  return (
                    <li key={c.id} {...place(c.id, found)}>
                      <p className="card-list-front">
                        <Marks text={c.front.replace(/\*\*/g, '')} words={wordsFor(c.id, found)} />
                      </p>
                      <p className="card-list-back">
                        <Rich text={c.back} words={wordsFor(c.id, found)} />
                      </p>
                      <p className="muted small">
                        {kindName(c.type)}
                        {state === 'known' ? ' · known' : state === 'again' ? ' · not yet known' : ''}
                      </p>
                    </li>
                  )
                })}
              </ul>
            </details>
          </section>
        )}

        <section className="next-steps" aria-label="Next step">
          <label className="check-row learnt-tick">
            <input type="checkbox" checked={learnt} onChange={(e) => setLearnt(chapter.id, e.target.checked)} />
            <strong>I have learnt this chapter</strong>
          </label>
          <div className="row gap wrap">
            {ten > 0 && (
              <button className="btn" onClick={() => practise(quickSet(questions, progress), `${ten} questions · ${chapter.topic.name}`)}>
                Now practise {ten} question{ten === 1 ? '' : 's'}
              </button>
            )}
            {notes.cards.length > 0 && (
              <Link className="btn btn-quiet" to={drillLink({ kind: 'chapter', chapter: chapter.id })} state={{ back: `/chapter/${chapter.id}` }}>
                Go through its {notes.cards.length} card{notes.cards.length === 1 ? '' : 's'}
              </Link>
            )}
            <button className="link print-link" onClick={() => window.print()}>
              Print these notes
            </button>
          </div>
          <p className="muted small">Study notes written by an AI and checked by a second AI against the sources named. Facts as on {longDay(notes.asOf)}.</p>
        </section>
      </div>

      <aside className="contents-side" aria-label="On this page">
        <p className="eyebrow">On this page</p>
        <Contents parts={parts} />
      </aside>
    </div>
  )
}
