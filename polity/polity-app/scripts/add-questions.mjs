/**
 * Moves a checked set of drafted questions into ../data/questions:
 *
 *   node scripts/add-questions.mjs <folder with 13.json, 14.json …> [--replace]
 *
 * All questions already there stay. If a number is already taken, nothing is written: give the new question a
 * free number, or, to put a better version in the place of the old one, add --replace. A question on another
 * topic is never replaced: two sets have then used the same number.
 */
import fs from 'node:fs'
import path from 'node:path'

const from = process.argv.slice(2).find((a) => !a.startsWith('--'))
const replace = process.argv.includes('--replace')
if (!from) {
  console.error('Give the folder that holds the checked questions.')
  process.exit(1)
}
const to = path.join(import.meta.dirname, '..', '..', 'data', 'questions')
const number = (q) => Number(q.id.split('-')[1])
const read = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [])

const files = fs.readdirSync(from).filter((f) => f.endsWith('.json')).map((file) => {
  const added = read(path.join(from, file))
  const here = read(path.join(to, file))
  const clash = added.filter((q) => here.some((h) => h.id === q.id && h.point !== q.point)).map((q) => q.id)
  const taken = added.filter((q) => here.some((h) => h.id === q.id)).map((q) => q.id)
  return { file, added, here, clash, taken }
})
const clashes = files.flatMap((f) => f.clash)
if (clashes.length) {
  console.error(`Nothing added. These numbers belong to a question on another topic: ${clashes.join(', ')}`)
  process.exit(1)
}
const taken = files.flatMap((f) => f.taken)
if (taken.length && !replace) {
  console.error(`Nothing added. These numbers are already used: ${taken.join(', ')}. Add --replace if the old questions are to go.`)
  process.exit(1)
}
for (const { file, added, here } of files) {
  const ids = new Set(added.map((q) => q.id))
  const kept = here.filter((q) => !ids.has(q.id))
  const all = [...kept, ...added].sort((a, b) => number(a) - number(b))
  fs.writeFileSync(path.join(to, file), JSON.stringify(all, null, 1) + '\n')
  console.log(`${file}: ${kept.length} kept, ${here.length - kept.length} replaced, ${added.length - (here.length - kept.length)} new`)
}

// the notes of a chapter come with the questions: a checked file takes the place of the one in the data
const notesFrom = path.join(from, 'notes')
if (fs.existsSync(notesFrom)) {
  const notesTo = path.join(to, '..', 'notes')
  fs.mkdirSync(notesTo, { recursive: true })
  for (const file of fs.readdirSync(notesFrom).filter((f) => f.endsWith('.json'))) {
    fs.copyFileSync(path.join(notesFrom, file), path.join(notesTo, file))
    console.log(`notes/${file}: written`)
  }
}
