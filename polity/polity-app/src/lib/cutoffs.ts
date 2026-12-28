/**
 * UPSC's General-category cut-off for the whole of Prelims GS Paper 1, out of 200, as UPSC published it after
 * each cycle (copied from the Prelims PYQ app). 2026 is not out yet.
 */
export const GS_CUTOFF: Record<number, number> = {
  2016: 116.0,
  2017: 105.34,
  2018: 98.0,
  2019: 98.0,
  2020: 92.51,
  2021: 87.54,
  2022: 88.22,
  2023: 75.41,
  2024: 87.98,
  2025: 92.66,
}

const RECENT = Object.keys(GS_CUTOFF)
  .map(Number)
  .sort((a, b) => b - a)
  .slice(0, 5)

/** "2021 to 2025": the years the average below is taken over. */
export const CUTOFF_YEARS = `${RECENT[RECENT.length - 1]} to ${RECENT[0]}`
/** The average of the last five cut-offs, out of 200. */
export const CUTOFF_AVERAGE = RECENT.reduce((n, y) => n + GS_CUTOFF[y], 0) / RECENT.length
