/**
 * Opens the built app in Chrome the way a double-click does (file://) and uses it like a student.
 *   npm run build, then:  node scripts/browser-check.mjs [only=questions|screens|study|finding|looks] [folder for screenshots]
 * Each part has its own browser profile, so they run side by side. All of it takes under a minute.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const only = process.argv.find((a) => a.startsWith('only='))?.slice(5)
const shots = process.argv.slice(2).find((a) => !a.startsWith('only='))
const appUrl = pathToFileURL(path.join(root, 'dist/index.html')).href
const opener = pathToFileURL(path.join(root, '../Open Economy Practice.html')).href
const PREFIX = 'window.__ECO_BANK__='
const file = fs.readFileSync(path.join(root, 'dist/data/bank.js'), 'utf8')
const bank = JSON.parse(file.slice(file.indexOf(PREFIX) + PREFIX.length).replace(/;\s*$/, ''))
const byId = new Map(bank.questions.map((q) => [q.id, q]))
const upsc = bank.questions.filter((q) => q.kind === 'upsc')
const news = bank.questions.filter((q) => q.kind === 'new')

const LAPTOP = { width: 1280, height: 800 }
const PHONE = { width: 360, height: 740 }
let failed = 0
let passed = 0
const check = (ok, name, detail = '') => {
  if (ok) passed++
  else {
    failed++
    console.log('FAIL', name, detail)
  }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })

async function open(options, use) {
  if (only && use.name !== only) return
  const phone = options.viewport === PHONE ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}
  const context = await browser.newContext({ viewport: LAPTOP, colorScheme: 'light', acceptDownloads: true, ...phone, ...options })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errors.push(m.text()))
  page.on('requestfailed', (r) => errors.push('not loaded: ' + r.url()))
  const outside = []
  page.on('request', (r) => /^https?:/.test(r.url()) && outside.push(r.url()))
  page.setDefaultTimeout(8000)
  try {
    await use(page, context)
  } catch (e) {
    check(false, use.name + ' stopped', String(e.message).split('\n').slice(0, 6).join(' | '))
    if (shots) await page.screenshot({ path: path.join(shots, 'stopped-' + use.name + '.png') }).catch(() => {})
  }
  check(errors.length === 0, use.name + ': no errors in the console', errors.slice(0, 3).join(' | '))
  check(outside.length === 0, use.name + ': nothing is asked from the internet', outside.slice(0, 3).join(' '))
  await context.close()
}

const go = async (page, route) => {
  await page.evaluate((r) => void (location.hash = r), route)
  await page.waitForFunction((r) => location.hash === '#' + r && !!document.querySelector('main h1'), route)
}
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('eco-progress-v1') ?? 'null'))
const wrongOf = (q) => ['a', 'b', 'c', 'd'].find((c) => c !== q.answer && !q.alsoAccepted?.includes(c))
const currentQuestion = (page) =>
  page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('eco-session'))
    return s && { id: s.ids[s.index], index: s.index, total: s.ids.length }
  })

/** Every one of the questions, on a phone screen: opens, fits, and the app agrees with the answer key. */
function everyQuestion(from, to) {
  return async function questions(page) {
    await page.goto(appUrl)
    await page.waitForSelector('.home h1')
    const ids = bank.questions.map((q) => q.id).slice(from, to)
    await page.evaluate((list) => {
      localStorage.setItem('eco-session', JSON.stringify({ kind: 'practice', title: 'All', ids: list, index: 0, answered: {}, back: '/', startedAt: Date.now() }))
    }, ids)
    await go(page, '/practice')
    for (const [n, id] of ids.entries()) {
      const q = byId.get(id)
      await page.getByText(`Question ${n + 1} of ${ids.length}`, { exact: true }).waitFor({ state: 'attached' })
      const pick = q.answer ?? 'a'
      await page.keyboard.press(pick)
      const sticksOut = await page.evaluate(() => {
        const card = document.querySelector('.q-card').getBoundingClientRect()
        const out = [...document.querySelectorAll('.q-card button')].find((b) => b.getBoundingClientRect().right > card.right - 8)
        return out ? out.textContent : ''
      })
      await page.keyboard.press('1')
      const got = await page.evaluate((sticksOut) => {
        const panel = document.querySelector('.answer-panel')
        return {
          verdict: panel?.querySelector('.verdict')?.textContent,
          options: [...document.querySelectorAll('.option')].map((o) => o.textContent.trim().length > 2),
          right: [...document.querySelectorAll('.option.is-correct')].map((o) => o.dataset.choice).join(''),
          explanation: (panel?.querySelector('.explanation')?.textContent ?? '').length,
          raw: /\*\*|undefined|\[object/.test(document.querySelector('.q-card').innerText),
          wide: document.documentElement.scrollWidth - window.innerWidth,
          out: sticksOut,
          chip: document.querySelector('.q-meta .year-chip, .q-meta .options-badge')?.textContent,
        }
      }, sticksOut)
      const scored = q.answer && q.answerStatus !== 'dropped'
      const good = [q.answer, ...(q.alsoAccepted ?? [])].filter(Boolean).sort().join('')
      check(got.verdict === (scored ? 'Correct' : 'Not scored'), id + ' verdict', got.verdict)
      check(!scored || got.right === good, id + ' marked answer', got.right + ' instead of ' + good)
      check(got.options.length === 4 && got.options.every(Boolean), id + ' has four options')
      check(got.explanation > 80, id + ' has an explanation')
      check(!got.raw, id + ' has no stray marks in its text')
      check(got.wide <= 0, id + ' fits a phone', got.wide + ' px too wide')
      check(!got.out, id + ' keeps its buttons inside the card', got.out)
      check(got.chip === (q.kind === 'new' ? 'New question, not from UPSC' : `UPSC ${q.year} · Q${q.number}`), id + ' label', got.chip)
      if (q.kind === 'new') {
        await page.locator('.sources summary').click()
        const src = await page.evaluate(() => ({
          facts: document.querySelectorAll('.sources li').length,
          dated: /Checked on/.test(document.querySelector('.sources').innerText),
          bad: [...document.querySelectorAll('.sources a')].map((a) => a.href).filter((h) => !/^https?:\/\/\S+[^\s.,;:)]$/.test(h)).join(' '),
          wide: document.documentElement.scrollWidth - window.innerWidth,
        }))
        check(src.facts === q.facts.length, id + ' shows its sources', src.facts)
        check(src.dated === !!q.asOf, id + ' shows the day its facts were checked')
        check(!src.bad, id + ' has clean links', src.bad)
        check(src.wide <= 0, id + ' sources fit a phone', src.wide + ' px too wide')
      }
      await page.keyboard.press('ArrowRight')
    }
    await page.getByText('Excellent set').waitFor()
    const p = await saved(page)
    check(p.attempts.length === ids.length, 'every answer is saved', p.attempts.length)
  }
}

