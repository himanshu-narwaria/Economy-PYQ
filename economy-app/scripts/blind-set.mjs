// Gets a drafted set ready for the second checker.
//   node scripts/blind-set.mjs <folder with <chapter>.json files> <output folder>
// Writes blind.md (questions and options, no answers) and full.json (everything, for the second stage).
import fs from 'node:fs'
import path from 'node:path'

const [from, to] = process.argv.slice(2)
if (!from || !to) throw new Error('usage: node scripts/blind-set.mjs <folder with drafts> <output folder>')
const files = fs.readdirSync(from).filter((f) => /^\d+[A-Z]?\.json$/.test(f)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
const questions = files.flatMap((f) => JSON.parse(fs.readFileSync(path.join(from, f), 'utf8')))
const blind = questions.map((q) =>
  [`## ${q.id}`, q.stem, Object.entries(q.options).map(([k, v]) => `(${k}) ${v}`).join('\n')].join('\n\n'))
fs.mkdirSync(to, { recursive: true })
fs.writeFileSync(path.join(to, 'blind.md'), blind.join('\n\n') + '\n')
fs.writeFileSync(path.join(to, 'full.json'), JSON.stringify(questions, null, 1) + '\n')
console.log(questions.length, 'questions ready in', to)
