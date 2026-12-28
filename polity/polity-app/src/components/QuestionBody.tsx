import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { QUESTION_HEADING, useQuestionFocus } from '../lib/a11y'
import { sourceLabel, useBank } from '../lib/bank'
import { splitStem } from '../lib/statements'
import { CHOICES, type Choice, type Question } from '../types'
import { Markdown } from './Markdown'
import { HeatChip, SubjectChip } from './Visuals'

interface Props {
  q: Question
  selected: Choice | null
  /** when set, the correct answer and the chosen one are marked */
  revealed?: boolean
  onSelect?: (c: Choice) => void
  /** recall mode: keep the options out of sight until asked for */
  hideOptions?: boolean
  onShowOptions?: () => void
  /** options the student's statement marks rule out: shown struck through, still clickable */
  ruledOut?: Set<Choice>
  /** the statement judge: in the place of the question's statements, or below the question if they cannot be cut out */
  between?: ReactNode
  /**
   * What a screen reader hears when this question comes up, e.g. "Question 3 of 20". It is a heading
   * that is not shown; pass null when the screen has its own visible heading marked with QUESTION_HEADING.
   */
  heading?: string | null
}

export function QuestionMeta({ q }: { q: Question }) {
  const bank = useBank()
  return (
    <div className="q-meta">
      {q.kind === 'upsc' ? <span className="year-chip">{sourceLabel(q)}</span> : <span className="options-badge">New question, not from UPSC</span>}
      <Link to={`/unit/${q.subject}`} className="chip-link">
        <SubjectChip id={q.subject} />
      </Link>
      <Link to={`/chapter/${q.topic}`} className="q-topic chapter-link">
        {q.topic} · {bank.topicName(q.subject, q.topic)}
      </Link>
      <HeatChip subject={q.subject} topic={q.topic} />
    </div>
  )
}

export function QuestionBody({ q, selected, revealed, onSelect, hideOptions, onShowOptions, ruledOut, between, heading = 'Question' }: Props) {
  const scorable = q.answer !== null && q.answerStatus !== 'dropped'
  const body = useRef<HTMLDivElement>(null)
  const group = useRef<HTMLDivElement>(null)
  useQuestionFocus(body, q.id, !!revealed)

  const radio = (c: Choice) => group.current?.querySelector<HTMLElement>(`[data-choice="${c}"]`)
  // The options are one stop in the Tab order (the chosen one, or the first). Inside the group the arrow
  // keys move to the next option and choose it, as in any group of radio buttons; Home and End jump to the ends.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!onSelect || e.altKey || e.ctrlKey || e.metaKey) return
    const from = (e.target as HTMLElement).closest<HTMLElement>('[data-choice]')?.dataset.choice as Choice | undefined
    if (!from) return
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0
    if (!step && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const n = CHOICES.length
    const next = e.key === 'Home' ? CHOICES[0] : e.key === 'End' ? CHOICES[n - 1] : CHOICES[(CHOICES.indexOf(from) + step + n) % n]
    if (next !== selected) onSelect(next)
    radio(next)?.focus()
  }
  // an option chosen with its letter key while another option has focus: focus follows the choice
  useEffect(() => {
    const g = group.current
    const active = document.activeElement as HTMLElement | null
    if (!g || !selected || revealed || !active || !g.contains(active)) return
    if (active.dataset.choice !== selected) radio(selected)?.focus()
  }, [selected, revealed])
  const tabStop = selected ?? CHOICES[0]
  const parts = between ? splitStem(q) : null
  // "Show options" pressed from the keyboard: the button goes away, so focus moves on to the options
  const shownByKey = useRef(false)
  useEffect(() => {
    if (!hideOptions && shownByKey.current) radio(tabStop)?.focus()
    shownByKey.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hideOptions])

  return (
    <div className="q-body" ref={body}>
      {heading !== null && (
        <h2 className="sr-only" tabIndex={-1} {...QUESTION_HEADING}>
          {heading}
        </h2>
      )}
      {parts ? (
        <>
          <Markdown className="q-stem" text={parts.before} />
          {between}
          {parts.after && <Markdown className="q-stem" text={parts.after} />}
        </>
      ) : (
        <>
          <Markdown className="q-stem" text={q.stem} />
          {between}
        </>
      )}
      {hideOptions ? (
        <div className="recall-gate">
          <p>
            <strong>Recall first.</strong> Decide your answer in your head, then look at the options.
          </p>
          <button
            className="btn"
            onClick={(e) => {
              shownByKey.current = e.detail === 0
              onShowOptions?.()
            }}
          >
            Show options
          </button>
        </div>
      ) : (
        <div className="options" role="radiogroup" aria-label="Options" ref={group} onKeyDown={onKeyDown}>
          {CHOICES.map((c) => {
            let state = ''
            if (revealed) {
              if (scorable && (c === q.answer || q.alsoAccepted?.includes(c))) state = 'is-correct'
              else if (c === selected) state = scorable ? 'is-wrong' : 'is-selected'
            } else if (c === selected) state = 'is-selected'
            const out = !revealed && !!ruledOut?.has(c)
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={c === selected}
                data-choice={c}
                tabIndex={c === tabStop ? 0 : -1}
                className={'option ' + state + (out ? ' is-out' : '')}
                aria-description={out ? 'ruled out by your statement marks' : undefined}
                disabled={!onSelect}
                onClick={(e) => {
                  onSelect?.(c)
                  // A mouse click or tap must not leave focus inside the group: the arrow keys would then
                  // change the answer instead of the question. A key press on the option keeps focus here.
                  if (e.detail > 0) e.currentTarget.blur()
                }}
              >
                <span className="option-key">{c}</span>
                <Markdown inline text={q.options[c]} />
                {revealed && state === 'is-correct' && <span className="option-tag">{c === selected ? 'Your answer · correct' : 'Correct'}</span>}
                {revealed && state === 'is-wrong' && <span className="option-tag">Your answer</span>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
