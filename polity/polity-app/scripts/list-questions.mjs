/**
 * Prints every question that already exists on a subject, so that a new one does not repeat it:
 *
 *   node scripts/list-questions.mjs "payments bank|small finance"     words, as a search pattern
 *   node scripts/list-questions.mjs --chapter=14                      a whole chapter
 *
 * UPSC questions start with a year, "From the options" questions of the UPSC app with op-, its mock papers with mk-,
 * new ones with n.
 */
import fs from 'node:fs'
import path from 'node:path'
import { buildBank } from './build-bank.mjs'
import { mockQuestions } from './mock-questions.mjs'

const arg = process.argv[2] ?? ''
const chapter = arg.startsWith('--chapter=') ? arg.slice(10) : null
const words = new RegExp(arg, 'i')
const optionFile = path.join(import.meta.dirname, '..', '..', '..', 'UPSC', 'pyq-app', 'public', 'data', 'options-bank.json')
const options = fs.existsSync(optionFile) ? JSON.parse(fs.readFileSync(optionFile, 'utf8')).questions : []
if (!options.length) console.error('the UPSC app folder was not found, so its "From the options" questions are not listed')
for (const q of [...buildBank().bank.questions, ...options, ...mockQuestions()]) {
  const text = [q.stem, ...Object.values(q.options)].join(' ')
  if (chapter ? q.topic === chapter : words.test(text)) console.log(`${q.id} [${q.point ?? q.topic ?? ''}] ${q.stem.replace(/\s*\n+\s*/g, ' / ').slice(0, 600)} => (${q.answer}) ${q.answer ? q.options[q.answer].slice(0, 120) : ''}\n`)
}
