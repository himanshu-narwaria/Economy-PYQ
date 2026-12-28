import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useBank } from '../../lib/bank'
import { cardsToday, drillLink, minutes, todaysCards } from '../../lib/cards'
import { chapterLink, chapters, lastDayDone, nextToLearn } from '../../lib/notes'
import { examDay, SWEEP_DAYS } from '../../lib/srs'
import { useProgress } from '../../lib/store'
import { subjectStyle } from '../../lib/subjects'
import { useToday } from '../../lib/useToday'

/** Three rows for Today and Learn. Each draws nothing when it has nothing to offer. */

const some = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** "12 cards due, 3 minutes": opens the round straight away. */
export function CardsDue() {
  const bank = useBank()
  const progress = useProgress()
  const today = useToday()
  const { due, fresh } = useMemo(() => todaysCards(bank, progress, today), [bank, progress, today])
  const { done } = cardsToday(progress, today)
  if (!due.length && !fresh.length) return null
  // after a round, more new cards are an offer and not a duty
  if (!due.length && done > 0) return null
  const n = due.length || fresh.length
  return (
    <Link to={drillLink({ kind: 'today' })} state={{ back: '/' }} className="today-row card">
      <span className="today-row-main">
        <strong>{due.length ? `${some(due.length, 'card')} due` : `${some(fresh.length, 'new card')}`}</strong>
        <small>
          {some(minutes(n), 'minute')}
          {due.length ? ', to keep what you know' : ' for Articles, cases and numbers'}
          {done > 0 && ` · ${done} done today`}
        </small>
      </span>
      <span className="today-row-go">Start →</span>
    </Link>
  )
}

/** The next chapter to learn: the one asked most that is not ticked as learnt. */
export function LearnNext() {
  const bank = useBank()
  const progress = useProgress()
  const next = nextToLearn(bank, progress)
  if (!next) return null
  const { chapter: c, asked, opened, learnt, total } = next
  return (
    <Link to={chapterLink(c.id)} className="today-row card is-learn" style={subjectStyle(c.subject.id)}>
      <span className="today-row-main">
        <strong>
          {opened ? 'Go on learning' : 'Learn next'}: {c.topic.name}
        </strong>
        <small>
          Chapter {c.id}
          {asked > 0 && ` · asked ${asked} ${asked === 1 ? 'time' : 'times'} since ${bank.yearsAsc[0]}`}
          {learnt > 0 && ` · ${learnt} of ${total} learnt`}
        </small>
      </span>
      <span className="today-row-go">{opened ? 'Open →' : 'Learn →'}</span>
    </Link>
  )
}

/** The "Last day" list, offered in the last three weeks before the exam. */
export function LastDayOffer() {
  const bank = useBank()
  const progress = useProgress()
  const today = useToday()
  const exam = examDay(progress.settings)
  const written = chapters(bank).filter((c) => c.notes)
  if (exam === undefined || today > exam || exam - today > SWEEP_DAYS || !written.length) return null
  const done = written.filter((c) => lastDayDone(progress, c.id)).length
  return (
    <Link to="/last-day" className="today-row card">
      <span className="today-row-main">
        <strong>Last day list</strong>
        <small>{done ? `${done} of ${written.length} chapters gone through` : `What decides most questions, ${some(written.length, 'chapter')} on one page`}</small>
      </span>
      <span className="today-row-go">Open →</span>
    </Link>
  )
}
