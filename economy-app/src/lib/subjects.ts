import type { CSSProperties } from 'react'

/**
 * One colour per pillar, used for card edges, chips and rings so a pillar is recognisable at a glance.
 * It always appears next to the pillar's name, never as the only cue.
 */
const HUE: Record<string, string> = {
  '1': '#6d28d9',
  '2': '#b45309',
  '3': '#1d4ed8',
  '4': '#15803d',
  '5': '#0f766e',
  '6': '#be185d',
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