/** The counts on every screen against the data. */
async function screens(page) {
  await page.goto(opener)
  await page.waitForSelector('.home h1')
  check(page.url().startsWith(appUrl), 'the opener file opens the app', page.url())
  check((await page.title()) === 'Today · Economy Practice', 'title', await page.title())
  check((await page.locator('.nav-tab').allInnerTexts()).join() === 'Today,Questions,Revise,Me', 'four tabs')
  const bars = await page.locator('.hot-row').first().locator('.spark i').evaluateAll((list) => list.map((i) => i.getBoundingClientRect()).filter((r) => r.width > 2 && r.height > 1).length)
  check(bars === 11, 'the year bars show', bars)
  const cards = await page.locator('.subject-card').allInnerTexts()
  check(cards.length === 6, 'six pillars on Today', cards.length)
  for (const [i, s] of bank.taxonomy.subjects.entries()) {
    const n = bank.questions.filter((q) => q.subject === s.id && q.answer && q.answerStatus !== 'dropped').length
    check(cards[i].includes(s.name) && cards[i].includes(`${s.topics.length} chapters`) && cards[i].includes(`${n} questions`), 'card of pillar ' + s.id, cards[i])
    await page.locator('.subject-card').nth(i).click()
    await page.waitForSelector('.subject-page h1')
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll('.topic-card')].map((li) => ({
        name: li.querySelector('.topic-title strong').textContent.trim(),
        asked: li.querySelector('.topic-top').textContent,
        points: li.querySelectorAll('.book-points li').length,
        see: li.querySelector('a.btn')?.textContent ?? '',
        empty: !!li.querySelector('.chapter-empty'),
      })),
    )
    check(rows.length === s.topics.length, `pillar ${s.id} shows its chapters`, rows.length)
    for (const [j, t] of s.topics.entries()) {
      const qs = bank.questions.filter((q) => q.topic === t.id)
      const asked = qs.filter((q) => q.kind === 'upsc').length
      const r = rows[j]
      check(r.name === `${t.id} ${t.name}`, 'chapter name ' + t.id, r.name)
      check(r.points === t.points.length, 'topics of chapter ' + t.id, r.points)
      check(asked ? r.asked.includes(`${asked}`) : /not asked yet/i.test(r.asked), 'asked count of ' + t.id, r.asked)
      check(qs.length ? r.see.trim() === `See all ${qs.length}` : r.empty, 'question count of ' + t.id, r.see)
    }
    check((await page.locator('main h1').count()) === 1, 'one main heading on pillar ' + s.id)
    await page.getByRole('radio', { name: 'Most asked first' }).click()
    const first = await page.locator('.topic-title strong').first().innerText()
    const most = [...s.topics].sort((a, b) => count(b.id) - count(a.id))[0]
    check(first.includes(most.name), 'most asked first in pillar ' + s.id, first)
    await go(page, '/')
  }
  for (const r of ['/bank', '/revision', '/me', '/practice']) {
    await go(page, r)
    check((await page.locator('main h1').count()) === 1, 'one main heading on ' + r)
  }
  await go(page, '/no-such-screen')
  check(await page.locator('.home').isVisible(), 'an unknown address shows Today')
}
const count = (topic) => upsc.filter((q) => q.topic === topic).length

