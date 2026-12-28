import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChangeItem } from '../components/notes/NoteParts'
import { NoteSources, Rich } from '../components/notes/Rich'
import { sourceLabel, useBank } from '../lib/bank'
import { allChanges, pastChanges, placeLink, type PastChange } from '../lib/notes'
import { summarize, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import { usePractice } from '../lib/usePractice'

/** What has changed since a UPSC paper. It gives the answer away, so before the question is answered it takes a tap. */
function PastItem({ c }: { c: PastChange }) {
  const practise = usePractice()
  const answered = summarize(useProgress()).has(c.question.id)
  const { year, number } = c.question
  return (
    <li className="past-change" style={subjectStyle(c.chapter.subject.id)}>
      <h3>
        {year} Q{number} <span className="muted small">{c.chapter.topic.name}</span>
      </h3>
      {answered ? (
        <p>
          <Rich text={c.text} />
        </p>
      ) : (
        <details>
          <summary>Show what changed</summary>
          <p>
            <Rich text={c.text} />
          </p>
        </details>
      )}
      <button className="link" aria-label={`Open UPSC ${year}, question ${number}`} onClick={() => practise([c.question], `${sourceLabel(c.question)} · ${c.chapter.topic.name}`)}>
        Open the question
      </button>
    </li>
  )
}

/** Everything that is no longer as the book has it, newest first, and the past questions a change has touched. */
export default function Changes() {
  const bank = useBank()
  const [params, setParams] = useSearchParams()
  const all = useMemo(() => allChanges(bank), [bank])
  const past = useMemo(() => pastChanges(bank), [bank])
  const units = bank.subjects.filter((s) => all.some((c) => c.chapter.subject.id === s.id))
  const unit = units.some((s) => s.id === params.get('unit')) ? params.get('unit') : null
  const inUnit = (c: { chapter: { subject: { id: string } } }) => !unit || c.chapter.subject.id === unit
  const list = all.filter(inUnit)
  const pastList = past.filter(inUnit)
  const pick = (id: string | null) => setParams(id ? { unit: id } : {}, { replace: true })

  let year = ''
  return (
    <div className="page page-read">
      <p className="eyebrow">
        <Link to="/learn">Learn</Link>
      </p>
      <h1>What changed after the book</h1>
      {all.length + past.length === 0 ? (
        <p className="empty">Nothing is listed yet.</p>
      ) : (
        <>
          <p className="lede">UPSC asks about the law as it stands. Where your book says something else, go by this list.</p>
          {units.length > 1 && (
            <div className="chips is-wrapping" role="group" aria-label="Unit">
              <button className={'chip' + (unit ? '' : ' is-on')} aria-pressed={!unit} onClick={() => pick(null)}>
                All ({all.length})
              </button>
              {units.map((s) => (
                <button key={s.id} className={'chip' + (unit === s.id ? ' is-on' : '')} aria-pressed={unit === s.id} onClick={() => pick(s.id)}>
                  {s.short} ({all.filter((c) => c.chapter.subject.id === s.id).length})
                </button>
              ))}
            </div>
          )}
          <ul className="changes change-log">
            {list.map((c) => {
              const y = c.day === 'future' ? 'Still to come' : c.day ? String(Math.floor(c.day / 10000)) : 'Date not known'
              const head = y !== year
              year = y
              return (
                <li key={c.note.id} className="change" style={subjectStyle(c.chapter.subject.id)}>
                  {head && <h2>{y}</h2>}
                  <ChangeItem g={c.note} />
                  <p className="change-from small">
                    <Link to={placeLink(c.chapter.id, c.note.id)}>
                      {c.chapter.id} {c.chapter.topic.name}
                    </Link>
                  </p>
                  <NoteSources list={[c.note]} />
                </li>
              )
            })}
          </ul>
          {pastList.length > 0 && (
            <section className="past-changes">
              <h2>Past UPSC questions touched by a change</h2>
              <p className="muted">
                UPSC’s key is right for its year; first come those where the answer may be different today. A change gives the answer away, so it stays closed until you have answered the question.
              </p>
              <ul className="changes">
                {pastList.map((c) => (
                  <PastItem key={c.question.id} c={c} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
