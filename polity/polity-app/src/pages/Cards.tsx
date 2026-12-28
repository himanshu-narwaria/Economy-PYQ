import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { SubjectBadge } from '../components/Visuals'
import { useBank } from '../lib/bank'
import { allCards, CARD_KINDS, CARDS_FOR_STREAK, cardsToday, drillLink, minutes, NEW_PER_DAY, ROUND, tallyCards, todaysCards, type Card, type CardTally, type Drill } from '../lib/cards'
import { dayText } from '../lib/plan'
import { useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import { useToday } from '../lib/useToday'

/** A drill to pick: how many of its cards are known, as words and as a bar. */
function DrillRow({ drill, name, t, unit }: { drill: Drill; name: string; t: CardTally; unit?: string }) {
  return (
    <li style={unit ? subjectStyle(unit) : undefined}>
      <Link to={drillLink(drill)} state={{ back: '/cards' }} className="drill-row">
        <strong>
          {unit && <SubjectBadge id={unit} size={12} />} {name}
        </strong>
        <span className="muted small">
          {t.known} of {t.total} known
          {t.due > 0 && ` · ${t.due} due`}
        </span>
        {t.known > 0 && (
          <span className="meter" aria-hidden>
            <i className="meter-right" style={{ width: `${(t.known / t.total) * 100}%` }} />
          </span>
        )}
      </Link>
    </li>
  )
}

/** Memory cards: what is due today, and drills by kind and by unit. */
export default function Cards() {
  const bank = useBank()
  const progress = useProgress()
  const today = useToday()
  const cards = allCards(bank)
  const { due, fresh } = useMemo(() => todaysCards(bank, progress, today), [bank, progress, today])
  const { done } = cardsToday(progress, today)
  const tally = (keep: (c: Card) => boolean) => tallyCards(cards.filter(keep), progress, today)
  const all = tally(() => true)

  if (!cards.length)
    return (
      <div className="page page-read">
        <h1>Cards</h1>
        <p className="empty">The memory cards are not written yet. They come with the notes of each chapter.</p>
      </div>
    )

  const now = Math.min(ROUND, due.length + fresh.length)
  const newNow = Math.max(0, now - due.length)
  const roundText = newNow === now ? `${now} new ${now === 1 ? 'card' : 'cards'}` : `A round of ${now}${newNow ? `, ${newNow} of them new` : ''}`
  const length = minutes(now)
  // the next day something comes back, when today is done
  const next = Math.min(...cards.map((c) => progress.q[c.id]?.srs?.due ?? Infinity).filter((d) => d > today))
  const nextDay = next === Infinity ? '' : next === today + 1 ? 'tomorrow' : 'on ' + dayText(next)

  return (
    <div className="page page-read cards-page">
      <h1>Cards</h1>
      <section className="card cards-today" aria-label="Today">
        <div>
          <h2>{due.length ? `${due.length} ${due.length === 1 ? 'card is' : 'cards are'} due` : fresh.length ? (done ? 'Nothing is due' : 'Start with new cards') : 'Done for today'}</h2>
          <p className="muted">
            {now > 0
              ? `${roundText}, about ${length} ${length === 1 ? 'minute' : 'minutes'}.`
              : `${fresh.length === 0 && all.known + all.again < all.total ? `${NEW_PER_DAY} new cards a day are enough: each one comes back several times. ` : ''}${nextDay ? `The next ones come back ${nextDay}.` : ''}`}
            {done > 0 && ` ${done} ${done === 1 ? 'card' : 'cards'} today so far.`}
          </p>
        </div>
        {now > 0 && (
          <Link className="btn btn-big" to={drillLink({ kind: 'today' })} state={{ back: '/cards' }}>
            {done > 0 ? 'Another round' : 'Start'}
          </Link>
        )}
      </section>

      <section className="section-plain">
        <div className="section-head">
          <h2>By kind</h2>
          <span className="muted small">
            {all.known} of {all.total} known
          </span>
        </div>
        <ul className="drill-list card">
          {all.again > 0 && <DrillRow drill={{ kind: 'again' }} name="Not yet known" t={{ ...all, total: all.again, known: 0 }} />}
          {CARD_KINDS.map((k) => {
            const t = tally((c) => c.type === k.type)
            return t.total ? <DrillRow key={k.type} drill={{ kind: 'type', type: k.type }} name={k.name} t={t} /> : null
          })}
        </ul>
      </section>

      <section className="section-plain">
        <h2>By unit</h2>
        <ul className="drill-list card">
          {bank.subjects.map((s) => {
            const t = tally((c) => c.chapter.subject.id === s.id)
            return t.total ? <DrillRow key={s.id} drill={{ kind: 'unit', unit: s.id }} name={s.name} t={t} unit={s.id} /> : null
          })}
        </ul>
      </section>

      <p className="muted small cards-how">
        A card you know comes back after 7, 21 and 60 days, one you do not know the next day and then after 3, and never later than the exam. Cards do not count as questions answered, but {CARDS_FOR_STREAK} in a day keep your streak.
      </p>
    </div>
  )
}