/** Today's set from the welcome to the end, then the mistakes come back the next day. */
async function study(page, context) {
  await context.addInitScript(() => {
    if (localStorage.getItem('pyq-progress-v1')) return
    localStorage.setItem('pyq-progress-v1', '{"from":"the UPSC app"}')
    localStorage.setItem('pyq-theme', 'dark')
  })
  await page.clock.install({ time: new Date(2026, 11, 21, 9) })
  await page.goto(appUrl)
  await page.waitForSelector('.home h1')
  check((await page.evaluate(() => document.documentElement.dataset.theme)) === undefined, 'the other app’s theme is not used')
  await page.getByRole('button', { name: 'Got it' }).click()
  check((await page.locator('.welcome').count()) === 0, 'the welcome goes away')
  await page.getByRole('button', { name: 'Start today' }).click()
  await page.waitForSelector('.practice')
  const wrong = []
  for (let i = 0; i < 20; i++) {
    const now = await currentQuestion(page)
    const q = byId.get(now.id)
    check(now.index === i && now.total === 20, 'question ' + (i + 1) + ' of 20', JSON.stringify(now))
    // the first three wrong and sure, the fourth guessed right, the fifth skipped, the rest right and sure
    if (i === 4) {
      await page.getByRole('button', { name: 'Skip' }).click()
      continue
    }
    const pick = i < 3 ? wrongOf(q) : q.answer
    await page.locator(`.option[data-choice="${pick}"]`).click()
    await page.locator(i === 3 ? '.conf-guess' : '.conf-sure').click()
    const verdict = await page.locator('.verdict').innerText()
    check(i < 3 ? verdict.startsWith('Wrong. The answer is') && verdict.includes(`(${q.answer})`) : verdict === 'Correct', 'verdict ' + (i + 1), verdict)
    if (i < 3) wrong.push(q.id)
    if (i === 0) {
      await page.getByRole('button', { name: 'Mixed up' }).or(page.locator('.why-chips .chip').nth(1)).first().click()
      await page.getByRole('button', { name: 'View original page' }).click()
      const img = page.locator('.modal img')
      await img.waitFor()
      await page.waitForFunction(() => document.querySelector('.modal img')?.naturalWidth > 0)
      check(true, 'the original page opens')
      await page.locator('.modal').getByRole('button', { name: 'Close' }).click()
      await page.getByRole('button', { name: 'Add note' }).click()
      await page.locator('#note').fill('a note of mine')
      await page.getByRole('button', { name: 'Save note' }).click()
      await page.getByRole('button', { name: 'Report an error' }).click()
      await page.locator('#flag').fill('a test flag')
      await page.getByRole('button', { name: 'Save flag' }).click()
      await page.getByRole('button', { name: 'Bookmark', exact: true }).click()
    }
    if (i === 9) {
      // leaving in the middle and coming back
      await page.reload()
      await page.waitForSelector('.practice .verdict')
      check((await currentQuestion(page)).index === 9, 'a reload keeps the place in the set')
    }
    await page.getByRole('button', { name: i === 19 ? 'Finish' : 'Next' }).click()
  }
  await page.locator('.summary h1').waitFor()
  const facts = (await page.locator('.summary-facts').innerText()).replace(/\s+/g, ' ')
  check(/16 right 3 wrong 1 skipped 1 lucky guess/.test(facts), 'the result', facts)
  await page.getByRole('button', { name: 'Done' }).click()
  await page.waitForSelector('.home h1')
  check((await page.locator('.goal').innerText()).includes('19'), 'answered today', await page.locator('.goal').innerText())
  check(/3\s*My mistakes/.test(await page.locator('.quick').innerText()), 'my mistakes tile')
  check((await page.locator('.nav-tab .badge').count()) === 0, 'nothing due on the same day')

  // the next day
  await page.clock.setFixedTime(new Date(2026, 11, 22, 9))
  await page.reload()
  await page.waitForSelector('.home h1')
  check((await page.locator('.nav-tab .badge').innerText()) === '4', 'four due the next day')
  await go(page, '/revision')
  check((await page.locator('.hero-number').innerText()) === '4', 'due today on Revise')
  await page.getByRole('button', { name: 'Start revision' }).click()
  await page.waitForSelector('.recall-gate')
  check((await page.locator('.option').count()) === 0, 'revision hides the options first')
  const first = await currentQuestion(page)
  check(wrong.includes(first.id), 'a confident mistake comes first', first.id)
  await page.getByRole('button', { name: 'Show options' }).click()
  await page.locator(`.option[data-choice="${byId.get(first.id).answer}"]`).click()
  await page.locator('.conf-sure').click()
  check((await saved(page)).q[first.id].srs.box === 1, 'a right answer moves it one step up')
  await page.getByRole('link', { name: 'Exit' }).click()
  await page.waitForSelector('main h1')

  // Me: numbers, backup, delete and undo
  await go(page, '/me')
  check(/Flag|flagged/i.test(await page.locator('main').innerText()) && (await page.locator('main').innerText()).includes('a test flag'), 'the flag is listed on Me')
  const wait = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export progress' }).click()
  const download = await wait
  check(/^economy-practice-progress-.*\.json$/.test(download.suggestedFilename()), 'backup file name', download.suggestedFilename())
  const backup = path.join(tmp, 'backup.json')
  await download.saveAs(backup)
  check(JSON.parse(fs.readFileSync(backup, 'utf8')).attempts.length === 21, 'the backup holds every answer')
  page.on('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Delete all my progress' }).click()
  await page.getByText('All progress deleted.').waitFor()
  check((await saved(page)).attempts.length === 0, 'delete all')
  await page.getByRole('button', { name: 'Undo the reset' }).click()
  await page.getByText('Undone: your progress is back').waitFor()
  check((await saved(page)).attempts.length === 21, 'undo brings it back')
  await page.getByRole('button', { name: 'Delete all my progress' }).click()
  await page.getByText('All progress deleted.').waitFor()
  await page.locator('input[type=file]').setInputFiles(backup)
  await page.getByRole('button', { name: 'Merge into my progress' }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('eco-progress-v1')).attempts.length === 21)
  const back = await saved(page)
  check(back.q[wrong[0]]?.note === 'a note of mine' && back.q[wrong[0]]?.bookmarked === true, 'the backup brings the note and the bookmark back')
  check((await page.evaluate(() => localStorage.getItem('pyq-progress-v1'))) === '{"from":"the UPSC app"}', 'the UPSC app’s progress is untouched')
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith('eco-') && !k.startsWith('pyq-')))
  check(keys.length === 0, 'every saved key has this app’s own name', keys.join())
}

