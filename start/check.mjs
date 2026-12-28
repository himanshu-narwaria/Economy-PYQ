/**
 * Uses the finished website like a student, in Chrome: chooses a subject, answers a question, comes back, takes the other one.
 *   in economy-app:  npm run site, then:  node ../start/check.mjs [address of the website] [folder for screenshots]
 * Without an address it checks economy-app/site, once from a small web server and once opened from the folder (file://).
 */
import fs from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const app = path.join(import.meta.dirname, '../economy-app')
const { chromium } = createRequire(path.join(app, 'package.json'))('playwright-core')
const site = path.join(app, 'site')
const args = process.argv.slice(2)
const given = args.find((a) => a.startsWith('http'))
const shots = args.find((a) => !a.startsWith('http'))
if (shots) fs.mkdirSync(shots, { recursive: true })

let passed = 0
let failed = 0
const check = (ok, name, detail = '') => {
  if (ok) return void passed++
  failed++
  console.log('FAIL', name, detail)
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
/** Like the real one: a folder without its last "/" is sent on to the address with it. */
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0])
  let file = path.join(site, url)
  if (!file.startsWith(site) || !fs.existsSync(file)) return void res.writeHead(404).end()
  if (fs.statSync(file).isDirectory()) {
    if (!url.endsWith('/')) return void res.writeHead(308, { location: url + '/' }).end()
    file = path.join(file, 'index.html')
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file))
})

const SUBJECTS = ['Economy', 'Polity']
const LAPTOP = { viewport: { width: 1280, height: 800 } }
const PHONE = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const browser = await chromium.launch({ channel: 'chrome' })

async function visit(name, home, options, colorScheme) {
  const context = await browser.newContext({ ...options, colorScheme })
  const page = await context.newPage()
  const wrong = []
  page.on('pageerror', (e) => wrong.push(e.message))
  // "aborted" only means that the next page was opened before this one had finished
  page.on('requestfailed', (r) => r.failure()?.errorText !== 'net::ERR_ABORTED' && wrong.push(`${r.failure()?.errorText} ${r.url()}`))
  page.on('response', (r) => r.status() >= 400 && wrong.push(r.status() + ' ' + r.url()))
  const shot = (what) => shots && page.screenshot({ path: path.join(shots, `${name}-${what}.png`) })
  const fits = async (what) => check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: ${what} fits the screen`)
  const doneToday = () => page.locator('.goal').innerText()
  const ready = () => page.locator('#main h1').waitFor()

  await page.goto(home)
  check((await page.locator('h1').innerText()) === 'What do you want to study?', name + ': the start page asks for the subject')
  check((await page.locator('a.subject').count()) === 2, name + ': two subjects')
  check(!/\{\{/.test(await page.content()), name + ': all numbers are filled in')
  check(await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('700 20px Lexend'))), name + ': its font is there')
  await fits('start page')
  await shot('start')

  for (const subject of SUBJECTS) {
    await page.locator('a.subject', { hasText: 'Open ' + subject }).click()
    await ready()
    check((await page.title()).endsWith(`${subject} Practice`), `${name}: ${subject} opens`, await page.title())
    check(/^0\b/.test(await doneToday()), `${name}: ${subject} starts at 0, whatever was answered in the other subject`, await doneToday())
    check((await page.locator('.to-subjects:visible').count()) === 1, `${name}: ${subject} shows the way back once`)
    await fits(subject)
    await shot(subject.toLowerCase())

    // one answer, then back to Today and to the start page
    await page.getByRole('button', { name: /^Start today/ }).first().click()
    await page.locator('.option').first().click()
    const commit = page.getByRole('button', { name: /^(Check|Sure|Submit)/ }).first()
    if (await commit.isVisible().catch(() => false)) await commit.click()
    await page.waitForTimeout(400)
    await page.evaluate(() => (location.hash = '#/'))
    await ready()
    await page.waitForFunction(() => /^1\b/.test(document.querySelector('.goal')?.innerText ?? ''), null, { timeout: 5000 }).catch(() => {})
    check(/^1\b/.test(await doneToday()), `${name}: ${subject} counts the answer`, await doneToday())
    await page.locator('.to-subjects:visible').click()
    await page.locator('a.subject').first().waitFor()
    check((await page.locator('h1').innerText()) === 'What do you want to study?', `${name}: back from ${subject}`)
  }
  // both have kept their own answer, also after a new start
  for (const subject of SUBJECTS) {
    await page.goto(home)
    await page.locator('a.subject', { hasText: 'Open ' + subject }).click()
    await ready()
    check(/^1\b/.test(await doneToday()), `${name}: ${subject} still has its one answer`, await doneToday())
  }

  // addresses from the time when Economy was the first page
  const old = await context.newPage()
  await old.goto(home + '#/tests')
  await old.waitForURL(/economy\/index\.html#\/tests$/)
  await old.locator('#main h1').waitFor()
  check(/^Tests · Economy/.test(await old.title()), name + ': an old bookmark still opens its screen', await old.title())
  if (home.startsWith('http'))
    for (const folder of ['economy', 'polity']) {
      await old.goto(home + folder)
      await old.locator('#main h1').waitFor()
      check(old.url().startsWith(`${home}${folder}/`), `${name}: /${folder} works without its last slash`, old.url())
    }
  check(!wrong.length, name + ': nothing went wrong on the way', wrong.slice(0, 4))
  await context.close()
}

const start = Date.now()
let web = given && given.replace(/\/?$/, '/')
if (!web) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  web = `http://127.0.0.1:${server.address().port}/`
}
const visits = [
  ['laptop', web, LAPTOP, 'light'],
  ['phone', web, PHONE, 'light'],
  ['phone-dark', web, PHONE, 'dark'],
]
if (!given) visits.push(['folder', pathToFileURL(path.join(site, 'index.html')).href, LAPTOP, 'dark'])
await Promise.all(visits.map((v) => visit(...v).catch((e) => check(false, v[0] + ': stopped', e.message.split('\n').slice(0, 3).join(' ')))))
await browser.close()
server.close()
console.log(`${passed} checks passed, ${failed} failed, ${Math.round((Date.now() - start) / 1000)} s`)
process.exit(failed ? 1 : 0)
