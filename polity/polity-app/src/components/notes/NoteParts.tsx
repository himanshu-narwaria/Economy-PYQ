import type { CSSProperties } from 'react'
import type { IndexPoint, NoteChange, NotePoint, NoteTable, NoteTrap } from '../../types'
import { ScrollArea } from '../ScrollArea'
import { Hidden, Marks, NoteSources, Rich } from './Rich'

/** The pieces a chapter's notes are made of, shared by the chapter's page and the "Last day" list. */

/** The place a search result opened: outlined, with the words of the search marked. */
export interface Found {
  id: string
  words: string[]
}
export const place = (id: string, found: Found | null | undefined, className = '') => ({
  id,
  className: (className + (found?.id === id ? ' is-found' : '')).trim() || undefined,
})
export const wordsFor = (id: string, found: Found | null | undefined) => (found?.id === id ? found.words : undefined)

/** Key points. With `topics`, each says which topic it is on. */
export function Points({ points, topics, found }: { points: NotePoint[]; topics?: IndexPoint[]; found?: Found | null }) {
  return (
    <ul className="points">
      {points.map((p) => {
        const topic = topics?.find((t) => t.id === p.point)
        return (
          <li key={p.id} {...place(p.id, found)}>
            {topic && <span className="point-topic">{topic.title}</span>}
            <span className="point-text">
              <Rich text={p.text} id={p.id} words={wordsFor(p.id, found)} />
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** The text beside a label always has one element around it: the two stand in a grid, where each loose piece would be a cell. */
export function Traps({ traps, found }: { traps: NoteTrap[]; found?: Found | null }) {
  return (
    <ul className="traps">
      {traps.map((x) => (
        <li key={x.id} {...place(x.id, found, 'trap')}>
          <p className="trap-wrong">
            <span className="trap-label">Many think</span>
            <span className="trap-text">
              <Rich text={x.wrong} words={wordsFor(x.id, found)} />
            </span>
          </p>
          <div className="trap-right">
            <span className="trap-label">In fact</span>
            <div className="trap-text">
              <Hidden k={x.id} className="hid-block" label="Hidden: what is true. Show it.">
                <Rich text={x.right} words={wordsFor(x.id, found)} />
              </Hidden>
            </div>
          </div>
        </li>
      ))}
    </ul>
  )
}

const bare = (s: string) => s.replace(/\*\*/g, '').trim()

export function CompareTable({ t, found, sources = true }: { t: NoteTable; found?: Found | null; sources?: boolean }) {
  const words = wordsFor(t.id, found)
  return (
    <figure {...place(t.id, found, 'note-table')}>
      <figcaption>
        <h3>
          <Marks text={bare(t.title)} words={words} />
        </h3>
      </figcaption>
      <ScrollArea label={bare(t.title)}>
        <table className={'compare' + (t.columns.length > 2 ? ' is-wide' : '')} style={{ '--cols': t.columns.length - 1 } as CSSProperties}>
          <thead>
            <tr>
              {t.columns.map((c, i) => (
                <th key={i} scope="col">
                  {bare(c) ? <Rich text={c} /> : <span className="sr-only">Compared on</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {t.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) =>
                  c === 0 ? (
                    <th key={c} scope="row">
                      <Rich text={cell} words={words} />
                    </th>
                  ) : (
                    <td key={c}>
                      {cell.trim() !== '' && (
                        <Hidden k={`${t.id}:${r}:${c}`} className="hid-cell" label={`Hidden: ${bare(t.columns[c]) || 'column ' + (c + 1)}, ${bare(row[0])}. Show it.`}>
                          <Rich text={cell} words={words} />
                        </Hidden>
                      )}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>
      {sources && <NoteSources list={[t]} />}
    </figure>
  )
}

export function ChangeItem({ g, found }: { g: NoteChange; found?: Found | null }) {
  return (
    <>
      <p className="change-date">{g.date}</p>
      <p>
        <span className="change-label">Before</span>
        <span className="change-text">
          <Rich text={g.before} words={wordsFor(g.id, found)} />
        </span>
      </p>
      <p>
        <span className="change-label is-now">Now</span>
        <span className="change-text">
          <Rich text={g.now} words={wordsFor(g.id, found)} />
        </span>
      </p>
    </>
  )
}
