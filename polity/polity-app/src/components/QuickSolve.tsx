import { useBank } from '../lib/bank'
import type { Question } from '../types'
import { Markdown } from './Markdown'

/** "+0.67" alone says nothing to a beginner, who knows 0.67 as what a wrong answer costs. */
const inMarks = (text: string) =>
  text
    .replace(/(worth )\+(\d\.\d\d)(?: on average)?/g, '$1+$2 marks on average')
    .replace(/[,:]? \+(\d\.\d\d)(?! marks)(?: on average)?/g, ' (worth +$1 marks on average)')

/**
 * The Quick solve card: the fastest sound route to the answer, shown after
 * answering, below the explanation. The explanation teaches the topic; this teaches the route. Never shown
 * before an answer is locked in (only the answer panel renders it).
 */
export function QuickSolveCard({ q }: { q: Question }) {
  const bank = useBank()
  const card = q.quick
  if (!card) return null
  const moves = card.moves.map((id) => bank.bank.solveMoves.find((m) => m.id === id)).filter((m) => !!m)
  const headId = `qs-head-${q.id}`
  return (
    <section className="quick-solve" aria-labelledby={headId}>
      <h3 id={headId}>
        Quick solve <span className="tag">AI-written, checked by a second AI. Not an official method.</span>
      </h3>
      <p className="qs-start">
        <strong>Start with:</strong> <Markdown inline text={card.start} />
      </p>
      <ul className="qs-steps">
        {card.steps.map((s, i) => (
          <li key={i}>
            <Markdown inline text={s} />
          </li>
        ))}
      </ul>
      <p>
        <strong>You need to know:</strong> <Markdown inline text={card.needs} />
      </p>
      {card.watch && (
        <p>
          <strong>Watch for:</strong> <Markdown inline text={card.watch} />
        </p>
      )}
      {card.unsure && (
        <p>
          <strong>If you are not sure:</strong> <Markdown inline text={inMarks(card.unsure)} />
        </p>
      )}
      <div className="qs-moves">
        {moves.map((m) => (
          <details key={m.id} className="qs-move">
            <summary>
              <span>
                <span className="muted">Method:</span> {m.name}
              </span>
            </summary>
            <p>{m.how}</p>
            <p className="muted">When it fails: {m.fails}</p>
          </details>
        ))}
      </div>
    </section>
  )
}
