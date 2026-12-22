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
export const APP = 'economy-practice'

/** The local date as 2026-12-22, for file names. */
export function dateStamp(d: Date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

/**
 * Whether a file is the backup of another app. The Prelims PYQ app saves its progress in the same form and
 * shares the UPSC questions, but not their numbers alone: it also has papers and questions that are not here.
 * Backups made here before December 2026 do not name the app, so those are judged by what they hold.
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
  // a new question that has since been replaced is not in the bank any more, but its number is of this app
  if (ids.some((id) => typeof id === 'string' && !inBank(id) && !/^n\d+[A-Z]?-\d+$/.test(id))) return true
  // every test of this app names its questions; a full paper of the other app does not
  return Array.isArray(f.mocks) && f.mocks.some((m: { ids?: unknown } | null) => !!m && !Array.isArray(m.ids))
}

/** Save a backup file and remember when, for the reminder. */
export function exportProgress(progress: Progress) {
  downloadJson(`economy-practice-progress-${dateStamp()}.json`, { app: APP, ...progress })
  actions.setSettings({ lastBackup: Date.now() })
}

/** Remind once there is real work to lose: 30+ answers and no backup in the last week. */
export function backupDue(progress: Progress, now: number = Date.now()): { due: boolean; days: number | null } {
  const last = progress.settings?.lastBackup
  const days = last ? Math.floor((now - last) / 86_400_000) : null
  const due = progress.attempts.length >= 30 && (days === null || days >= 7)
  return { due, days }
}
