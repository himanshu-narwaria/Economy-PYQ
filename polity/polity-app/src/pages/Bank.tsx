import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { isExtra, newestFirst, sourceLabel, useBank } from '../lib/bank'
import {
  applyFilter,
  bankLink,
  DEFAULT_FILTER,
  filterFromParams,
  filterToParams,
  placed,
  prepareSearch,
  searchWords,
  textMatch,
  type Filter,
  type StatusFilter,
} from '../lib/filters'
import { isScorable } from '../lib/scoring'
import { okToReplace, startSession } from '../lib/session'
import { summarize, useProgress } from '../lib/store'
import { subjectStyle } from '../lib/subjects'
import { useMedia } from '../lib/useMedia'
import { Modal } from '../components/Modal'
import { HeatChip } from '../components/Visuals'
import type { Question } from '../types'

const KINDS: [Filter['kind'], string][] = [
  ['', 'All questions'],
  ['upsc', 'Asked by UPSC'],
  ['new', 'New questions'],
]

const STATUS_OPTIONS: [StatusFilter, string][] = [
  ['', 'Any status'],
  ['unattempted', 'Not attempted'],
  ['wrong', 'Got wrong'],
  ['correct', 'Got right'],
  ['revision', 'In revision queue'],
  ['bookmarked', 'Bookmarked'],
  ['noted', 'With my notes'],
  ['flagged', 'Flagged by me'],
]

const STATUS_WORD = { unattempted: 'not attempted', correct: 'right', wrong: 'wrong' }

const PAGE = 60
/** How many rows each list was opened to, so that coming back from a question finds the same row again. */
const rowsShown = new Map<string, number>()

