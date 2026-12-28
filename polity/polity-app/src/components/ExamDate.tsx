import { useState } from 'react'
import { dayText } from '../lib/plan'
import { dayNumber, EXAM_DATE, examDay, parseDay } from '../lib/srs'
import { actions, useProgress } from '../lib/store'

const words = (day: number) => dayText(day, { day: 'numeric', month: 'long', year: 'numeric' })

/** Me: the day of the exam. It is saved with a button: a date typed digit by digit passes through many wrong ones. */
export function ExamDate() {
  const { settings } = useProgress()
  const now = settings?.examDate ?? EXAM_DATE
  const [draft, setDraft] = useState(now)
  const [message, setMessage] = useState('')
  const day = parseDay(draft)
  const usual = parseDay(EXAM_DATE)!

  const save = (date: string) => {
    actions.setSettings({ examDate: date })
    setDraft(date)
    const left = parseDay(date)! - dayNumber()
    setMessage(
      left > 0
        ? `Saved: ${words(parseDay(date)!)}, ${left} day${left === 1 ? '' : 's'} from now. Revision is planned to end before it.`
        : `Saved: ${words(parseDay(date)!)}. That day has passed, so there is no countdown.`,
    )
  }

  return (
    <div className="exam-date">
      <label htmlFor="exam-date">Date of Prelims</label>
      <div className="row gap wrap">
        <input id="exam-date" type="date" value={draft} min="2026-01-01" max="2099-12-31" onChange={(e) => (setDraft(e.target.value), setMessage(''))} />
        <button className="btn btn-quiet" disabled={day === undefined || draft === now} onClick={() => save(draft)}>
          Save the date
        </button>
      </div>
      {examDay(settings) !== usual && (
        <button className="link small" onClick={() => save(EXAM_DATE)}>
          Back to UPSC's date for 2027, {words(usual)}
        </button>
      )}
      <p className="muted small" role="status">
        {message || 'Today counts the days to it and the pace you need.'}
      </p>
    </div>
  )
}
