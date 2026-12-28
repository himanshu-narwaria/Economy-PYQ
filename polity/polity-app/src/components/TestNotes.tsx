import { Link } from 'react-router-dom'
import { dayText } from '../lib/plan'
import { dayNumber } from '../lib/srs'
import { useProgress } from '../lib/store'
import { testTitle, unseenTimedOut } from '../lib/tests'

/** On Today and Tests: a test whose time ran out while the student was away has been scored since. */
export function TimedOutNote() {
  const test = unseenTimedOut(useProgress())
  if (!test) return null
  return (
    <div className="notice timed-out-note" role="note">
      <span>
        <strong>Your {testTitle(test)} ran out of time</strong> on{' '}
        {dayText(dayNumber(test.submittedAt!))} and has been scored with the answers you had given.
      </span>
      <Link className="btn btn-small" to={`/tests/${test.id}/result`}>
        See the result
      </Link>
    </div>
  )
}
