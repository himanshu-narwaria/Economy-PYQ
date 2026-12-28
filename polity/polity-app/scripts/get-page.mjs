/**
 * Saves web pages as plain text, to check a fact against its source:
 *
 *   node scripts/get-page.mjs <folder> "name=https://…" "other=https://…"
 *
 * Makes <folder>/name.txt, with the address on the first line. A PDF is saved as it is and, where the program
 * pdftotext is installed, also as text. If a site answers 403 or shows a human check, use another source.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [dir, ...jobs] = process.argv.slice(2)
fs.mkdirSync(dir, { recursive: true })
const plain = (html) => html
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<\/(p|div|tr|li|h\d|td)>|<br\s*\/?>/gi, '\n')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#8377;|&#x20B9;/gi, '₹')
  .replace(/&#39;|&rsquo;|&lsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"')
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n')
await Promise.all(jobs.map(async (job) => {
  const cut = job.indexOf('=')
  const [name, url] = [job.slice(0, cut), job.slice(cut + 1)]
  const to = path.join(dir, name)
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(40000), redirect: 'follow' })
    const data = Buffer.from(await answer.arrayBuffer())
    if (data.subarray(0, 4).toString() === '%PDF') {
      fs.writeFileSync(to + '.pdf', data)
      const made = spawnSync('pdftotext', ['-layout', to + '.pdf', to + '.txt'])
      if (made.status === 0) fs.writeFileSync(to + '.txt', `URL: ${url}\n` + fs.readFileSync(to + '.txt', 'utf8'))
      console.log(name, answer.status, 'pdf', data.length, made.status === 0 ? 'text saved' : 'no text')
      return
    }
    const text = plain(data.toString('utf8'))
    fs.writeFileSync(to + '.txt', `URL: ${url}\n${text}`)
    console.log(name, answer.status, text.length)
  } catch (e) {
    console.log(name, 'FAILED', e.message)
  }
}))