/** Strip Markdown so a stem reads cleanly on one or two lines. */
export function snippet(q: Question, max = 170): string {
  const s = q.stem
    .replace(/<[^>]+>/g, '')
    .replace(/[*_`#]/g, '')
    .replace(/\|[-: |]+\|/g, ' ')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return s.length > max ? s.slice(0, max).replace(/\s\S*$/, '') + '…' : s
}

function shuffled<T>(list: T[]): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export default function Bank() {
  const bank = useBank()
  const progress = useProgress()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const filter = useMemo(() => placed(bank, filterFromParams(params)), [bank, params])
  const [text, setText] = useState(filter.text)
  const list = params.toString()
  const [more, setMore] = useState({ list, shown: rowsShown.get(list) ?? PAGE })
  const shown = more.list === list ? more.shown : PAGE
  const showMore = () => {
    rowsShown.set(list, shown + PAGE * 2)
    setMore({ list, shown: shown + PAGE * 2 })
  }
  // on a phone the filters wait in a sheet, so the first screen shows questions and not a wall of controls
  const wide = useMedia('(min-width: 820px)')
  const [sheet, setSheet] = useState(false)

  // The box is ahead of the address: what is typed goes there after a short pause. `written` is what this box wrote
  // there last (as the address keeps it). The box is only ever filled from the address when that changed for another
  // reason (Back, a link, "Clear filters"), so letters typed meanwhile are never thrown away.
  const written = useRef(filter.text)
  const pause = useRef(0)
  const set = (patch: Partial<Filter>) => {
    clearTimeout(pause.current)
    // on the way to a question already: the address is no longer that of this list
    if (!/^#\/bank(\?|$)/.test(window.location.hash)) return
    const next = filterToParams({ ...filter, text, ...patch })
    written.current = next.get('q') ?? ''
    setParams(next, { replace: true })
  }
  useEffect(() => {
    if (text.trim() === written.current) return
    pause.current = window.setTimeout(() => set({}), 250)
    return () => clearTimeout(pause.current)
    // (every letter, and every change of the filters, starts the pause again with what is current then)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, filter])
  useEffect(() => {
    if (filter.text === written.current) return
    written.current = filter.text
    setText(filter.text)
  }, [filter.text])

  // a search looks in explanations too; matches in the question itself come first
  const words = searchWords(filter.text)
  const results = useMemo(() => {
    const list = applyFilter(bank.questions, filter, progress)
    return list.sort((a, b) => textMatch(b, words) - textMatch(a, words) || newestFirst(a, b))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bank, filter, progress])

  const extras = results.filter(isExtra).length

  const summary = summarize(progress)
  const subject = bank.subjectById.get(filter.subject)
  const chapter = bank.chapter(filter.topic)?.topic
  const point = bank.point(filter.point)?.point
  const hasFilters = filter.kind || filter.subject || filter.year || filter.format || filter.status || filter.text

  // what the set is called: the narrowest of unit, chapter and topic, then the rest
  const title =
    [
      point ? `${point.id} ${point.title}` : chapter ? `${chapter.id} ${chapter.name}` : (subject?.short ?? ''),
      filter.year ? `UPSC ${filter.year}` : filter.kind || !subject ? KINDS.find(([v]) => v === filter.kind)![1] : '',
      filter.status ? STATUS_OPTIONS.find(([v]) => v === filter.status)![1] : '',
      filter.text ? `“${filter.text}”` : '',
    ]
      .filter(Boolean)
      .join(' · ')

  const practise = (list: Question[], startAt = 0) => {
    if (!list.length) return
    if (!okToReplace()) return
    // letters typed a moment ago are not in the address yet, and both ways back need them: Exit and the browser's Back
    if (text.trim() !== written.current) set({})
    startSession({
      kind: 'practice',
      title,
      ids: list.map((q) => q.id),
      index: startAt,
      back: bankLink({ ...filter, text }),
    })
    navigate('/practice')
  }

  // the topics of the chosen chapter that have questions, and how many
  const perPoint = new Map<string, number>()
  if (chapter) for (const q of bank.inTopic(filter.subject, filter.topic)) if (q.point) perPoint.set(q.point, (perPoint.get(q.point) ?? 0) + 1)

  const filterControls = (
    <>
      <div className="chips" role="group" aria-label="Where the question comes from">
        {KINDS.map(([v, l]) => (
          <button
            key={v || 'any'}
            className={'chip' + (filter.kind === v ? ' is-on' : '')}
            aria-pressed={filter.kind === v}
            // new questions are of no paper: the year would leave none
            onClick={() => set({ kind: v, ...(v === 'new' ? { year: '' } : {}) })}
          >
            {l}
          </button>
        ))}
      </div>

      <div className="chips" role="group" aria-label="My status">
        {STATUS_OPTIONS.slice(0, 5).map(([v, l]) => (
          <button key={v || 'any'} className={'chip chip-soft' + (filter.status === v ? ' is-on' : '')} aria-pressed={filter.status === v} onClick={() => set({ status: v })}>
            {v ? l : 'Everything'}
          </button>
        ))}
      </div>

      <div className="filter-grid">
        <label>
          Unit
          <select value={filter.subject} onChange={(e) => set({ subject: e.target.value, topic: '', point: '' })}>
            <option value="">All seven units</option>
            {bank.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id}. {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Chapter
          {/* every chapter can be picked at once; a unit chosen first makes the list short */}
          <select value={filter.topic} onChange={(e) => set({ topic: e.target.value, point: '' })}>
            <option value="">All chapters</option>
            {subject
              ? subject.topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.id}. {t.name}
                  </option>
                ))
              : bank.subjects.map((s) => (
                  <optgroup key={s.id} label={s.name}>
                    {s.topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.id}. {t.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
          </select>
        </label>
        <label>
          Topic
          <select value={filter.point} disabled={!chapter} onChange={(e) => set({ point: e.target.value })}>
            <option value="">{chapter ? 'All topics' : 'Choose a chapter first'}</option>
            {chapter?.points
              .filter((p) => p.id === filter.point || perPoint.has(p.id))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} {p.title} ({perPoint.get(p.id) ?? 0})
                </option>
              ))}
          </select>
        </label>
        <label>
          UPSC paper
          <select value={filter.year} onChange={(e) => set({ year: e.target.value, ...(filter.kind === 'new' ? { kind: '' as const } : {}) })}>
            <option value="">Any year</option>
            {[...bank.yearsAsc].reverse().map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label>
          Type of question
          <select value={filter.format} onChange={(e) => set({ format: e.target.value })}>
            <option value="">Any type</option>
            {bank.formats.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          My status
          <select value={filter.status} onChange={(e) => set({ status: e.target.value as StatusFilter })}>
            {STATUS_OPTIONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
      </div>
    </>
  )
  // what is filtered now, each one a chip that takes it off
  const formatName = bank.formats.find((f) => f.id === filter.format)
  const active: { key: string; label: string; clear: () => void }[] = [
    ...(filter.kind ? [{ key: 'kind', label: KINDS.find(([v]) => v === filter.kind)![1], clear: () => set({ kind: '' }) }] : []),
    ...(subject ? [{ key: 'subject', label: subject.short, clear: () => set({ subject: '', topic: '', point: '' }) }] : []),
    ...(chapter ? [{ key: 'topic', label: chapter.name, clear: () => set({ topic: '', point: '' }) }] : []),
    ...(point ? [{ key: 'point', label: `${point.id} ${point.title}`, clear: () => set({ point: '' }) }] : []),
    ...(filter.year ? [{ key: 'year', label: `UPSC ${filter.year}`, clear: () => set({ year: '' }) }] : []),
    ...(formatName ? [{ key: 'format', label: formatName.short ?? formatName.name, clear: () => set({ format: '' }) }] : []),
    ...(filter.status
      ? [{ key: 'status', label: STATUS_OPTIONS.find(([v]) => v === filter.status)?.[1] ?? filter.status, clear: () => set({ status: '' }) }]
      : []),
  ]

  return (
    <div className="page">
      <h1>Questions</h1>

      <div className="filters card">
        <div className="filter-top">
          <label className="filter-search">
            Search the text
            <input
              type="search"
              placeholder="e.g. money bill, Article 356, 2024 Governor"
              value={text}
              onFocus={() => prepareSearch(bank.questions)}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
        </div>
        {wide ? (
          filterControls
        ) : (
          <div className="active-filters">
            <button className="btn btn-quiet btn-small" aria-haspopup="dialog" onClick={() => setSheet(true)}>
              Filters{active.length ? ` (${active.length})` : ''}
            </button>
            {active.map((f) => (
              <button key={f.key} className="chip is-on chip-x" aria-label={`Remove the filter ${f.label}`} onClick={f.clear}>
                {f.label} <span aria-hidden>×</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {sheet && !wide && (
        <Modal label="Filters" onClose={() => setSheet(false)}>
          <div className="modal filter-sheet">
            <header className="modal-head">
              <span>Filters</span>
              <button className="btn btn-quiet btn-small" onClick={() => setSheet(false)}>
                Close
              </button>
            </header>
            <div className="pad filters">{filterControls}</div>
            <footer className="modal-foot">
              <button className="btn btn-big" onClick={() => setSheet(false)}>
                Show {results.length} question{results.length === 1 ? '' : 's'}
              </button>
            </footer>
          </div>
        </Modal>
      )}

      <div className="result-bar">
        <div>
          <strong>{results.length}</strong> question{results.length === 1 ? '' : 's'}
          {extras > 0 && <span className="muted">{extras === results.length ? ', all extra' : `, ${extras} of them extra`} </span>}
          {hasFilters ? (
            <button
              className="link"
              onClick={() => {
                setText('')
                set(DEFAULT_FILTER)
              }}
            >
              Clear filters
            </button>
          ) : null}
        </div>
        <div className="row gap">
          <button className="btn btn-quiet" disabled={!results.length} onClick={() => practise(shuffled(results))}>
            Shuffle
          </button>
          <button className="btn" disabled={!results.length} onClick={() => practise(results)}>
            Practise these
          </button>
        </div>
      </div>

      {results.length === 0 ? (
        <div className="empty">
          <p>
            {!words.length
              ? 'No questions match these filters.'
              : active.length
                ? `No question with these filters has “${filter.text.trim()}”. Check the spelling, or take a filter off.`
                : `No question has “${filter.text.trim()}”. Check the spelling, or clear the search.`}
            {words.length > 1 && ' Try fewer words: every word has to be in the question or its explanation.'}
          </p>
        </div>
      ) : (
        <ul className="q-list">
          {results.slice(0, shown).map((q, i) => {
            const st = summary.get(q.id)?.status ?? 'unattempted'
            const word = isScorable(q) ? STATUS_WORD[st] : 'dropped by UPSC'
            const qs = progress.q[q.id]
            return (
              <li key={q.id} style={subjectStyle(q.subject)}>
                <button className="q-row" onClick={() => practise(results, i)}>
                  <span className={'dot dot-' + st} title={word} aria-hidden />
                  <span className="sr-only">{word}</span>
                  <span className="q-row-main">
                    <span className="q-row-text">{snippet(q)}</span>
                    <span className="q-row-meta">
                      {sourceLabel(q)} · {bank.subjectById.get(q.subject)?.short} › {q.topic} {bank.topicName(q.subject, q.topic)}
                      <HeatChip subject={q.subject} topic={q.topic} compact />
                      {isExtra(q) && <span className="tag">Extra</span>}
                      {!isScorable(q) && <span className="tag">Dropped by UPSC</span>}
                      {words.length > 0 && textMatch(q, words) === 1 && <span className="tag">found in its explanation</span>}
                      {qs?.bookmarked && <span className="tag">Bookmarked</span>}
                      {qs?.srs && <span className="tag">Revision</span>}
                      {qs?.flag && <span className="tag tag-warn">Flagged</span>}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {results.length > shown && (
        <div className="center">
          <button className="btn btn-quiet" onClick={showMore}>
            Show more ({results.length - shown} left)
          </button>
        </div>
      )}
    </div>
  )
}
