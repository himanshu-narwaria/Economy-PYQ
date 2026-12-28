import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { NoteSources, Rich } from '../components/notes/Rich'
import { focusOn } from '../lib/a11y'
import { useBank, type BankIndex } from '../lib/bank'
import { allCards, answerCard, CARD_KINDS, drillFromParams, kindName, makeRound, missedIn, playRound, undoCard, type Card, type Drill, type RoundAnswer } from '../lib/cards'
import { shortcutBlocked } from '../lib/keys'
import { placeLink } from '../lib/notes'
import { dayText } from '../lib/plan'
import { dayNumber } from '../lib/srs'
import { getProgress, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'

function drillName(bank: BankIndex, d: Drill): string {
  if (d.kind === 'type') return CARD_KINDS.find((k) => k.type === d.type)!.name
  if (d.kind === 'unit') return bank.subjectById.get(d.unit)?.short ?? 'Cards'
  if (d.kind === 'chapter') return bank.chapter(d.chapter)?.topic.name ?? 'Cards'
  return d.kind === 'again' ? 'Not yet known' : "Today's cards"
}

interface Saved {
  key: string
  day: number
  ids: string[]
  answers: RoundAnswer[]
}
const KEY = 'polity-card-round'
/** The round of this tab, so that a reload goes on where it was. One from another day or drill is not used. */
function savedRound(key: string, exists: (id: string) => boolean): Saved | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Saved | null
    if (!s || s.key !== key || s.day !== dayNumber() || !s.ids.length || !s.ids.every(exists)) return null
    return playRound(s.ids, s.answers).id === null ? null : s
  } catch {
    return null
  }
}

/** The buttons change under the finger, so the second tap of a double tap would press what has just appeared there. */
const SETTLE = 400

/** One round of memory cards: the question large, the answer when asked for, then "Not yet" or "Knew it". */
export default function CardRound() {
  const [params] = useSearchParams()
  const key = params.toString()
  return <Round key={key} drill={drillFromParams(params)} name={key} />
}

