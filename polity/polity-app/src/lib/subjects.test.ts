import { describe, expect, it } from 'vitest'
import { HUE, subjectStyle } from './subjects'

type Rgb = [number, number, number]
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
const mix = (a: Rgb, share: number, b: Rgb) => a.map((v, i) => v * share + b[i] * (1 - share)) as Rgb
const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
/** OKLab: distances in it follow how different two colours look. */
function lab(c: Rgb): Rgb {
  const [r, g, b] = c.map(linear)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}
const apart = (a: Rgb, b: Rgb) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]))
const light = (c: Rgb) => 0.2126 * linear(c[0]) + 0.7152 * linear(c[1]) + 0.0722 * linear(c[2])
const contrast = (a: Rgb, b: Rgb) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05)
const WHITE: Rgb = [255, 255, 255]
const BLACK: Rgb = [0, 0, 0]
/** the card in the dark theme (--surface) */
const DARK = rgb('#1b1b19')

describe('the colours of the seven units', () => {
  const units = ['1', '2', '3', '4', '5', '6', '7']
  const colours = units.map((u) => rgb(HUE[u]))

  it('each unit has its own', () => {
    expect(Object.keys(HUE)).toEqual(units)
    expect(new Set(Object.values(HUE)).size).toBe(7)
    expect(subjectStyle('7')).not.toEqual(subjectStyle('nothing'))
  })

  it.each([
    ['light', (c: Rgb) => c, 0.1],
    ['dark', (c: Rgb) => mix(c, 0.62, WHITE), 0.08],
  ] as const)('no two look alike in the %s theme', (_theme, shown, least) => {
    for (const [i, a] of colours.entries()) for (const [j, b] of colours.entries()) if (i < j) expect(apart(shown(a), shown(b)), `${i + 1} and ${j + 1}`).toBeGreaterThan(least)
  })

  it('text in a unit’s colour can be read, and its edges can be seen, in both themes', () => {
    for (const c of colours) {
      // the shares are --ink-pct and --wash-pct of styles.css
      expect(contrast(mix(c, 0.88, BLACK), mix(c, 0.09, WHITE))).toBeGreaterThan(4.5)
      expect(contrast(mix(c, 0.48, WHITE), mix(c, 0.22, DARK))).toBeGreaterThan(4.5)
      expect(contrast(mix(c, 0.7, WHITE), WHITE)).toBeGreaterThan(2.4)
      expect(contrast(mix(c, 0.62, WHITE), DARK)).toBeGreaterThan(3)
    }
  })
})
