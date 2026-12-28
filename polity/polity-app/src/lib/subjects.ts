import type { CSSProperties } from 'react'

/**
 * One colour per unit, used for card edges, chips and rings so a unit is recognisable at a glance.
 * It always appears next to the unit's name, never as the only cue. Red is left out: it means "wrong".
 * subjects.test.ts checks that no two of them look alike and that text in them can be read, in both themes.
 */
export const HUE: Record<string, string> = {
  '1': '#7c3aed',
  '2': '#b45309',
  '3': '#1d4ed8',
  '4': '#15803d',
  '5': '#0e86a8',
  '6': '#be185d',
  '7': '#4b5563',
}

/** Sets --subj on an element; the stylesheet derives washes and readable text shades from it. */
export function subjectStyle(id: string): CSSProperties {
  return { '--subj': HUE[id] ?? '#1b6b4a' } as CSSProperties
}

export type Heat = 0 | 1 | 2 | 3

export const HEAT_LABEL: Record<Heat, string> = {
  0: 'Rarely asked',
  1: 'Asked regularly',
  2: 'Asked often',
  3: 'Asked most',
}
