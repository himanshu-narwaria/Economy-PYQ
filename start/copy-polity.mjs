/**
 * Brings the Polity app into this repository, as the folder polity. It is written in its own folder, Polity-UPSC, next to
 * this one: change it there, then run
 *   node start/copy-polity.mjs
 *
 * Left out: installed packages, built files, the photos of the book's index and the texts the facts were checked against.
 */
import fs from 'node:fs'
import path from 'node:path'

const from = path.join(import.meta.dirname, '../../Polity-UPSC')
const to = path.join(import.meta.dirname, '../polity')
const TAKE = ['.gitignore', 'PLAN.md', 'Open Polity Practice.html', 'data', 'polity-app']
const LEAVE = /^(data\/sources|polity-app\/(node_modules|dist|shots|public\/data)|.*\.(log|tsbuildinfo))$/
const KEEP = path.join(to, 'polity-app/node_modules')

if (!fs.existsSync(path.join(from, 'polity-app/package.json'))) throw new Error('There is no Polity-UPSC folder next to this one.')

/** Everything in the old copy goes, so that a file deleted there does not live on here. Installed packages may stay. */
const empty = (folder) => {
  for (const name of fs.existsSync(folder) ? fs.readdirSync(folder) : []) {
    const file = path.join(folder, name)
    if (file === KEEP) continue
    if (KEEP.startsWith(file + path.sep)) empty(file)
    else fs.rmSync(file, { recursive: true })
  }
}
empty(to)
let files = 0
for (const name of TAKE)
  fs.cpSync(path.join(from, name), path.join(to, name), {
    recursive: true,
    filter: (source) => {
      const leave = LEAVE.test(path.relative(from, source).replaceAll(path.sep, '/'))
      if (!leave && fs.statSync(source).isFile()) files++
      return !leave
    },
  })
console.log(`${files} files copied to polity`)