/** Finding questions, and a new question as step 2 of the plan will add them (in a copy, not in the data). */
async function finding(page) {
  const copy = path.join(tmp, 'copy')
  fs.mkdirSync(path.join(copy, 'data'), { recursive: true })
  fs.copyFileSync(path.join(root, 'dist/index.html'), path.join(copy, 'index.html'))
  fs.cpSync(path.join(root, 'dist/assets'), path.join(copy, 'assets'), { recursive: true })
  const made = {
    id: 'n63-1', kind: 'new', stem: 'A made-up question, only for this check?', options: { a: 'One', b: 'Two', c: 'Three', d: 'Four' },
    answer: 'b', answerStatus: 'ai-checked', subject: '6', topic: '63', format: 'direct', explanation: 'Only for this check.',
    point: '63.1', asOf: '2026-12-21', facts: [{ claim: 'A fact.', basis: 'Example source (https://example.org/page).' }],
  }
  const rest = bank.questions.filter((q) => q.kind === 'upsc')
  fs.writeFileSync(path.join(copy, 'data/bank.js'), PREFIX + JSON.stringify({ ...bank, questions: [...rest, made] }) + ';')

  await page.goto(pathToFileURL(path.join(copy, 'index.html')).href)
  await page.waitForSelector('.home h1')
  // the list follows a click a moment later: wait for the number, then report what is there
  const lists = async (n, name) => {
    const shown = () => page.locator('.result-bar strong').innerText()
    await page.waitForFunction((want) => document.querySelector('.result-bar strong')?.textContent === want, String(n), { timeout: 3000 }).catch(() => {})
    check((await shown()) === String(n), name, await shown())
  }
  await go(page, '/bank')
  await lists(upsc.length + 1, 'all questions listed')
  await page.getByRole('button', { name: 'Asked by UPSC' }).click()
  await lists(upsc.length, 'asked by UPSC')
  await page.getByRole('button', { name: 'New questions' }).click()
  await lists(1, 'new questions')
  await page.locator('.q-row').first().click()
  await page.waitForSelector('.practice')
  check((await page.locator('.q-meta').innerText()).includes('New question, not from UPSC'), 'a new question says it is not from UPSC')
  check(/not asked yet/i.test(await page.locator('.q-meta').innerText()), 'a new question does not add to “Asked”')
  await page.keyboard.press('b')
  await page.keyboard.press('2')
  check((await page.locator('.status-note').innerText()).includes('AI-written'), 'a new question says who wrote it')
  await page.getByText('Facts and sources (1)').click()
  check((await page.locator('.sources a').getAttribute('href')) === 'https://example.org/page', 'the source is a link')
  check((await page.locator('.sources').innerText()).includes('Checked on'), 'the day it was checked')
  check((await page.getByRole('button', { name: 'View original page' }).count()) === 0, 'no original page for a new question')
  await page.getByRole('link', { name: 'Exit' }).click()
  await page.waitForSelector('.result-bar')
  check(page.url().includes('kind=new'), 'Exit goes back to the same list')
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await page.locator('.filter-grid select').nth(0).selectOption('1')
  await lists(upsc.filter((q) => q.subject === '1').length, 'pillar filter')
  await page.locator('.filter-grid select').nth(1).selectOption('10')
  await lists(count('10'), 'chapter filter')
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await page.getByLabel('Search the text').fill('neem urea')
  await page.waitForFunction(() => document.querySelector('.result-bar strong')?.textContent === '1')
  await page.getByLabel('Search the text').fill('zzzz')
  await page.getByText('No questions match these filters.').waitFor()
}

