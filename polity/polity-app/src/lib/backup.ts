import type { Progress } from '../types'
import { actions } from './store'

export function downloadJson(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Written into every backup, so that a backup of another app can be told apart. */
export const APP = 'polity-practice'

/** The local date as 2026-12-22, for file names. */
export function dateStamp(d: Date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

/** Not questions of the bank, but this app's: a new question since replaced, a memory card, a chapter's record. */
const OWN_ID = /^(n\d+[A-Z]?-\d+|c\d+-\d+|ch\d+|last\d+|day\d+)$/

/**
 * Whether a file is the backup of another app. The Prelims PYQ and Economy Practice apps save their progress in the
 * same form and share some UPSC questions, but have others that are not here. Every backup made here names the app;
 * a file without a name (the raw saved data, or an old backup of another app) is judged by what it holds.
 */
export function isFromOtherApp(file: unknown, inBank: (id: string) => boolean): boolean {
  if (!file || typeof file !== 'object') return false
  const f = file as { app?: unknown; attempts?: unknown; q?: unknown; mocks?: unknown; drill?: unknown }
  if (typeof f.app === 'string') return f.app !== APP
  if (f.drill && typeof f.drill === 'object') return true
  const ids = [
    ...(Array.isArray(f.attempts) ? f.attempts.map((a: { qid?: unknown } | null) => a?.qid) : []),
    ...(f.q && typeof f.q === 'object' ? Object.keys(f.q) : []),
  ]
  if (ids.some((id) => typeof id === 'string' && !inBank(id) && !OWN_ID.test(id))) return true
  // every test of this app names its questions; a full paper of the other app does not
  return Array.isArray(f.mocks) && f.mocks.some((m: { ids?: unknown } | null) => !!m && !Array.isArray(m.ids))
}

/** Save a backup file and remember when, for the reminder. */
export function exportProgress(progress: Progress) {
  downloadJson(`polity-practice-progress-${dateStamp()}.json`, { app: APP, ...progress })
  actions.setSettings({ lastBackup: Date.now() })
}

/**
 * Remind every seven days, and only when something has been done since the last backup: an answer, a card, a note, a
 * chapter opened. Without any backup yet, the first reminder comes after a week of work or after 30 answers.
 */
export function backupDue(progress: Progress, now: number = Date.now()): { due: boolean; days: number | null } {
  const last = progress.settings?.lastBackup
  const days = last ? Math.floor((now - last) / 86_400_000) : null
  const work = [...progress.attempts.map((a) => a.t), ...Object.values(progress.q).map((s) => s.u ?? 0)].filter((t) => t > (last ?? 0))
  if (!work.length) return { due: false, days }
  if (days !== null) return { due: days >= 7, days }
  const first = work.reduce((a, b) => Math.min(a, b))
  return { due: progress.attempts.length >= 30 || now - first >= 7 * 86_400_000, days }
}
