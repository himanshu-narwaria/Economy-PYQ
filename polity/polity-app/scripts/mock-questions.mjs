/**
 * The GS questions of the mock papers in the UPSC app (../UPSC/pyq-app/data/mock-papers), so that a new question here
 * does not repeat one of them. An empty list when that folder is not next to this project.
 */
import fs from 'node:fs'
import path from 'node:path'

export function mockQuestions(dir = path.join(import.meta.dirname, '..', '..', '..', 'UPSC', 'pyq-app', 'data', 'mock-papers')) {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((f) => /^mock-\d{4}(-\d+)?\.json$/.test(f))
    .sort()
    .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).questions)
}