/** Every screen at phone and laptop width, light and dark; pictures when a folder is given. */
const look = (name, viewport, colorScheme) =>
  async function looks(page) {
    await page.goto(appUrl)
    await page.waitForSelector('.home h1')
    const picture = async (what, fullPage = true) => {
      const over = await sideways(page)
      check(over <= 0, `${what} fits (${name})`, over + ' px too wide')
      if (!shots) return
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(450) // the entry animations
      await page.screenshot({ path: path.join(shots, `${name}-${what}.png`), fullPage })
    }
    await picture('today-first')
    // some history: 45 answers over a few days, a third of them wrong
    await page.evaluate(
      ({ qs }) => {
        const day = 86400000
        const now = Date.now()
        const today = Math.floor((now - new Date().getTimezoneOffset() * 60000) / day)
        const attempts = []
        const q = {}
        qs.forEach((x, i) => {
          const wrong = i % 3 === 0
          const t = now - (4 - Math.floor(i / 10)) * day
          attempts.push({ qid: x.id, t, choice: wrong ? x.wrong : x.answer, correct: !wrong, confidence: ['sure', 'fair', 'guess'][i % 5 === 4 ? 2 : i % 2], mode: 'practice', ...(wrong ? { why: ['unknown', 'confused', 'misread'][i % 4] ?? 'unknown' } : {}) })
          if (wrong) q[x.id] = { srs: { box: 0, due: today, ...(i % 2 ? {} : { hot: true }) }, u: t }
        })
        q[qs[1].id] = { bookmarked: true, u: now }
        localStorage.setItem('eco-progress-v1', JSON.stringify({ version: 1, attempts, q, mocks: [], savedAt: now, settings: {} }))
      },
      { qs: upsc.filter((q) => q.answer && q.answerStatus === 'official').filter((_, i) => i % 4 === 0).slice(0, 45).map((q) => ({ id: q.id, answer: q.answer, wrong: wrongOf(q) })) },
    )
    await page.reload()
    await page.waitForSelector('.quick')
    await picture('today')
    await go(page, '/pillar/1')
    await picture('pillar', false)
    await page.locator('.book-points summary').first().click()
    await picture('pillar-book', false)
    await go(page, '/pillar/6')
    await picture('pillar-6')
    await go(page, '/bank')
    await picture('questions', false)
    if (viewport.width < 800) {
      await page.getByRole('button', { name: /^Filters/ }).click()
      await picture('filters', false)
      await page.locator('.modal').getByRole('button', { name: 'Close' }).click()
    }
    await go(page, '/revision')
    await picture('revise')
    await go(page, '/me')
    await picture('me')
    // a statement question, before and after the answer
    const st = upsc.find((q) => q.statements && q.quick && q.year === 2024)
    const show = async (q, what) => {
      await go(page, '/')
      await page.evaluate((id) => {
        localStorage.setItem('eco-session', JSON.stringify({ kind: 'practice', title: 'Check', ids: [id], index: 0, answered: {}, back: '/', startedAt: Date.now() }))
      }, q.id)
      await page.reload() // the app keeps the open set in memory
      await page.waitForSelector('main h1')
      await go(page, '/practice')
      await page.locator(`.option[data-choice="${wrongOf(q)}"]`).click()
      await picture('question' + what, false)
      await page.locator('.conf-sure').click()
      if (q.kind === 'new') await page.locator('.sources summary').click()
      await picture('answer' + what)
    }
    await show(st, '')
    // one new question of each type
    for (const type of new Set(news.map((q) => q.format))) await show(news.findLast((q) => q.format === type), '-new-' + type)
  }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eco-check-'))
