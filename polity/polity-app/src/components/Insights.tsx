import { useBank } from '../lib/bank'
import { formatStats, sureCalibration, WHY_ADVICE, WHY_LABEL, whyStats } from '../lib/insights'
import { fmtMarks, MARK } from '../lib/scoring'
import { pct } from '../lib/stats'
import { useProgress } from '../lib/store'

/** Me page: which question formats earn marks and which lose them. */
export function FormatTable() {
  const bank = useBank()
  const progress = useProgress()
  const rows = formatStats(bank, progress).filter((r) => r.answered || r.skipped)
  if (!rows.length) return <p className="muted">No answers yet.</p>
  const losing = rows.filter((r) => r.answered >= 8 && r.net / r.answered < 0)
  return (
    <>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Format</th>
              <th>Done</th>
              <th>Right</th>
              <th>Net each</th>
              <th className="narrow-hide">Skipped</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.format}>
                <th scope="row">{bank.formatById.get(r.format)?.short ?? r.format}</th>
                <td>{r.answered}</td>
                <td>{r.answered ? pct(r.right / r.answered) : '–'}</td>
                <td className={'num-strong' + (r.answered && r.net < 0 ? ' neg' : '')}>{r.answered ? fmtMarks(r.net / r.answered) : '–'}</td>
                <td className="narrow-hide">{r.skipped}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {losing.length > 0 ? (
        <p className="verdict verdict-neutral">
          Your answers to {losing.map((r) => `"${bank.formatById.get(r.format)?.short ?? r.format}"`).join(' and ')} questions lose marks on
          average. In the exam, attempt those only when you can rule out at least one option; otherwise leave them blank.
        </p>
      ) : (
        <p className="muted small">
          “Right” is right on the first try. A right answer is worth {MARK} and a wrong one costs {fmtMarks(MARK / 3)}, so
          “net each” above zero means attempting that format pays.
        </p>
      )}
    </>
  )
}

/** Me page: the reasons the student gives for wrong answers, and how far "Sure" can be trusted. */
export function WhySection() {
  const bank = useBank()
  const progress = useProgress()
  const { rows, tagged, untagged } = whyStats(progress)
  const cal = sureCalibration(bank, progress)
  const top = rows[0]
  return (
    <>
      {cal.sure >= 10 && (
        <p className={'verdict ' + (cal.right / cal.sure >= 0.85 ? 'verdict-good' : 'verdict-neutral')}>
          When you mark an answer <strong>Sure</strong>, you are right {pct(cal.right / cal.sure)} of the time
          {cal.right / cal.sure < 0.85 ? '. That is overconfidence worth fixing: a sure wrong answer costs as much as a guessed one.' : '.'}
        </p>
      )}
      {tagged === 0 ? (
        <p className="muted">
          After a wrong answer, tap why you missed it (didn't know, mixed it up, misread, overthought). Your pattern will
          show here.
        </p>
      ) : (
        <>
          <ul className="bars">
            {rows.map((r) => (
              <li key={r.why} className="bar-row">
                <span className="bar-label">{WHY_LABEL[r.why]}</span>
                <span className="bar-track">
                  <span className="bar-fill" style={{ width: `${(r.count / tagged) * 100}%` }} />
                </span>
                <span className="bar-value">{r.count}</span>
                <span className="bar-detail muted">{pct(r.count / tagged)} of tagged mistakes</span>
              </li>
            ))}
          </ul>
          {top && <p className="verdict verdict-neutral">{WHY_ADVICE[top.why]}</p>}
        </>
      )}
      {untagged > 0 && tagged > 0 && <p className="muted small">{untagged} wrong answers have no reason yet.</p>}
    </>
  )
}
