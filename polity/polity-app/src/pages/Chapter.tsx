import { useEffect, useMemo } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { LearnTab } from '../components/notes/LearnTab'
import type { Found } from '../components/notes/NoteParts'
import { HeatChip } from '../components/Visuals'
import { focusOn } from '../lib/a11y'
import { isExtra, newestFirst, useBank } from '../lib/bank'
import { allCards, tallyCards } from '../lib/cards'
import { bankLink } from '../lib/filters'
import { chapterById, chapterLink, chapters, isLearnt, markOpened, noteWords, type Chapter } from '../lib/notes'
import { isScorable } from '../lib/scoring'
import { doneText, tallyOf } from '../lib/stats'
import { getProgress, summarize, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import { EXTRA_PORTION, extraPortion, quickSet } from '../lib/today'
import { usePractice } from '../lib/usePractice'
import { useToday } from '../lib/useToday'
import type { Question } from '../types'

type Tab = 'learn' | 'topics' | 'questions'
const TABS: [Tab, string][] = [
  ['learn', 'Learn'],
  ['topics', 'Topics'],
  ['questions', 'Questions'],
]

/** UPSC's questions per year, with the numbers written out. */
function YearBars({ chapter }: { chapter: Chapter }) {
  const bank = useBank()
  const values = bank.topicByYear(chapter.subject.id, chapter.id)
  const max = Math.max(1, ...values)
  if (!values.some(Boolean)) return null
  return (
    <div className="year-bars" role="img" aria-label={'UPSC questions per year. ' + bank.yearsAsc.map((y, i) => `${y}: ${values[i]}`).join(', ')}>
      {values.map((v, i) => (
        <span key={bank.yearsAsc[i]} aria-hidden>
          <b>{v || ''}</b>
          <i className={v ? '' : 'is-zero'} style={{ height: v ? Math.max(4, Math.round((v / max) * 34)) : 2 }} />
          <small>{String(bank.yearsAsc[i]).slice(2)}</small>
        </span>
      ))}
    </div>
  )
}

/** Where a set of questions stands: how many are done, right now, wrong now, and not tried yet (extra ones apart). */
function useStanding(questions: Question[]) {
  const progress = useProgress()
  const summary = summarize(progress)
  const list = questions.filter(isScorable)
  const done = list.filter((q) => summary.has(q.id))
  const untried = list.filter((q) => !summary.has(q.id)).sort(newestFirst)
  return {
    all: list,
    done,
    tally: tallyOf(list, progress),
    untried: untried.filter((q) => !isExtra(q)),
    extra: untried.filter(isExtra),
    wrong: done.filter((q) => summary.get(q.id)!.status === 'wrong').sort(newestFirst),
    right: done.filter((q) => summary.get(q.id)!.status === 'correct'),
    rightFirst: done.filter((q) => summary.get(q.id)!.firstCorrect),
  }
}

function TopicRow({ chapter, id, found }: { chapter: Chapter; id: string; found: boolean }) {
  const bank = useBank()
  const practise = usePractice()
  const topic = chapter.topic.points.find((t) => t.id === id)!
  const questions = bank.inTopic(chapter.subject.id, chapter.id).filter((q) => q.point === id)
  const s = useStanding(questions)
  const upsc = questions.filter((q) => q.kind === 'upsc').length
  const extra = questions.filter(isExtra).length
  const written = questions.length - upsc - extra
  return (
    <li id={'topic-' + id} className={'topic-row' + (found ? ' is-found' : '')}>
      <div className="topic-row-main">
        <strong>{topic.title}</strong>
        <span className="muted small">
          {topic.added || topic.page === null ? (
            <span className="tag tag-first" title={topic.from ? `Why it is here: ${topic.from}` : undefined}>
              Added
            </span>
          ) : (
            <>Book, page {topic.page}</>
          )}
          {questions.length > 0 ? (
            <>
              {' · '}
              {[upsc ? `${upsc} from UPSC` : '', written ? `${written} new` : '', extra ? `${extra} extra` : ''].filter(Boolean).join(', ')}
              {s.done.length > 0 && ` · ${s.done.length} tried, ${s.right.length} right`}
            </>
          ) : (
            ' · no question, read the notes'
          )}
        </span>
      </div>
      {s.all.length > 0 && (
        <button className="btn btn-small btn-quiet" aria-label={`Practise ${topic.title}`} onClick={() => practise([...s.untried, ...s.extra, ...s.wrong, ...s.right.sort(newestFirst)], topic.title)}>
          Practise {s.all.length}
        </button>
      )}
    </li>
  )
}

function TopicsTab({ chapter, found }: { chapter: Chapter; found: string | null }) {
  const added = chapter.topic.points.filter((t) => t.added).length
  const all = chapter.topic.points.length
  return (
    <section>
      <h2 className="sr-only">Topics</h2>
      <p className="muted">
        {all} topics
        {added === all ? ', none of them in the book' : added > 0 ? `, ${added} of them added because the book leaves ${added === 1 ? 'it' : 'them'} out` : ', all in the book'}.
      </p>
      <ul className="topic-rows card">
        {chapter.topic.points.map((t) => (
          <TopicRow key={t.id} chapter={chapter} id={t.id} found={found === 'topic-' + t.id} />
        ))}
      </ul>
    </section>
  )
}

function QuestionsTab({ chapter, questions }: { chapter: Chapter; questions: Question[] }) {
  const bank = useBank()
  const progress = useProgress()
  const practise = usePractice()
  const s = useStanding(questions)
  const upsc = s.all.filter((q) => q.kind === 'upsc').sort(newestFirst)
  const name = chapter.topic.name
  if (!s.all.length) return <p className="empty">There are no questions on this chapter yet.</p>
  const sets: { label: string; hint: string; list: Question[] }[] = [
    { label: 'Ten questions', hint: 'mixed over the topics, untried ones first', list: s.all.length > 10 ? quickSet(s.all, progress) : [] },
    { label: 'Not tried yet', hint: 'UPSC’s own first, the newest papers first', list: s.untried },
    // (a portion, not all of them: 87 in a row look like a duty)
    { label: 'Extra questions', hint: `${s.untried.length ? 'for after the first round' : 'your weakest topics first'}${s.extra.length > EXTRA_PORTION ? `; ${s.extra.length} left` : ''}`, list: s.extra.length ? extraPortion(bank, progress, s.extra) : [] },
    { label: 'My mistakes', hint: 'your last answer was wrong', list: s.wrong },
    { label: 'Asked by UPSC', hint: 'only the real ones', list: upsc.length < s.all.length ? upsc : [] },
    { label: 'All questions', hint: 'the whole chapter, newest first', list: [...s.all].sort(newestFirst) },
  ]
  return (
    <section>
      <h2 className="sr-only">Questions</h2>
      <p className="muted">
        {doneText(s.tally)}
        {s.done.length > 0 && ` · ${s.rightFirst.length} right at the first try · ${s.right.length} right now`}
      </p>
      <ul className="set-list card">
        {sets.map(({ label, hint, list }) =>
          list.length || label === 'My mistakes' || label === 'Not tried yet' ? (
            <li key={label}>
              <button className="set-row" disabled={!list.length} onClick={() => practise(list, `${label} · ${name}`)}>
                <span>
                  <strong>{label}</strong>
                  <small>{list.length ? hint : label === 'My mistakes' ? 'none now' : s.extra.length ? 'the first round is done here' : 'you have tried them all'}</small>
                </span>
                <span className="set-n">{list.length}</span>
              </button>
            </li>
          ) : null,
        )}
      </ul>
      <p>
        <Link to={bankLink({ subject: chapter.subject.id, topic: chapter.id })}>See the list and filter it in Questions</Link>
      </p>
    </section>
  )
}

export default function ChapterPage() {
  const { id = '' } = useParams()
  const bank = useBank()
  const chapter = chapterById(bank, id)
  if (!chapter) return <Navigate to="/learn" replace />
  // the key: another chapter starts afresh
  return <ChapterView key={id} chapter={chapter} />
}

function ChapterView({ chapter }: { chapter: Chapter }) {
  const bank = useBank()
  const progress = useProgress()
  const today = useToday()
  const [params, setParams] = useSearchParams()
  const { id, subject, topic, notes } = chapter
  const asked = params.get('tab')
  const tab: Tab = asked === 'topics' || asked === 'questions' ? asked : 'learn'
  const questions = useMemo(() => bank.inTopic(subject.id, id), [bank, subject.id, id])
  const standing = useStanding(questions)
  const cards = useMemo(() => allCards(bank).filter((c) => c.chapter.id === id), [bank, id])
  const known = tallyCards(cards, progress, today).known
  const learnt = isLearnt(progress, id)

  const at = params.get('note') ?? params.get('at')
  const q = params.get('q') ?? ''
  const found = useMemo<Found | null>(() => (at ? { id: at, words: noteWords(q) } : null), [at, q])

  // the notes count as opened once they are on screen
  useEffect(() => {
    if (tab === 'learn' && notes) markOpened(getProgress(), id)
  }, [tab, notes, id])

  // a link to one place: go there, once the page has put itself at its top
  useEffect(() => {
    if (!at) return
    const frame = requestAnimationFrame(() => {
      const el = document.getElementById(at)
      if (!el) return
      el.scrollIntoView({ block: 'center' })
      focusOn(el)
    })
    return () => cancelAnimationFrame(frame)
  }, [at, tab])

  const open = (t: Tab) => {
    const next = new URLSearchParams()
    if (t !== 'learn') next.set('tab', t)
    setParams(next, { replace: true })
  }

  const all = chapters(bank)
  const n = all.indexOf(chapter)
  const count = standing.tally.total

  return (
    <div className="page chapter" style={subjectStyle(subject.id)}>
      <header className="chapter-head">
        <div className="chapter-head-main">
          <p className="eyebrow">
            <Link to="/learn">Learn</Link> · <Link to={`/unit/${subject.id}`}>Unit {subject.id}, {subject.short}</Link>
          </p>
          <h1>
            <span className="chapter-n">{id}</span> {topic.name}
          </h1>
          <p className="chapter-facts">
            <HeatChip subject={subject.id} topic={id} />
            {topic.added && <span className="tag tag-first">Added: not in your book</span>}
            {learnt && <span className="learnt-mark">✓ Learnt</span>}
            <span className="muted small">
              {count > 0 && doneText(standing.tally, 'questions done')}
              {count > 0 && cards.length > 0 && ' · '}
              {cards.length > 0 && `${known} of ${cards.length} cards known`}
            </span>
          </p>
        </div>
        <YearBars chapter={chapter} />
      </header>

      <nav className="page-tabs" aria-label="Parts of this chapter">
        {TABS.map(([t, label]) => (
          <button key={t} type="button" className={tab === t ? 'is-on' : ''} aria-current={tab === t ? 'page' : undefined} onClick={() => open(t)}>
            {label}
            {t === 'topics' && <span className="tab-n">{topic.points.length}</span>}
            {t === 'questions' && count > 0 && <span className="tab-n">{count}</span>}
          </button>
        ))}
      </nav>

      {tab === 'learn' &&
        (notes ? (
          <LearnTab chapter={chapter} notes={notes} questions={standing.all} found={found} />
        ) : (
          <div className="empty">
            <p>The notes of this chapter are not written yet. Its topics and questions are ready.</p>
            <button className="btn btn-quiet" onClick={() => open('topics')}>
              See the topics
            </button>
          </div>
        ))}
      {tab === 'topics' && <TopicsTab chapter={chapter} found={at} />}
      {tab === 'questions' && <QuestionsTab chapter={chapter} questions={questions} />}

      <nav className="chapter-pager" aria-label="Other chapters">
        {[all[n - 1], all[n + 1]].map((c, i) =>
          c ? (
            <Link key={c.id} to={chapterLink(c.id)} className={i ? 'is-next' : ''}>
              <small>{i ? 'Next chapter →' : '← Previous chapter'}</small>
              <span>
                {c.id} {c.topic.name}
              </span>
            </Link>
          ) : (
            <span key={i} />
          ),
        )}
      </nav>
    </div>
  )
}
