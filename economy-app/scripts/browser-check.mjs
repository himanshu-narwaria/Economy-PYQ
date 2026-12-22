/**
 * Opens the built app in Chrome the way a double-click does (file://) and uses it like a student.
 *   npm run build, then:  node scripts/browser-check.mjs [only=questions|screens|study|finding|tests|slips|looks] [folder for screenshots]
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

/** Open the app at these questions, as a set that was left part done (each tab keeps a copy of its own). */
const openSet = async (page, ids, kind = 'practice') => {
  await page.evaluate(
    (set) => {
      for (const copy of [sessionStorage, localStorage]) copy.setItem('eco-session', JSON.stringify(set))
    },
    { kind, title: 'Check', ids, index: 0, answered: {}, back: '/' },
  )
  await page.reload() // the app keeps the open set in memory
  await page.waitForSelector('main h1')
  await go(page, '/practice')
}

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
      if (q.statements) {
        const judge = await page.evaluate(() => {
          const card = document.querySelector('.q-card')
          const texts = [...card.querySelectorAll('.judge-text')]
          return {
            texts: texts.map((t) => t.textContent.replace(/\s+/g, ' ').trim()),
            cut: texts.some((t) => t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 4 || getComputedStyle(t).textOverflow === 'ellipsis'),
            narrow: Math.min(...texts.map((t) => t.getBoundingClientRect().width)),
            buttons: card.querySelectorAll('.judge-buttons button').length,
            // how often the first statement is on the screen
            times: card.textContent.replace(/\s+/g, '').split(texts[0].textContent.replace(/\s+/g, '')).length - 1,
          }
        })
        const n = q.statements.items.length
        check(judge.texts.length === n && judge.buttons === 2 * n, id + ' has two buttons for each statement', judge.buttons)
        check(!judge.cut && judge.texts.every((t) => !/…$|\.\.\.$/.test(t)), id + ' has no statement cut short')
        check(q.statements.kind === 'pairs' || judge.times === 1, id + ' prints its statements once', judge.times)
        check(judge.narrow >= 120, id + ' leaves its statements enough width', judge.narrow)
      }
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
        // opened from the page itself: a mouse click would wait a second for the scrolling to end, 750 times over
        await page.evaluate(() => document.querySelector('.sources summary').click())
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
  check((await page.locator('.nav-tab').allInnerTexts()).join() === 'Today,Questions,Tests,Revise,Me', 'five tabs')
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
      check(qs.length > 0 && r.see.trim() === `See all ${qs.length}`, 'question count of ' + t.id, r.see)
    }
    check((await page.locator('main h1').count()) === 1, 'one main heading on pillar ' + s.id)
    await page.getByRole('radio', { name: 'Most asked first' }).click()
    const first = await page.locator('.topic-title strong').first().innerText()
    const most = [...s.topics].sort((a, b) => count(b.id) - count(a.id))[0]
    check(first.includes(most.name), 'most asked first in pillar ' + s.id, first)
    await go(page, '/')
  }
  for (const r of ['/bank', '/tests', '/revision', '/me', '/practice']) {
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

/** Timed tests: one taken and submitted, one left until its time ran out, one abandoned. */
async function tests(page) {
  const dialogs = []
  page.on('dialog', (d) => (dialogs.push(d.message()), d.accept()))
  await page.clock.install({ time: new Date(2026, 11, 21, 9) })
  await page.goto(appUrl)
  await page.waitForSelector('.home h1')
  await go(page, '/tests')
  check((await page.locator('.test-card').count()) === 7, 'a mixed test and one for each pillar')
  const running = async () => (await saved(page)).mocks.at(-1)
  const at = (n) => page.getByRole('heading', { name: `Question ${n} of 25` }).waitFor()

  // from a pillar page to its test
  await go(page, '/pillar/2')
  await page.getByRole('link', { name: 'Timed test' }).click()
  await page.getByRole('button', { name: 'Not now' }).click()
  check((await page.locator('dialog').count()) === 0 && page.url().endsWith('#/tests'), '"Not now" closes the start box', page.url())
  await page.getByRole('button', { name: 'Start: Budget & Tax test' }).click()
  await page.getByRole('button', { name: 'Start the clock' }).click()
  await at(1)
  const list = (await running()).ids.map((id) => byId.get(id))
  check(list.length === 25 && list.every((q) => q.subject === '2' && q.answer), '25 questions of the pillar')
  check((await page.locator('.timer').innerText()) === '30:00', 'the clock starts at 30 minutes', await page.locator('.timer').innerText())
  check(!(await page.locator('.nav').isVisible()), 'no tab bar during a test on a phone')
  check((await page.locator('.answer-panel, .is-correct').count()) === 0, 'no answers during the test')

  // 12 right (the first a guess), 4 wrong, 9 blank; one marked for review; every statement of one question judged
  let judged = null
  for (const [i, q] of list.entries()) {
    await at(i + 1)
    check((await sideways(page)) <= 0, 'question of a test fits a phone', q.id)
    if (i < 16) {
      await page.clock.runFor(20_000)
      if (!judged && q.statements) {
        judged = q
        for (const [k, item] of q.statements.items.entries()) await page.locator('.judge-row').nth(k).locator(item.truth ? '.jb-t' : '.jb-f').click()
        if (!q.statements.disputed) check(await page.locator(`.option[data-choice="${q.answer}"]:not(.is-out)`).isVisible(), 'the right option is not struck out', q.id)
      }
      await page.keyboard.press(i < 12 ? q.answer : wrongOf(q))
      if (i === 0) await page.getByRole('button', { name: 'Guess' }).click()
      if (i === 1) await page.getByRole('button', { name: 'Mark for review' }).click()
    }
    if (i < 24) await page.keyboard.press('ArrowRight')
  }
  await page.getByRole('button', { name: 'All questions' }).click()
  check((await page.locator('dialog .pal.is-answered').count()) === 16, 'the list of questions shows what is answered')
  await page.getByRole('button', { name: 'Question 2, answered, marked for review' }).click()
  await at(2)

  // away and back: the answers stay and the clock has moved on
  await go(page, '/')
  await page.reload()
  await page.waitForSelector('.home h1')
  await page.clock.runFor(60_000)
  await page.getByRole('link', { name: /Test in progress/ }).click()
  await at(2)
  check(Object.keys((await running()).answers).length === 16, 'answers stay after a reload')
  const left = await page.locator('.timer').innerText()
  check(/^2[23]:\d\d$/.test(left), 'the clock kept running', left)
  await go(page, '/tests')
  check(await page.getByRole('button', { name: 'Start: Mixed test' }).isDisabled(), 'one test at a time')
  await page.locator('.continue').click()
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByRole('button', { name: 'Submit and see score' }).click()

  // the result: 12 × 2 − 4 × 0.67
  await page.getByRole('heading', { name: 'Below the cut-off rate this time' }).waitFor()
  const hero = await page.locator('.result-hero').innerText()
  check(hero.includes('21.33') && hero.includes('86.36 of 200') && hero.includes('21.59 of 50'), 'the score and what it is held against', hero.replace(/\s+/g, ' '))
  check((await page.locator('.stat-value').allInnerTexts()).join().startsWith('12,4,9,'), 'right, wrong and blank', (await page.locator('.stat-value').allInnerTexts()).join())
  const said = await page.locator('.insight-list').innerText()
  check(said.includes('Your 1 guess paid') && said.includes('19.33 instead of 21.33'), 'what the guess did', said)
  const p = await saved(page)
  check(p.attempts.length === 16 && p.attempts.every((a) => a.mode === 'mock'), 'the answers are saved', p.attempts.length)
  check(Object.values(p.q).filter((x) => x.srs).length === 5, 'wrong answers and the guess come back in revision', Object.values(p.q).filter((x) => x.srs).length)
  check((await sideways(page)) <= 0, 'the result fits a phone')
  await page.getByRole('button', { name: 'Review 9 blank' }).click()
  await page.waitForSelector('.answer-panel')
  check((await currentQuestion(page)).id === list[16].id, 'the review starts at the first blank one')
  await page.getByRole('link', { name: 'Exit' }).click()
  await page.getByRole('button', { name: 'Start the fix set' }).click()
  await page.waitForSelector('.practice')
  check((await currentQuestion(page)).total === 5, 'the fix set has the four wrong ones and the guess')
  await page.getByRole('link', { name: 'Exit' }).click()
  await page.waitForSelector('.result-hero')

  // a second one is left with nine answers; its time runs out while the app is closed
  const start = async (name) => {
    await go(page, '/tests')
    await page.getByRole('button', { name: 'Start: ' + name }).click()
    await page.getByRole('button', { name: 'Start the clock' }).click()
    await at(1)
  }
  await start('Mixed test')
  const mixed = (await running()).ids.map((id) => byId.get(id))
  check(new Set(mixed.map((q) => q.subject)).size === 6, 'the mixed test has all six pillars')
  check(!mixed.some((q) => list.indexOf(q) >= 0 && list.indexOf(q) < 16), 'and nothing answered before')
  for (const q of mixed.slice(0, 15)) {
    await page.keyboard.press(q.answer)
    await page.keyboard.press('ArrowRight')
  }
  await at(16)
  await page.goto('about:blank')
  await page.clock.setSystemTime(new Date(2026, 11, 21, 12))
  await page.goto(appUrl)
  await page.getByText('Your Mixed test ran out of time').waitFor()
  await page.getByRole('link', { name: 'See the result' }).click()
  await page.getByRole('heading', { name: 'At the cut-off rate' }).waitFor()
  check((await page.locator('.result-hero').innerText()).includes('30'), 'it was scored with the answers given')
  check((await page.locator('.stat').last().innerText()).includes('30 min'), 'and closed at the end of its time')
  await go(page, '/')
  check((await page.locator('.timed-out-note').count()) === 0, 'the notice goes once the result is seen')

  // a third runs out on screen with one answer: no verdict, and it can be thrown away
  await start('Mixed test')
  await page.keyboard.press('a')
  await page.clock.runFor(31 * 60_000)
  await page.getByRole('heading', { name: 'Too short to measure' }).waitFor()
  await page.getByRole('button', { name: 'Discard this test' }).click()
  await page.getByRole('heading', { name: 'Your tests so far' }).waitFor()
  check((await page.locator('table.data tbody tr').count()) === 2, 'a discarded test leaves the list')

  // a fourth is abandoned
  await start('Infrastructure test')
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByText('Abandon without scoring').click()
  await page.getByRole('heading', { name: 'Timed tests' }).waitFor()
  const end = await saved(page)
  const given = end.attempts.filter((a) => a.choice).length
  check(end.mocks.length === 2 && given === 31, 'nothing is left of the other two', `${end.mocks.length} tests, ${given} answers`)
  // the blank question that was looked at in the review: its answer has been seen, and that is remembered
  check(end.attempts.filter((a) => a.seen).map((a) => a.qid).join() === list[16].id, 'a blank question seen in a review is no longer untried')
  check(dialogs.length === 2, 'both asked first', dialogs.join(' | '))
  const keys = await page.evaluate(() => Object.keys(localStorage))
  check(keys.every((k) => k.startsWith('eco-')), 'everything is saved under this app’s own names', keys.join())
}

/** The slips and mishaps of real use: double taps, a note left unsaved, midnight, a changed clock. */
async function slips(page) {
  await page.clock.install({ time: new Date(2026, 11, 21, 9) })
  await page.goto(appUrl)
  await page.waitForSelector('.home h1')
  const set = news.filter((q) => q.statements?.kind === 'statements').slice(0, 3)
  const [one, two, three] = set
  const option = (c) => page.locator(`.option[data-choice="${c}"]`)
  const colour = (c) =>
    option(c).evaluate(async (o) => {
      await Promise.all(o.getAnimations().map((a) => a.finished)) // the colour fades in
      return getComputedStyle(o).backgroundColor
    })
  await openSet(page, set.map((q) => q.id))

  // the chosen option looks chosen, also while the mouse is still on it
  const pick = wrongOf(one)
  await option(pick).click()
  const under = await colour(pick)
  await option(one.answer).hover()
  const pointed = await colour(one.answer)
  check(under === (await colour(pick)) && under !== pointed, 'the chosen option has its own colour under the mouse', under + ' / ' + pointed)

  // a double-click marks a statement and does not take the mark off again; a second click later does
  const yes = page.locator('.jb-t').first()
  await yes.dblclick()
  check((await yes.getAttribute('aria-pressed')) === 'true', 'a double-click on ✓ leaves it on')
  await yes.click()
  check((await yes.getAttribute('aria-pressed')) === 'false', 'another click takes it off')

  // a note that was typed but not saved is there on coming back, and under its own question
  await page.locator('.conf-sure').click()
  await page.getByRole('button', { name: 'Add note' }).click()
  await page.locator('#note').fill('typed, not saved')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('heading', { name: 'Question 2 of 3' }).waitFor()
  check((await saved(page)).q[one.id].note === 'typed, not saved', 'a typed note is kept on leaving the question')
  await option(two.answer).click()
  await page.locator('.conf-sure').click()
  check((await page.locator('.note-preview, #note').count()) === 0, 'and does not move on to the next question')
  await page.getByRole('button', { name: 'Previous' }).click()
  check((await page.locator('.note-preview').innerText()) === 'typed, not saved', 'it shows on coming back')
  await page.getByRole('button', { name: 'Edit note' }).click()
  await page.locator('#note').fill('a slip')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  check((await saved(page)).q[one.id].note === 'typed, not saved', 'Cancel throws away what was typed')

  // recall mode: the button says and changes what is really on
  await openSet(page, [one.id], 'revision')
  await page.waitForSelector('.recall-gate')
  const recall = page.getByRole('button', { name: 'Recall mode' })
  check((await recall.getAttribute('aria-pressed')) === 'true', 'recall mode shows as on while the options are hidden')
  await recall.click()
  check((await page.locator('.option').count()) === 4 && (await recall.getAttribute('aria-pressed')) === 'false', 'one press shows the options')
  await recall.click()
  check((await page.locator('.option').count()) === 0, 'and one more hides them')

  // an answer that was only looked at: not untried any more, and a right answer later is no first try
  await openSet(page, [three.id], 'revision')
  await page.getByRole('button', { name: 'Just show the answer' }).click()
  await page.waitForSelector('.answer-panel')
  check((await saved(page)).attempts.filter((a) => a.qid === three.id && a.seen).length === 1, 'an answer that was shown is remembered')

  // the app stays open over midnight: the wrong answer is due
  await go(page, '/')
  check((await page.locator('.nav-tab .badge').count()) === 0, 'nothing due before midnight')
  await page.clock.runFor(15 * 3_600_000 + 60_000)
  check((await page.locator('.nav-tab .badge').innerText().catch(() => 'none')) === '1', 'one due after midnight, without a reload')

  // a timed test: double-clicks, and a computer clock that is set back
  await go(page, '/tests')
  await page.getByRole('button', { name: 'Start: Mixed test' }).click()
  await page.getByRole('button', { name: 'Start the clock' }).click()
  await page.getByRole('heading', { name: 'Question 1 of 25' }).waitFor()
  await option('b').dblclick()
  const sure = page.getByRole('button', { name: 'Sure', exact: true })
  await sure.dblclick()
  const test = (await saved(page)).mocks.at(-1)
  check(test.answers[test.ids[0]] === 'b' && test.confidence[test.ids[0]] === 'sure', 'double-clicks in a test keep the answer', JSON.stringify(test.answers))
  await page.clock.runFor(10 * 60_000)
  const before = await page.locator('.timer').innerText()
  await page.clock.setSystemTime(new Date(2026, 11, 21, 20))
  await page.clock.runFor(60_000)
  const after = await page.locator('.timer').innerText()
  check(/^(20:00|19:5\d)$/.test(before) && /^(19:00|18:5\d)$/.test(after), 'setting the clock back gives no more time', before + ' then ' + after)

  // the backup of the other app is refused, and says why
  await page.clock.setSystemTime(new Date(2026, 11, 22, 1))
  const other = path.join(tmp, 'other.json')
  fs.writeFileSync(other, JSON.stringify({ version: 1, attempts: [{ qid: '2024-csat-011', t: 1, choice: 'a', correct: true, confidence: 'sure', mode: 'practice' }], q: {}, mocks: [], settings: {} }))
  await go(page, '/me')
  const had = JSON.stringify((await saved(page)).attempts)
  await page.locator('input[type=file]').setInputFiles(other)
  await page.getByText(/another app|other app|Prelims PYQ/i).first().waitFor()
  check((await page.getByRole('button', { name: 'Merge into my progress' }).count()) === 0, 'there is nothing to press for it')
  check(JSON.stringify((await saved(page)).attempts) === had, 'and nothing changed')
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
    // a test: the list, the start box, a question, the list of questions, the result
    await go(page, '/tests')
    await picture('tests')
    await page.getByRole('button', { name: 'Start: Mixed test' }).click()
    await picture('test-start', false)
    await page.getByRole('button', { name: 'Start the clock' }).click()
    await page.waitForSelector('.mock-run')
    const inTest = (await saved(page)).mocks.at(-1).ids.map((id) => byId.get(id))
    for (const [i, q] of inTest.entries()) {
      if (i % 5 !== 4) await page.keyboard.press(i % 3 === 2 ? wrongOf(q) : q.answer)
      if (i % 5 !== 4) await page.getByRole('button', { name: ['Sure', 'Fairly sure', 'Guess'][i % 3], exact: true }).click()
      if (i === 6) await page.getByRole('button', { name: 'Mark for review' }).click()
      if (i === 7) await picture('test-question', false)
      if (i < 24) await page.keyboard.press('ArrowRight')
    }
    if (viewport.width < 800) {
      await page.getByRole('button', { name: 'All questions' }).click()
      await picture('test-list', false)
      await page.locator('.modal').getByRole('button', { name: 'Close' }).click()
    }
    await page.getByRole('button', { name: 'Submit', exact: true }).click()
    await picture('test-submit', false)
    await page.getByRole('button', { name: 'Submit and see score' }).click()
    await page.waitForSelector('.result-hero')
    await picture('test-result')
    await go(page, '/tests')
    await picture('tests-after')
    // a statement question, before and after the answer
    const st = upsc.find((q) => q.statements && q.quick && q.year === 2024)
    const show = async (q, what) => {
      await go(page, '/')
      await openSet(page, [q.id])
      await page.waitForSelector('.practice .q-card')
      // the test above may by chance have had this question: got wrong there, it hides its options first
      const gate = page.getByRole('button', { name: 'Show options' })
      if (await gate.count()) await gate.click()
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
    open({ viewport: PHONE }, tests),
    open({}, slips),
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
