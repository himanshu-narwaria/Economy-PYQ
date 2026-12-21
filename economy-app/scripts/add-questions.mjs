/**
 * Moves a checked set of drafted questions into ../data/questions:
 *
 *   node scripts/add-questions.mjs <folder with 13.json, 14.json …>
 *
 * A question that is already there under the same id is replaced; all others stay.
 * If the one there is on another topic, two sets have used the same number: nothing is written.
 */
import fs from 'node:fs'
import path from 'node:path'

const from = process.argv[2]
const to = path.join(import.meta.dirname, '..', '..', 'data', 'questions')
const number = (q) => Number(q.id.split('-')[1])
const read = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [])

const files = fs.readdirSync(from).filter((f) => f.endsWith('.json')).map((file) => {
  const added = read(path.join(from, file))
  const here = read(path.join(to, file))
  const clash = added.filter((q) => here.some((h) => h.id === q.id && h.point !== q.point)).map((q) => q.id)
  return { file, added, here, clash }
})
const clashes = files.flatMap((f) => f.clash)
if (clashes.length) {
  console.error(`Nothing added. These numbers belong to a question on another topic: ${clashes.join(', ')}`)
  process.exit(1)
}
for (const { file, added, here } of files) {
  const ids = new Set(added.map((q) => q.id))
  const kept = here.filter((q) => !ids.has(q.id))
  const all = [...kept, ...added].sort((a, b) => number(a) - number(b))
  fs.writeFileSync(path.join(to, file), JSON.stringify(all, null, 1) + '\n')
  console.log(`${file}: ${kept.length} kept, ${here.length - kept.length} replaced, ${added.length - (here.length - kept.length)} new`)
}
