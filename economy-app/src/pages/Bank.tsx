import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { newestFirst, sourceLabel, useBank } from '../lib/bank'
import { applyFilter, DEFAULT_FILTER, filterFromParams, filterToParams, searchWords, textMatch, type Filter, type StatusFilter } from '../lib/filters'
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

const PAGE = 60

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
  const filter = useMemo(() => filterFromParams(params), [params])
  const [text, setText] = useState(filter.text)
  const [shown, setShown] = useState(PAGE)
  // on a phone the filters wait in a sheet, so the first screen shows questions and not a wall of controls
  const wide = useMedia('(min-width: 820px)')
  const [sheet, setSheet] = useState(false)

  const set = (patch: Partial<Filter>) => {
    setShown(PAGE)
    setParams(filterToParams({ ...filter, ...patch }), { replace: true })
  }

  // typing in the search box updates the URL after a short pause
  useEffect(() => {
    if (text === filter.text) return
    const t = setTimeout(() => set({ text }), 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])
  useEffect(() => setText(filter.text), [filter.text])

  // a search looks in explanations too; matches in the question itself come first
  const words = searchWords(filter.text)
  const results = useMemo(() => {
    const list = applyFilter(bank.questions, filter, progress)
    return list.sort((a, b) => textMatch(b, words) - textMatch(a, words) || newestFirst(a, b))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bank, filter, progress])

  const summary = summarize(progress)
  const subject = bank.subjectById.get(filter.subject)
  const hasFilters = filter.kind || filter.subject || filter.format || filter.status || filter.text

  const title = [
    KINDS.find(([v]) => v === filter.kind)?.[1] ?? '',
    subject?.short ?? '',
    filter.topic ? bank.topicName(filter.subject, filter.topic) : '',
    filter.status ? STATUS_OPTIONS.find(([v]) => v === filter.status)?.[1] : '',
  ]
    .filter(Boolean)
    .join(' · ')

  const practise = (list: Question[], startAt = 0) => {
    if (!list.length) return
    if (!okToReplace()) return
    startSession({
      kind: 'practice',
      title,
      ids: list.map((q) => q.id),
      index: startAt,
      back: '/bank?' + params.toString(),
    })
    navigate('/practice')
  }

  const filterControls = (
    <>
      <div className="chips" role="group" aria-label="Where the question comes from">
        {KINDS.map(([v, l]) => (
          <button key={v || 'any'} className={'chip' + (filter.kind === v ? ' is-on' : '')} aria-pressed={filter.kind === v} onClick={() => set({ kind: v })}>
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
          Pillar
          <select value={filter.subject} onChange={(e) => set({ subject: e.target.value, topic: '' })}>
            <option value="">All six pillars</option>
            {bank.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id}. {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Chapter
          <select value={filter.topic} disabled={!subject} onChange={(e) => set({ topic: e.target.value })}>
            <option value="">{subject ? 'All chapters' : 'Choose a pillar first'}</option>
            {subject?.topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id}. {t.name}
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
    ...(subject ? [{ key: 'subject', label: subject.short, clear: () => set({ subject: '', topic: '' }) }] : []),
    ...(filter.topic ? [{ key: 'topic', label: bank.topicName(filter.subject, filter.topic), clear: () => set({ topic: '' }) }] : []),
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
              placeholder="e.g. repo rate, SEBI, 2019 bonds"
              value={text}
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
          {hasFilters ? (
            <button className="link" onClick={() => setParams(filterToParams(DEFAULT_FILTER))}>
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
          {filter.kind === 'new' && !bank.total('new') ? (
            <p>The new practice questions are still being written. The UPSC questions are ready now.</p>
          ) : (
            <p>No questions match these filters.</p>
          )}
        </div>
      ) : (
        <ul className="q-list">
          {results.slice(0, shown).map((q, i) => {
            const st = summary.get(q.id)?.status ?? 'unattempted'
            const qs = progress.q[q.id]
            return (
              <li key={q.id} style={subjectStyle(q.subject)}>
                <button className="q-row" onClick={() => practise(results, i)}>
                  <span className={'dot dot-' + st} title={st} />
                  <span className="q-row-main">
                    <span className="q-row-text">{snippet(q)}</span>
                    <span className="q-row-meta">
                      {sourceLabel(q)} · {bank.subjectById.get(q.subject)?.short} › {q.topic} {bank.topicName(q.subject, q.topic)}
                      <HeatChip subject={q.subject} topic={q.topic} compact />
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
          <button className="btn btn-quiet" onClick={() => setShown(shown + PAGE * 2)}>
            Show more ({results.length - shown} left)
          </button>
        </div>
      )}
    </div>
  )
}
