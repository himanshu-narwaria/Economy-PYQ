/**
 * Both checks of the built app in Chrome, one after the other: browser-check.mjs (questions, tests, every screen) and
 * learn-check.mjs (chapters, cards, the search of the notes).
 *   npm run build, then:  npm run check [only=<one part of either>] [dist=another/dist] [folder for screenshots]
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const only = args.find((a) => a.startsWith('only='))?.slice(5)
const scripts = ['browser-check.mjs', 'learn-check.mjs'].map((name) => {
  const file = path.join(here, name)
  // the parts are listed in the first lines of each script
  return { name, file, parts: fs.readFileSync(file, 'utf8').match(/\[only=([\w|]+)\]/)[1].split('|') }
})
const chosen = scripts.filter((s) => !only || s.parts.includes(only))
if (!chosen.length) {
  console.error(`There is no part "${only}". The parts are: ${scripts.flatMap((s) => s.parts).join(', ')}.`)
  process.exit(1)
}
let failed = false
for (const { name, file } of chosen) {
  console.log(name)
  // (both run even if the first one finds something)
  if (spawnSync(process.execPath, [file, ...args], { stdio: 'inherit' }).status !== 0) failed = true
}
process.exitCode = failed ? 1 : 0