function Round({ drill, name: key }: { drill: Drill; name: string }) {
  const bank = useBank()
  const progress = useProgress()
  const back = (useLocation().state as { back?: string } | null)?.back ?? '/cards'
  const byId = useMemo(() => new Map(allCards(bank).map((c) => [c.id, c])), [bank])
  const start = (): Saved => ({ key, day: dayNumber(), ids: makeRound(bank, getProgress(), drill), answers: [] })
  const [round, setRound] = useState<Saved>(() => savedRound(key, (id) => byId.has(id)) ?? start())
  const [shown, setShown] = useState(false)
  const now = useRef({ round, shown })
  now.current = { round, shown }
  const view = playRound(round.ids, round.answers)
  const card = view.id ? byId.get(view.id)! : null
  const step = round.answers.length

  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(round))
    } catch {
      /* a reload then starts a new round; the answers are saved all the same */
    }
  }, [round])

  const answer = useCallback((knew: boolean) => {
    const { round: r, shown: s } = now.current
    const id = playRound(r.ids, r.answers).id
    if (!id || !s) return
    // at once, so that a second press in the same moment finds the next card, closed
    now.current = { round: { ...r, answers: [...r.answers, answerCard(id, knew)] }, shown: false }
    setRound(now.current.round)
    setShown(false)
  }, [])
  const undo = () => {
    const last = round.answers[round.answers.length - 1]
    if (!last) return
    undoCard(last)
    setRound({ ...round, answers: round.answers.slice(0, -1) })
    setShown(true)
  }

  // when the buttons last changed
  const changed = useRef(0)
  useLayoutEffect(() => {
    changed.current = performance.now()
  }, [shown, step, round.ids])
  const press = (act: () => void) => () => {
    if (performance.now() - changed.current >= SETTLE) act()
  }

  // focus follows the card: its question, then its answer, then the next question
  const front = useRef<HTMLHeadingElement>(null)
  const reply = useRef<HTMLDivElement>(null)
  useEffect(() => {
    focusOn(shown ? reply.current : front.current)
    if (!shown) window.scrollTo(0, 0)
  }, [shown, step, round.ids])

  const over = !card
  useEffect(() => {
    if (over) return
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || shortcutBlocked(e)) return
      if (!now.current.shown && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        setShown(true)
      } else if (now.current.shown && (e.key === '1' || e.key === '2')) answer(e.key === '2')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [answer, over])

  const title = drillName(bank, drill)
  const bar = (
    <header className="session-bar">
      <Link to={back} className="btn btn-quiet btn-small">
        {over ? 'Close' : 'Exit'}
      </Link>
      <div className="session-title">
        <h1 className="truncate">{title}</h1>
        <span className="muted">
          {view.done} of {view.total} done
        </span>
      </div>
      {step > 0 && !over && (
        <button className="btn btn-quiet btn-small" onClick={undo}>
          Undo
        </button>
      )}
    </header>
  )

  if (!round.ids.length)
    return (
      <div className="page card-round">
        {bar}
        <div className="empty">
          <p>{drill.kind === 'again' ? 'There is no card left that you did not know.' : drill.kind === 'today' ? 'No card is due, and you have met your new cards for today.' : 'There are no cards here yet.'}</p>
          <Link className="btn" to="/cards">
            See all drills
          </Link>
        </div>
      </div>
    )

  if (!card) {
    const missed = missedIn(round.answers).flatMap((id) => byId.get(id) ?? [])
    const more = makeRound(bank, progress, drill)
    return (
      <div className="page card-round">
        {bar}
        <section className="card section round-end">
          <h2 ref={front}>
            {missed.length === 0 ? `You knew all ${view.total}.` : `${view.total - missed.length} of ${view.total} known at once.`}
          </h2>
          <p>
            {missed.length === 0
              ? 'Each comes back later, when it is about to be forgotten.'
              : `${missed.length === 1 ? 'This one comes' : `These ${missed.length} come`} back tomorrow. Read ${missed.length === 1 ? 'it' : 'them'} once more now.`}
          </p>
          {missed.length > 0 && (
            <ul className="round-missed">
              {missed.map((c) => (
                <li key={c.id}>
                  <strong>
                    <Rich text={c.front} />
                  </strong>
                  <span className="card-text">
                    <Rich text={c.back} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="row gap wrap">
            {more.length > 0 && (
              <button
                className="btn"
                onClick={() => {
                  setShown(false)
                  setRound(start())
                }}
              >
                Another round{drill.kind === 'today' ? ` (${more.length})` : ''}
              </button>
            )}
            <Link className={'btn' + (more.length ? ' btn-quiet' : '')} to={back}>
              Done
            </Link>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="page card-round" style={subjectStyle(card.chapter.subject.id)}>
      {bar}
      <div className="progress-track" aria-hidden>
        <div style={{ width: `${(view.done / view.total) * 100}%` }} />
      </div>
      <article className="card flash-card" key={step}>
        <p className="flash-meta muted small">
          {kindName(card.type)}
          {view.repeat && <span className="tag">once more</span>}
        </p>
        <h2 ref={front} tabIndex={-1} className="flash-front">
          <Rich text={card.front} />
        </h2>
        {shown && <Answer card={card} back={reply} />}
      </article>
      <div className="flash-buttons">
        {shown ? (
          <>
            <button className="btn btn-big btn-not-yet" onClick={press(() => answer(false))}>
              Not yet <kbd>1</kbd>
            </button>
            <button className="btn btn-big" onClick={press(() => answer(true))}>
              Knew it <kbd>2</kbd>
            </button>
          </>
        ) : (
          <button className="btn btn-big" onClick={press(() => setShown(true))}>
            Show answer <kbd>space</kbd>
          </button>
        )}
      </div>
    </div>
  )
}

function Answer({ card, back }: { card: Card; back: React.RefObject<HTMLDivElement | null> }) {
  const srs = useProgress().q[card.id]?.srs
  const today = dayNumber()
  return (
    <div className="flash-answer">
      <div ref={back} tabIndex={-1} className="flash-back card-text">
        <Rich text={card.back} />
      </div>
      <p className="flash-more small">
        <Link to={placeLink(card.chapter.id, card.id)}>
          {card.chapter.id} {card.chapter.topic.name}
        </Link>
        {srs && srs.due > today && <span className="muted"> · not due before {dayText(srs.due)}</span>}
      </p>
      <NoteSources list={[card]} />
    </div>
  )
}
