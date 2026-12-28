import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CompareTable, Points, Traps } from '../components/notes/NoteParts'
import { RecallArea } from '../components/notes/Recall'
import { SubjectBadge } from '../components/Visuals'
import { useBank } from '../lib/bank'
import { chapterLink, chapters, FIRST_POINTS, FIRST_TRAPS, hiddenKeys, lastDayDone, setLastDayDone, type Chapter } from '../lib/notes'
import { useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import type { NoteTable } from '../types'

const best = (c: Chapter) => ({ points: c.notes!.points.slice(0, FIRST_POINTS), traps: c.notes!.traps.slice(0, FIRST_TRAPS), tables: [] as NoteTable[] })

/**
 * What decides most questions, on one page: the first four key points and the first two traps of every chapter,
 * or all the comparison tables. What is on the screen is what is printed.
 */
export default function LastDay() {
  const bank = useBank()
  const progress = useProgress()
  const [params, setParams] = useSearchParams()
  const tables = params.get('show') === 'tables'
  const written = useMemo(() => chapters(bank).filter((c) => c.notes && (tables ? c.notes.tables.length : c.notes.points.length + c.notes.traps.length)), [bank, tables])
  const keys = useMemo(() => written.flatMap((c) => hiddenKeys(tables ? { points: [], traps: [], tables: c.notes!.tables } : best(c))), [written, tables])
  const units = bank.subjects.filter((s) => written.some((c) => c.subject.id === s.id))
  // chapters ticked earlier start closed; ticking one now closes nothing, so that the page does not jump
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set(written.filter((c) => lastDayDone(progress, c.id)).map((c) => c.id)))
  const open = (id: string) => setClosed((was) => new Set([...was].filter((x) => x !== id)))
  const ticked = written.filter((c) => lastDayDone(progress, c.id))
  const show = (t: boolean) => setParams(t ? { show: 'tables' } : {}, { replace: true })

  return (
    <div className={'page page-read last-day' + (tables ? ' is-tables' : '')}>
      <p className="eyebrow">
        <Link to="/learn">Learn</Link>
      </p>
      <h1>{tables ? 'All comparison tables' : 'Last day list'}</h1>
      <p className="lede no-print">
        {tables ? 'Every table of the notes, to look over or to print.' : 'From each chapter the four points and two traps that decide most questions. Read it in the last days, and again on the evening before.'}
      </p>
      {written.length === 0 ? (
        <p className="empty">The notes are not written yet.</p>
      ) : (
        <RecallArea key={tables ? 'tables' : 'points'} keys={keys}>
          <div className="last-day-tools no-print">
            <div className="seg seg-small" role="radiogroup" aria-label="What to show">
              <button role="radio" aria-checked={!tables} className={tables ? '' : 'is-on'} onClick={() => show(false)}>
                Points and traps
              </button>
              <button role="radio" aria-checked={tables} className={tables ? 'is-on' : ''} onClick={() => show(true)}>
                Tables
              </button>
            </div>
            <button className="btn btn-quiet btn-small" onClick={() => window.print()}>
              Print<span className="wide-only">{tables ? ' the tables' : ' this list'}</span>
            </button>
          </div>
          <nav className="unit-jump no-print" aria-label="Units on this page">
            {units.map((s) => (
              <button key={s.id} className="chip chip-soft" onClick={() => document.getElementById('unit-' + s.id)?.scrollIntoView({ block: 'start' })}>
                {s.short}
              </button>
            ))}
          </nav>
          {!tables && (
            <p className="muted small no-print last-day-count" role="status">
              {ticked.length} of {written.length} chapters gone through
              {ticked.length > 0 && (
                <button
                  className="link"
                  onClick={() => {
                    for (const c of ticked) setLastDayDone(c.id, false)
                    setClosed(new Set())
                  }}
                >
                  Clear the ticks
                </button>
              )}
            </p>
          )}

          {units.map((s) => (
            <section key={s.id} style={subjectStyle(s.id)} className="last-day-unit">
              <h2 id={'unit-' + s.id}>
                <SubjectBadge id={s.id} /> {s.name}
              </h2>
              {written
                .filter((c) => c.subject.id === s.id)
                .map((c) => {
                  const done = lastDayDone(progress, c.id)
                  const isClosed = !tables && closed.has(c.id)
                  return (
                    <article key={c.id} className={'last-day-chapter' + (isClosed ? ' is-closed' : '')}>
                      <header>
                        <h3>
                          <Link to={chapterLink(c.id)}>
                            <span className="chapter-n">{c.id}</span> {c.topic.name}
                          </Link>
                        </h3>
                        {isClosed && (
                          <button className="link no-print" onClick={() => open(c.id)}>
                            Show again
                          </button>
                        )}
                      </header>
                      <div className="last-day-body">
                        {tables ? (
                          c.notes!.tables.map((t) => <CompareTable key={t.id} t={t} sources={false} />)
                        ) : (
                          <>
                            <Points points={best(c).points} />
                            <Traps traps={best(c).traps} />
                          </>
                        )}
                      </div>
                      {!tables && (
                        <label className="check-row no-print">
                          <input type="checkbox" checked={done} onChange={(e) => setLastDayDone(c.id, e.target.checked)} />
                          <span>Gone through</span>
                        </label>
                      )}
                    </article>
                  )
                })}
            </section>
          ))}
        </RecallArea>
      )}
    </div>
  )
}