if (shots) fs.mkdirSync(shots, { recursive: true })
const started = Date.now()
try {
  // the questions are shared between several pages: about 45 each, and never more pages than half the processor cores, or ten
  const parts = Math.max(1, Math.min(10, Math.floor(os.availableParallelism() / 2), Math.ceil(bank.questions.length / 45)))
  const share = Math.ceil(bank.questions.length / parts)
  await Promise.all([
    ...Array.from({ length: parts }, (_, i) => open({ viewport: PHONE }, everyQuestion(i * share, (i + 1) * share))),
    open({}, screens),
    open({}, study),
    open({}, finding),
  ])
  await Promise.all([
    open({ viewport: PHONE }, look('phone-light', PHONE, 'light')),
    open({ viewport: PHONE, colorScheme: 'dark' }, look('phone-dark', PHONE, 'dark')),
    open({}, look('laptop-light', LAPTOP, 'light')),
    open({ colorScheme: 'dark' }, look('laptop-dark', LAPTOP, 'dark')),
  ])
} finally {
  await browser.close()
  fs.rmSync(tmp, { recursive: true, force: true })
}
console.log(`${passed} checks passed, ${failed} failed, ${Math.round((Date.now() - started) / 1000)} s`)
process.exitCode = failed ? 1 : 0
