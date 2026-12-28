import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Marks } from '../components/notes/Rich'
import { LearnNext } from '../components/notes/TodayCards'
import { HeatChip, HeatLegend, SubjectBadge } from '../components/Visuals'
import { useBank } from '../lib/bank'
import { cardState } from '../lib/cards'
import { allChanges, chapterLink, chapters, HIT_LABEL, isLearnt, noteWords, openedAt, searchNotes, type Chapter } from '../lib/notes'
import { doneText, tallyOf } from '../lib/stats'
import { useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'

const SHOWN = 30

function ChapterRow({ c, unit }: { c: Chapter; unit?: boolean }) {
  const bank = useBank()
  const progress = useProgress()
  const questions = tallyOf(bank.inTopic(c.subject.id, c.id), progress)
  const cards = c.notes?.cards ?? []
  const known = cards.filter((k) => cardState(progress.q[k.id]) === 'known').length
  const learnt = isLearnt(progress, c.id)
  const opened = openedAt(progress, c.id) !== undefined
  return (
    <li style={subjectStyle(c.subject.id)}>
      <Link to={chapterLink(c.id)} className="learn-row">
        <span className={'learnt-dot' + (learnt ? ' is-learnt' : opened ? ' is-opened' : '')} aria-hidden>
          {learnt ? '✓' : ''}
        </span>
        <span className="learn-row-main">
          <strong>
            <span className="chapter-n">{c.id}</span> {c.topic.name}
          </strong>
          <span className="muted small">
            {[
              unit && c.subject.short,
              learnt ? 'learnt' : opened ? 'opened' : !c.notes && 'notes to come',
              c.topic.added && 'added',
              questions.total > 0 && doneText(questions, 'questions'),
              cards.length > 0 && `${known} of ${cards.length} cards`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
        <HeatChip subject={c.subject.id} topic={c.id} />
      </Link>
    </li>
  )
}

export default function Learn() {
  const bank = useBank()
  const progress = useProgress()
  const [params, setParams] = useSearchParams()
  const saved = params.get('q') ?? ''
  const [text, setText] = useState(saved)
  const byAsked = params.get('order') === 'asked'
  const query = useDeferredValue(text)
  const words = useMemo(() => noteWords(query), [query])
  const hits = useMemo(() => searchNotes(bank, query), [bank, query])
  const [shown, setShown] = useState(SHOWN)

  // the search is kept in the address, so that coming back from a result finds it again
  const write = useRef(setParams)
  write.current = setParams
  const wrote = useRef(saved)
  const timer = useRef(0)
  const keep = () => {
    clearTimeout(timer.current)
    // on the way to another screen already: its address is not ours to change
    if (!/^#\/learn(\?|$)/.test(window.location.hash)) return
    // nothing was typed since the address was written
    if (text.trim() === wrote.current.trim()) return
    wrote.current = text.trim()
    // from the address as it is now: `params` may still be those of the screen before
    const next = new URLSearchParams(window.location.hash.split('?')[1])
    if (text.trim()) next.set('q', text.trim())
    else next.delete('q')
    write.current(next, { replace: true })
  }
  useEffect(() => {
    timer.current = window.setTimeout(keep, 300)
    return () => clearTimeout(timer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])
  // an address changed from elsewhere, such as the Learn tab pressed during a search, is followed
  useEffect(() => {
    if (saved === wrote.current) return
    wrote.current = saved
    setText(saved)
  }, [saved])
  const order = (asked: boolean) => {
    const next = new URLSearchParams(params)
    if (asked) next.set('order', 'asked')
    else next.delete('order')
    setParams(next, { replace: true })
  }

  const all = chapters(bank)
  const written = all.filter((c) => c.notes)
  const learnt = all.filter((c) => isLearnt(progress, c.id)).length
  const changed = useMemo(() => allChanges(bank).length, [bank])
  const asked = (c: Chapter) => bank.topicCount(c.subject.id, c.id)

  return (
    <div className="page learn-page">
      <div className="row between wrap learn-title">
        <h1>Learn</h1>
        {learnt > 0 && (
          <span className="muted">
            {learnt} of {all.length} chapters learnt
          </span>
        )}
      </div>

      <label className="note-search">
        Search the notes
        <input
          type="search"
          placeholder="Article 262, joint sitting, whip"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setShown(SHOWN)
          }}
        />
      </label>

      {words.length > 0 ? (
        <section aria-label="What was found">
          <p className="result-line" role="status">
            <strong>{hits.length}</strong> {hits.length === 1 ? 'place' : 'places'} in the notes
          </p>
          {hits.length > 0 ? (
            <ul className="hits card">
              {hits.slice(0, shown).map((h, i) => (
                <li key={h.kind + h.id + i} style={subjectStyle(h.chapter.subject.id)}>
                  <Link to={h.link} className="hit" onClick={keep}>
                    <span className="hit-kind">
                      {HIT_LABEL[h.kind]} · {h.chapter.id} {h.chapter.topic.name}
                    </span>
                    {h.kind !== 'chapter' && (
                      <strong>
                        <Marks text={h.title} words={words} />
                      </strong>
                    )}
                    {h.line && (
                      <span>
                        <Marks text={h.line} words={words} />
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">
              {words.length > 1 ? 'Nothing in the notes has all of these words. Try fewer, check the spelling, or' : `Nothing found for “${query.trim()}”. Check the spelling, or`}{' '}
              <Link to={'/bank?' + new URLSearchParams({ q: query.trim() })}>search the questions</Link>.
            </p>
          )}
          {hits.length > shown && (
            <button className="btn btn-quiet" onClick={() => setShown(hits.length)}>
              Show all {hits.length}
            </button>
          )}
        </section>
      ) : (
        <>
          <LearnNext />
          <ul className="learn-links">
            {written.length > 0 && (
              <li>
                <Link to="/last-day">
                  <strong>Last day list</strong>
                  <small>The four points and two traps of each chapter that decide most questions</small>
                </Link>
              </li>
            )}
            {changed > 0 && (
              <li>
                <Link to="/changes">
                  <strong>What changed after the book</strong>
                  <small>
                    {changed} {changed === 1 ? 'change' : 'changes'}, newest first
                  </small>
                </Link>
              </li>
            )}
          </ul>

          <div className="section-head learn-order">
            <div className="seg seg-small" role="radiogroup" aria-label="Order of the chapters">
              <button role="radio" aria-checked={!byAsked} className={byAsked ? '' : 'is-on'} onClick={() => order(false)}>
                By unit
              </button>
              <button role="radio" aria-checked={byAsked} className={byAsked ? 'is-on' : ''} onClick={() => order(true)}>
                Most asked first
              </button>
            </div>
            <span className="wide-only">
              <HeatLegend />
            </span>
          </div>

          {byAsked ? (
            <ul className="learn-list card">
              {[...all]
                .sort((a, b) => asked(b) - asked(a))
                .map((c) => (
                  <ChapterRow key={c.id} c={c} unit />
                ))}
            </ul>
          ) : (
            bank.subjects.map((s) => (
              <section key={s.id} className="learn-unit" style={subjectStyle(s.id)}>
                <h2>
                  <SubjectBadge id={s.id} /> {s.id}. {s.name}
                </h2>
                <ul className="learn-list card">
                  {all
                    .filter((c) => c.subject.id === s.id)
                    .map((c) => (
                      <ChapterRow key={c.id} c={c} />
                    ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
    </div>
  )
}
