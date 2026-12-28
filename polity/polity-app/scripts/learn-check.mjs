/**
 * Opens the built app in Chrome the way a double-click does (file://) and learns with it: a chapter in recall mode,
 * memory cards, the search, what changed, the "Last day" list, and a backup with cards in it.
 *   npm run build, then:  node scripts/learn-check.mjs [only=learn|keys|taps|search|backup|lastday|labels|after|letters|fits|unwritten] [dist=another/dist] [folder for screenshots]
 * It uses whatever notes are in the build. Without those of a chapter with a table, a trap and cards it can only check
 * that the screens say so.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { bankFile, readBankFile } from './build-bank.mjs'
import { savedFile, sixAtOnce } from './windows.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const option = (name) => args.find((a) => a.startsWith(name + '='))?.slice(name.length + 1)
const only = option('only')
const dist = path.resolve(option('dist') ?? path.join(root, 'dist'))
const shots = args.find((a) => !/^(only|dist)=/.test(a))
const appUrl = pathToFileURL(path.join(dist, 'index.html')).href
const bank = readBankFile(fs.readFileSync(path.join(dist, 'data/bank.js'), 'utf8'))

const chapters = bank.taxonomy.subjects.flatMap((s) => s.topics.map((t) => ({ ...t, unit: s, notes: bank.notes?.[t.id] })))
const written = chapters.filter((c) => c.notes)
const cards = written.flatMap((c) => (c.notes.cards ?? []).map((k) => ({ ...k, chapter: c })))
const cardById = new Map(cards.map((c) => [c.id, c]))
/** the chapter used for the lesson: the one with most in it */
const main = written.filter((c) => c.notes.tables?.length && c.notes.traps?.length && c.notes.cards?.length >= 6).sort((a, b) => b.notes.points.length - a.notes.points.length)[0]
const bare = (t) => t.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()
/** the bold parts of a key point that say what is asked: what it begins with, and a bold part before a colon that begins a sentence */
const asksIn = (t) =>
  [...t.matchAll(/\*\*([^*]+)\*\*(:?)/g)]
    .filter((m) => !t.slice(0, m.index).trim() || (/[.!?]["”’')*]*\s+["“‘'(]*$/.test(t.slice(0, m.index)) && (m[2] || m[1].trim().endsWith(':'))))
    .map((m) => bare(m[1]))
const cells = (c) => c.notes.tables.reduce((n, t) => n + t.rows.reduce((m, r) => m + r.slice(1).filter((x) => x.trim()).length, 0), 0)

const LAPTOP = { width: 1280, height: 800 }
const PHONE = { width: 360, height: 740 }
const MORNING = new Date(2026, 11, 28, 9)
const day = (n) => new Date(MORNING.getTime() + n * 86_400_000)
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polity-learn-'))
if (shots) fs.mkdirSync(shots, { recursive: true })

const turn = sixAtOnce()
const open = (options, use) => (only && use.name !== only ? undefined : turn(() => openNow(options, use)))
async function openNow(options, use) {
  const phone = options.viewport === PHONE ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}
  const context = await browser.newContext({ viewport: LAPTOP, colorScheme: 'light', acceptDownloads: true, ...phone, ...options })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errors.push(m.text()))
  page.on('requestfailed', (r) => errors.push('not loaded: ' + r.url()))
  page.on('request', (r) => /^https?:/.test(r.url()) && errors.push('asked from the internet: ' + r.url()))
  page.setDefaultTimeout(8000)
  try {
    await use(page, context)
  } catch (e) {
    check(false, use.name + ' stopped', String(e.message).split('\n').slice(0, 6).join(' | '))
    if (shots) await page.screenshot({ path: path.join(shots, 'stopped-' + use.name + '.png') }).catch(() => {})
  }
  check(errors.length === 0, use.name + ': no errors in the console', errors.slice(0, 3).join(' | '))
  await context.close()
}

const start = async (page, at = MORNING) => {
  await page.clock.install({ time: at })
  await page.goto(appUrl)
  await page.waitForSelector('main h1')
}
/** Goes to a screen and waits until that one is drawn: the address alone changes before the page does. */
const go = async (page, route) => {
  await page.evaluate((r) => void (location.hash = r), route)
  await page.waitForFunction((r) => document.querySelector('main')?.dataset.screen === r && !!document.querySelector('main h1'), route)
}
/** Reads something until it is as it should be, for three seconds at most, and gives back what it was at last. */
const until = async (read, ok) => {
  for (const end = Date.now() + 3000; ; await new Promise((next) => setTimeout(next, 40))) {
    const got = await read()
    if (ok(got) || Date.now() > end) return got
  }
}
const counts = async (locator, n, name) => {
  const got = await until(() => locator.count(), (x) => x === n)
  check(got === n, name, `${got} instead of ${n}`)
}
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('polity-progress-v1') ?? '{"q":{},"attempts":[]}'))
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
/** What can be read on the page right now: the text of what is not hidden. */
const readable = (page, selector) => page.locator(selector).evaluateAll((list) => list.map((el) => getComputedStyle(el.querySelector('.hid-text') ?? el).visibility === 'visible'))
const picture = async (page, name) => shots && (await page.screenshot({ path: path.join(shots, name + '.png') }))

/** A chapter in recall mode, by mouse and by keyboard, then the tick, the questions and the way back. */
async function learn(page) {
  await start(page)
  await go(page, '/learn')
  await counts(page.locator('.learn-row'), chapters.length, 'Learn lists every chapter')
  await page.getByRole('radio', { name: 'Most asked first' }).click()
  await page.locator('.learn-unit').first().waitFor({ state: 'detached' })
  const asked = (await page.locator('.learn-row .heat-chip').allInnerTexts()).map((t) => Number(t.match(/\d+/)?.[0] ?? 0))
  check(asked.every((n, i) => !i || n <= asked[i - 1]), 'most asked first', asked.join())
  await page.locator(`.learn-row[href="#/chapter/${main.id}"]`).click()
  await page.waitForSelector('.chapter h1')
  check((await page.locator('h1').count()) === 1 && (await page.locator('h1').innerText()).includes(main.name), 'the chapter opens')
  check(!!(await until(() => saved(page), (p) => p.q['ch' + main.id]?.first)).q['ch' + main.id]?.first, 'the chapter counts as opened')
  check((await page.locator('.hid').count()) === 0, 'nothing is hidden before recall mode is on')
  const text = bare(await page.locator('.learn-main').innerText())
  const missing = [...main.notes.points.map((p) => p.text), ...main.notes.traps.flatMap((x) => [x.wrong, x.right])].map(bare).filter((t) => !text.includes(t))
  check(!missing.length, 'every key point and trap is on the page', missing.slice(0, 2).join(' | '))
  check(!text.includes('**'), 'no stray stars in the notes')

  const sw = page.getByRole('switch', { name: 'Recall mode' })
  await sw.click()
  check((await sw.getAttribute('aria-checked')) === 'true', 'recall mode is on')
  await counts(page.locator('.hid-cell'), cells(main), 'recall mode hides every cell after the first column')
  await counts(page.locator('.hid-block'), main.notes.traps.length, 'and the truth of every trap')
  const hidden = await page.locator('.hid').count()
  check(hidden > cells(main) + main.notes.traps.length, 'and key words of the points', hidden)
  // what is asked can always be read: the label of each point, and something beside every blank
  const seen = await page.locator('.points > li').evaluateAll((list) =>
    list.map((li) => {
      const copy = li.querySelector('.point-text').cloneNode(true)
      copy.querySelectorAll('.hid').forEach((b) => b.replaceWith(' ___ '))
      return [li.id, copy.textContent.replace(/\s+/g, ' ').trim()]
    }),
  )
  const lost = seen.filter(([id, text]) => asksIn(main.notes.points.find((p) => p.id === id).text).some((l) => !text.includes(l)) || text.startsWith('___ :'))
  check(!lost.length, 'recall mode leaves the labels in sight', lost.slice(0, 2).join(' | '))
  const blind = seen.filter(([, text]) => text.split(/[.?!] /).some((part) => part.includes('___') && !/[\p{L}\d]/u.test(part.replace(/_|\b(the|an?)\b/gi, ''))))
  check(!blind.length, 'no sentence is all blank', blind.slice(0, 2).join(' | '))
  check((await readable(page, '.hid')).every((x) => !x), 'what is hidden cannot be read')
  const count = () => page.locator('.recall-count').innerText().then(bare)
  check((await count()).startsWith(`0 of ${hidden}`), 'the count starts at none', await count())

  // one tap shows one thing and moves nothing
  const third = page.locator('.hid').nth(2)
  await third.scrollIntoViewIfNeeded()
  const where = () => page.evaluate(() => [scrollY, document.documentElement.scrollHeight, ...[...document.querySelectorAll('.hid')].slice(0, 8).flatMap((b) => [b.getBoundingClientRect().x, b.getBoundingClientRect().y])].join())
  const before = await where()
  check((await third.getAttribute('aria-expanded')) === 'false' && /hidden/i.test(await third.getAttribute('aria-label')), 'a hidden word says so to a screen reader')
  await third.click()
  check((await third.getAttribute('aria-expanded')) === 'true' && (await readable(page, '.hid')).filter(Boolean).length === 1, 'a tap shows one')
  check((await where()) === before, 'nothing moves when a word is shown')
  // keyboard: Tab to the next one, Space shows it, Space hides it again
  await page.keyboard.press('Tab')
  const focused = () => page.evaluate(() => [...document.querySelectorAll('.hid')].indexOf(document.activeElement))
  check((await focused()) === 3, 'Tab goes to the next hidden word', await focused())
  await page.keyboard.press('Space')
  check((await count()).startsWith('2 of'), 'Space shows it', await count())
  await page.keyboard.press('Space')
  check((await count()).startsWith('1 of'), 'Space hides it again', await count())
  await picture(page, 'recall')
  await page.getByRole('button', { name: 'Show all' }).click()
  check((await readable(page, '.hid')).every(Boolean), 'Show all shows all')
  await page.getByRole('button', { name: 'Hide all' }).click()
  check((await readable(page, '.hid')).every((x) => !x), 'Hide all hides all')
  // a table cell says which row and column it is
  const cell = await page.locator('.hid-cell').first().getAttribute('aria-label')
  check(cell.includes(bare(main.notes.tables[0].rows[0][0])), 'a hidden cell names its row', cell)

  // recall mode stays on for the next chapter; the tick is kept
  await page.getByLabel('I have learnt this chapter').check()
  check((await saved(page)).q['ch' + main.id].mastered === true, 'the tick is saved')
  await page.reload()
  await page.waitForSelector('.chapter h1')
  check(await page.getByLabel('I have learnt this chapter').isChecked(), 'the tick is there after a reload')
  check((await page.getByRole('switch').getAttribute('aria-checked')) === 'true', 'recall mode stays on')
  await page.getByRole('switch').click()
  await page.getByRole('button', { name: /^Now practise/ }).click()
  await page.waitForSelector('.practice .q-card')
  const set = await page.evaluate(() => JSON.parse(localStorage.getItem('polity-session')).ids)
  const topicOf = new Map(bank.questions.map((q) => [q.id, q.topic]))
  check(set.length > 0 && set.length <= 10 && set.every((id) => topicOf.get(id) === main.id), 'ten questions of this chapter', set.join())
  await page.getByRole('link', { name: 'Exit' }).click()
  await page.waitForSelector('.chapter h1')

  // the other two tabs, in the address
  await page.locator('.page-tabs button', { hasText: 'Topics' }).click()
  await counts(page.locator('.topic-row'), main.points.length, 'every topic of the chapter is listed')
  check(page.url().endsWith('?tab=topics'), 'the tab is in the address', page.url())
  await counts(page.locator('.topic-row .tag'), main.points.filter((p) => p.added).length, 'topics that are not in the book say so')
  const practise = page.locator('.topic-row .btn').first()
  if (await practise.count()) {
    await practise.click()
    await page.waitForSelector('.practice .q-card')
    const on = await page.evaluate(() => JSON.parse(localStorage.getItem('polity-session')).ids)
    const points = new Set(on.map((id) => bank.questions.find((q) => q.id === id).point))
    check(points.size === 1 && main.points.some((p) => p.id === [...points][0]), 'Practise takes the questions of one topic', [...points].join())
    await page.getByRole('link', { name: 'Exit' }).click()
    await page.waitForSelector('.topic-row')
  }
  await page.locator('.page-tabs button', { hasText: 'Questions' }).click()
  await page.waitForSelector('.set-row')
  await page.getByRole('link', { name: 'See the list and filter it in Questions' }).click()
  await page.waitForSelector('.result-bar')
  const n = bank.questions.filter((q) => q.topic === main.id && !q.held).length
  const listed = await until(() => page.locator('.result-bar strong').innerText(), (t) => t === String(n))
  check(listed === String(n), 'the list in Questions is this chapter’s', `${listed} instead of ${n}`)
  await go(page, '/learn')
  check((await page.locator(`.learn-row[href="#/chapter/${main.id}"]`).innerText()).includes('learnt'), 'Learn shows the chapter as learnt')
}

/** The card on the screen, from the words on it. */
const cardOnScreen = async (page) => {
  const front = bare(await page.locator('.flash-front').innerText())
  return cards.find((c) => bare(c.front) === front)
}

/** A round of cards with keys, and what is due one day and one week later. */
async function keys(page) {
  await start(page)
  await go(page, '/cards')
  const kinds = new Set(cards.map((c) => c.type)).size
  const units = new Set(cards.map((c) => c.chapter.unit.id)).size
  await counts(page.locator('.drill-row'), kinds + units, 'a drill for each kind and unit')
  const size = Math.min(15, cards.length)
  await page.getByRole('link', { name: 'Start' }).click()
  await page.waitForSelector('.flash-front')
  check((await page.locator('.session-title').innerText()).includes(`0 of ${size} done`), 'a round of fifteen', await page.locator('.session-title').innerText())
  const missed = await cardOnScreen(page)
  check((await page.locator('.flash-answer').count()) === 0, 'the answer is not there before it is asked for')
  // 1 and 2 do nothing before the answer is shown
  await page.keyboard.press('2')
  check((await cardOnScreen(page)).id === missed.id, 'no judging before the answer is seen')
  await page.keyboard.press('Space')
  check(bare(await page.locator('.flash-back').innerText()).includes(bare(missed.back)), 'Space shows the answer', missed.id)
  await picture(page, 'card')
  await page.keyboard.press('1')
  const order = [missed.id]
  while (await page.locator('.flash-front').count()) {
    order.push((await cardOnScreen(page)).id)
    if (order.length > 60) break
    await page.keyboard.press('Space')
    await page.keyboard.press('2')
  }
  check(order.length === size + 1 && order.indexOf(missed.id, 1) === Math.min(5, size), 'the card not known comes again after four others', order.join())
  const end = await page.locator('.round-end').innerText()
  check(end.includes(`${size - 1} of ${size} known at once`) && end.includes(bare(missed.front)), 'the end shows what was missed', end.slice(0, 80))
  const p = await saved(page)
  check(p.attempts.length === 0 && order.every((id) => p.q[id]?.srs), 'the cards are saved, and are not answers to questions', p.attempts.length)
  await page.getByRole('link', { name: 'Done' }).click()
  await page.waitForSelector('.cards-page')
  check((await page.locator('.cards-today').innerText()).includes(`${size} cards today`), '“15 cards today”', (await page.locator('.cards-today').innerText()).replace(/\n/g, ' '))
  await counts(page.locator('.cards-today .btn'), 0, 'no more than fifteen new cards in a day')
  // enough cards keep the streak without a question
  await go(page, '/')
  const streak = (await page.locator('.streak').innerText()).replace(/\s+/g, ' ')
  check(streak.startsWith(size >= 10 ? '1 day' : '0 day'), 'a day with ten cards keeps the streak', streak)
  check(/^0\D/.test((await page.locator('.goal').innerText()).trim()), 'and is no answer to a question')
  await go(page, '/cards')

  // the next day: the missed card is due; a week later the others are too
  const due = async (n) => {
    await page.clock.setSystemTime(day(n))
    await page.reload()
    await page.waitForSelector('.cards-page')
    return Number((await page.locator('.cards-today h2').innerText()).match(/^(\d+) cards? (?:is|are) due/)?.[1] ?? 0)
  }
  check((await due(1)) === 1, 'the next day one card is due')
  const badge = await page.locator('.nav-tab', { hasText: 'Cards' }).locator('.badge').innerText()
  check(badge === '1', 'the tab says so', badge)
  await page.locator('.cards-today .btn').click()
  await page.waitForSelector('.flash-front')
  check((await cardOnScreen(page)).id === missed.id, 'the due card comes first')
  await page.getByRole('link', { name: 'Exit' }).click()
  await page.waitForSelector('.cards-page')
  check((await due(7)) === size, 'a week later all are due')
}

/** Cards on a phone, with the thumb; a reload in the middle; undo; a drill of one kind; the cards of a chapter. */
async function taps(page) {
  /* Presses a button and, as soon as it is there, the one that takes its place: a double tap, on however slow a computer. */
  const doubleTap = (first, second) =>
    page.evaluate(
      ([a, b]) =>
        new Promise((done) => {
          const find = (name) => [...document.querySelectorAll('button')].find((el) => el.textContent.trim().startsWith(name))
          find(a).click()
          const look = () => {
            const next = find(b)
            if (!next) return requestAnimationFrame(look)
            next.click()
            done()
          }
          look()
        }),
      [first, second],
    )
  const settled = () => page.waitForTimeout(450)
  await start(page)
  await go(page, `/chapter/${main.id}`)
  await page.getByRole('link', { name: /^Go through its/ }).tap()
  await page.waitForSelector('.flash-front')
  const total = main.notes.cards.length
  check((await page.locator('.session-title').innerText()).includes(`of ${total} done`), 'the chapter’s cards, all of them')
  check((await page.locator('.nav').count()) === 0 || !(await page.locator('.nav').isVisible()), 'a card has the whole phone')
  const show = page.getByRole('button', { name: 'Show answer' })
  const box = await show.boundingBox()
  check(box.height >= 56 && box.y + box.height <= PHONE.height && box.y > PHONE.height * 0.7, 'the button is large and under the thumb', JSON.stringify(box))
  const first = await cardOnScreen(page)
  await settled()
  // the second tap of a double tap falls on a button that has only just appeared: it judges nothing
  await doubleTap('Show answer', 'Knew it')
  const [no, yes] = [page.getByRole('button', { name: 'Not yet' }), page.getByRole('button', { name: 'Knew it' })]
  await page.waitForTimeout(100)
  check((await cardOnScreen(page)).id === first.id && (await yes.isVisible()) && !(await saved(page)).q[first.id]?.srs, 'a double tap on “Show answer” does not judge the card')
  await settled()
  for (const b of [await no.boundingBox(), await yes.boundingBox()]) check(b.height >= 56 && b.width >= 140 && b.y + b.height <= PHONE.height, 'both answers are large', JSON.stringify(b))
  await doubleTap('Knew it', 'Show answer')
  await page.waitForTimeout(100)
  const second = await cardOnScreen(page)
  check(second.id !== first.id, 'the next card')
  check((await page.locator('.flash-answer').count()) === 0, 'nor does a double tap on “Knew it” show the next answer')
  await page.reload()
  await page.waitForSelector('.flash-front')
  check((await cardOnScreen(page)).id === second.id && (await page.locator('.session-title').innerText()).includes('1 of'), 'a reload goes on where it was')
  await page.getByRole('button', { name: 'Undo' }).tap()
  check((await cardOnScreen(page)).id === first.id && !(await saved(page)).q[first.id]?.srs, 'Undo takes the last answer back')
  await settled()
  await no.tap()
  check((await saved(page)).q[first.id].srs.box === 0, 'and it can be answered anew')
  await page.getByRole('link', { name: 'Exit' }).tap()
  await page.waitForSelector('.chapter h1')
  await go(page, '/cards')
  await page.locator('.drill-row', { hasText: 'Not yet known' }).tap()
  await page.waitForSelector('.flash-front')
  check((await cardOnScreen(page)).id === first.id, 'the drill of what is not yet known')
}

/** The search, and what changed after the book. */
async function search(page) {
  await start(page)
  await go(page, '/learn')
  const field = page.getByLabel('Search the notes')
  // an Article that a key point names
  const point = main.notes.points.find((p) => /Article \d+/.test(bare(p.text)))
  const article = bare(point.text).match(/Article \d+/)[0]
  await field.fill(article)
  await page.locator('.hit').first().waitFor()
  const number = article.split(' ')[1]
  const marked = await page.locator('.hits li').evaluateAll((list, n) => list.filter((li) => ![...li.querySelectorAll('mark')].some((m) => m.textContent.startsWith(n))).length, number)
  check(marked === 0, `every place found for “${article}” shows it`, marked)
  const all = page.getByRole('button', { name: /^Show all/ })
  if (await all.count()) await all.click()
  const hit = page.locator(`.hit[href*="at=${point.id}&"]`)
  check((await hit.count()) === 1, 'the key point is found', point.id)
  await picture(page, 'search')
  await hit.click()
  await page.waitForSelector('.is-found')
  await page.waitForTimeout(100)
  const seen = await page.evaluate((id) => {
    const el = document.getElementById(id)
    const r = el.getBoundingClientRect()
    return { found: el.classList.contains('is-found'), marks: el.querySelectorAll('mark').length, inside: r.top > 60 && r.top < innerHeight, focus: document.activeElement === el }
  }, point.id)
  check(seen.found && seen.marks > 0 && seen.inside && seen.focus, 'it opens at the place, outlined and marked', JSON.stringify(seen))
  await page.goBack()
  await page.waitForSelector('.hit')
  check((await field.inputValue()) === article, 'Back finds the search again')
  // and so it does when the place was opened before the typing had settled, or another tab was
  await field.fill('')
  await go(page, '/learn')
  await page.evaluate((text) => {
    const input = document.querySelector('.note-search input')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return new Promise((done) => {
      const look = () => {
        const hit = document.querySelector('.hit')
        if (hit) done(hit.click())
        else requestAnimationFrame(look)
      }
      look()
    })
  }, article)
  await page.waitForFunction(() => location.hash.startsWith('#/chapter/') && document.querySelector('main').dataset.screen.startsWith('/chapter/'))
  await page.waitForTimeout(400)
  check(page.url().includes('#/chapter/'), 'a place opened at once stays open', page.url())
  await page.goBack()
  const again = await until(() => field.inputValue().catch(() => ''), (t) => t === article)
  check(again === article, 'and Back still finds the search', again)
  await field.fill('zzzz')
  await page.getByText('Nothing found for “zzzz”. Check the spelling').waitFor()
  await field.fill('zzzz yyyy')
  await page.getByText('Nothing in the notes has all of these words.').waitFor()
  // a note that has the words in its heading comes before one that only mentions them
  const headed = written.flatMap((c) => c.notes.points).find((p) => /^\*\*[^*]*\bArticle \d+[^*]*\*\*/.test(p.text))
  if (headed) {
    const what = headed.text.match(/Article \d+/)[0]
    await field.fill(what)
    await page.locator('.result-line').waitFor()
    const top = await until(() => page.locator('.hits li').first().innerText().catch(() => ''), (t) => t.includes(what))
    const heads = [...written.flatMap((c) => [c.name, ...c.notes.points.map((p) => p.text.match(/^\*\*([^*]+)/)?.[1] ?? ''), ...c.notes.tables.map((t) => t.title)])].filter((h) => new RegExp(what.replace('Article', 'Articles?') + '\\b').test(h))
    check(heads.some((h) => bare(top).includes(bare(h))), `“${what}” finds first what has it in its heading`, top.slice(0, 120))
  }

  // what changed: all of the notes, newest first
  const total = written.reduce((n, c) => n + (c.notes.changes?.length ?? 0), 0)
  await go(page, '/learn')
  if (total) {
    const link = await page.locator('.learn-links a[href="#/changes"]').innerText()
    check(link.includes(`${total} change`), 'Learn says how many changes there are', link.replace(/\n/g, ' '))
  }
  await go(page, '/changes')
  const change = page.locator('.change')
  await counts(change, total, 'every change of the notes is listed, and nothing else')
  // years going down, then "Date not known", then "Still to come"
  const heads = await page.locator('.change-log h2').allInnerTexts()
  const rank = (h) => (Number(h) ? Number(h) : h === 'Date not known' ? 0 : -1)
  check(heads.every((h, i) => !i || rank(h) < rank(heads[i - 1])), 'newest first, what is still to come at the end', heads.join())
  check(heads.every((h) => !(Number(h) > new Date(bank.builtAt).getFullYear())), 'nothing from the future among what has happened', heads.join())
  const chips = page.locator('.chips .chip')
  if ((await chips.count()) > 1) {
    await chips.nth(1).click()
    await counts(change, Number((await chips.nth(1).innerText()).match(/\((\d+)\)/)[1]), 'the filter by unit')
    await chips.first().click()
    await counts(change, total, 'and back to all')
  }
  // past questions: apart from the chapters, and closed until the question is answered
  const past = bank.questions.filter((q) => q.explanation?.includes('**What changed since:**'))
  const items = page.locator('.past-change')
  await counts(items, past.length, 'the past questions a change has touched')
  if (past.length) {
    const today = past.filter((q) => /if asked today/i.test(q.explanation)).length
    const name = (await items.first().locator('h3').innerText()).match(/(\d{4}) Q(\d+)/)
    const q = past.find((x) => x.year === Number(name[1]) && x.number === Number(name[2]))
    check(!today || /if asked today/i.test(q.explanation), 'first one with an answer for today', q.id)
    const text = items.first().locator('p')
    check(!(await text.isVisible()), 'what changed is not shown before the question is answered')
    await items.first().locator('summary').click()
    check(await text.isVisible(), 'a tap shows it')
    await items.first().getByRole('button', { name: /^Open UPSC/ }).click()
    await page.waitForSelector('.practice .q-card')
    check(!(await page.locator('.q-card').innerText()).includes('What changed since'), 'nor on the question itself')
    await page.keyboard.press(q.answer)
    await page.keyboard.press('1')
    check((await page.locator('.q-card').innerText()).includes('What changed since'), 'the answer says it')
    await page.getByRole('link', { name: 'Exit' }).click()
    await page.waitForSelector('.past-change')
    await counts(items.first().locator('details'), 0, 'once answered it is open')
    check(await text.isVisible(), 'and can be read')
  }
  if (total) {
    await page.locator('.change-from a').first().click()
    await page.waitForSelector('.chapter h1')
  }
}

/** "Many think", "In fact", "Before", "Now": each stands beside one block of text, also when some of its words are bold. */
async function labels(page) {
  await start(page)
  const bold = (c) => [...c.notes.traps.map((x) => x.wrong + x.right), ...(c.notes.changes ?? []).map((g) => g.before + g.now)].filter((t) => t.includes('**')).length
  const most = [...written].sort((a, b) => bold(b) - bold(a))[0]
  for (const width of [1366, 700]) {
    await page.setViewportSize({ width, height: 800 })
    for (const route of [`/chapter/${most.id}`, '/changes', '/last-day']) {
      await go(page, route)
      const rows = page.locator('.trap-wrong, .trap-right, .change p:has(.change-label)')
      if (route === '/changes' && !written.some((c) => c.notes.changes?.length)) continue
      await rows.first().waitFor()
      const broken = await rows.evaluateAll((list) =>
        list.filter((row) => {
          const parts = [...row.childNodes].filter((n) => n.textContent.trim())
          const [label, text] = parts.map((n) => n.getBoundingClientRect?.())
          return parts.length !== 2 || !text || text.left < label.right || [...row.querySelectorAll('strong, mark')].some((b) => b.getBoundingClientRect().left < text.left - 1)
        }).map((row) => row.textContent.slice(0, 80)),
      )
      check(!broken.length, `${route} at ${width} px: no word leaves its sentence`, `${broken.length} broken: ${broken[0]}`)
      const first = page.locator('.trap, .change').first()
      await first.scrollIntoViewIfNeeded()
      await picture(page, `labels-${width}${route.replace(/\W+/g, '-')}`)
    }
  }
}

/** Opens a set the way the app does, and answers its question wrong. */
const wrongAnswer = async (page, q) => {
  await page.evaluate((id) => {
    for (const copy of [sessionStorage, localStorage]) copy.setItem('polity-session', JSON.stringify({ kind: 'practice', title: "Today's set", ids: [id], index: 0, answered: {}, back: '/' }))
  }, q.id)
  await page.reload()
  await page.waitForSelector('main h1')
  await go(page, '/practice')
  await page.locator(`.option[data-choice="${['a', 'b', 'c', 'd'].find((c) => c !== q.answer && !q.alsoAccepted?.includes(c))}"]`).click()
}

/** After a wrong answer: the reason first, and what the numbers mean. */
async function after(page) {
  await start(page)
  const q = bank.questions.find((x) => x.kind === 'upsc' && x.answer && x.quick?.moves?.length && /\+0\.\d\d/.test(x.quick.unsure ?? '') && bank.notes?.[x.topic])
  if (!q) return
  await wrongAnswer(page, q)
  await page.locator('.conf-sure').click()
  const order = ['.verdict', '.explanation', '.read-again', '.why-chips', '.quick-solve', '.tools']
  const at = await page.evaluate((list) => list.map((s) => document.querySelector('.answer-panel ' + s)?.getBoundingClientRect().top ?? -1), order)
  check(at.every((y, i) => y >= 0 && (!i || y > at[i - 1])), 'verdict, explanation, the note, why, quick solve', q.id + ' ' + at.map(Math.round).join())
  const quick = await page.locator('.quick-solve').innerText()
  check(/worth \+0\.\d\d marks on average/.test(quick) && !/\+0\.\d\d(?! marks on average)/.test(quick) && quick.includes('Method:') && !quick.includes('Move:'), '“+0.67” says that it means marks', quick.match(/.{30}\+0\.\d\d.{0,25}/)?.[0])
  // the recall button says the same before and after a visit to the notes
  const recall = page.getByRole('button', { name: 'Recall mode' })
  const says = async () => `${await recall.innerText()} ${await recall.getAttribute('aria-pressed')}`
  const was = await says()
  check(/\boff\b/.test(was), 'the recall button says on or off', was)
  await page.locator('.read-again').click()
  await page.waitForSelector('.chapter h1')
  await page.goBack()
  await page.waitForSelector('.answer-panel')
  check((await says()) === was, 'and the same after a visit to the notes', `${was}, then ${await says()}`)
  await page.setViewportSize(PHONE)
  check(/\boff\b/.test(await recall.innerText()), 'also on a phone', await recall.innerText())
  // a word that is in no question
  await go(page, '/bank')
  await page.getByLabel('Search the text').fill('goverment')
  await page.getByText('No question has “goverment”. Check the spelling, or clear the search.').waitFor()
}

/** Larger letters set in the browser, on a phone and on a laptop: everything grows, nothing is cut, and the question stays in sight. */
async function letters() {
  if (only && only !== 'letters') return
  const q = bank.questions.find((x) => x.kind === 'upsc' && x.answer && x.statements && bank.notes?.[x.topic]) ?? bank.questions[0]
  // a new one too: its label is long, and so are its options
  const long = bank.questions.filter((x) => x.kind === 'new' && !x.held).sort((a, b) => JSON.stringify(b.options).length - JSON.stringify(a.options).length)[0]
  await Promise.all(
    [24, 32].map((size) => turn(async () => {
      const large = await chromium.launch({ channel: 'chrome', headless: true, args: ['--blink-settings=defaultFontSize=' + size] })
      try {
        for (const [name, options] of [['phone', { viewport: PHONE, isMobile: true, hasTouch: true }], ['laptop', { viewport: LAPTOP }]]) {
          const page = await (await large.newContext(options)).newPage()
          page.setDefaultTimeout(8000)
          const where = `letters of ${size} px on a ${name}: `
          await start(page)
          const fits = async (what) => {
            const out = await page.evaluate(() =>
              [...document.querySelectorAll('body *')]
                .filter((el) => {
                  const r = el.getBoundingClientRect()
                  if (!r.width || r.right <= document.documentElement.clientWidth + 1 || el.closest('.sr-only')) return false
                  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).overflowX !== 'visible') return false
                  return true
                })
                .map((el) => el.textContent.trim().slice(0, 40)),
            )
            check(!out.length, where + what + ' fits', out.at(-1))
          }
          check(parseFloat(await page.evaluate(() => getComputedStyle(document.body).fontSize)) > size, where + 'the text grows')
          await wrongAnswer(page, q)
          await page.waitForTimeout(400)
          await picture(page, `letters-${size}-${name}`)
          const bar = await page.locator('.commit').evaluate((el) => ({ share: el.getBoundingClientRect().height / innerHeight, sticky: getComputedStyle(el).position === 'sticky' }))
          check(!bar.sticky || bar.share < 0.34, where + 'the answer bar leaves the question in sight', JSON.stringify(bar))
          const cut = await page.locator('.commit .btn, .session-bar .btn, .session-bar .truncate').evaluateAll((list) => list.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent))
          check(!cut.length, where + 'no button is cut', cut.join())
          await fits('the question')
          const inSight = async (what) => {
            const buttons = await page.locator('.commit-buttons .btn').evaluateAll((list) => list.map((el) => el.getBoundingClientRect()).map((r) => [Math.round(r.top), Math.round(r.bottom), innerHeight]))
            check(buttons.length === 3 && buttons.every(([top, bottom, height]) => top >= 0 && bottom <= height), where + what + ': after a pick the three buttons are on the screen', JSON.stringify(buttons))
          }
          await inSight('UPSC’s question')
          if (long) {
            await wrongAnswer(page, long)
            await page.waitForTimeout(100)
            await fits('a new question')
            await inSight('a new question')
            await wrongAnswer(page, q)
          }
          await page.locator('.conf-fair').click()
          await fits('the answer')
          await picture(page, `letters-${size}-${name}-answer`)
          for (const route of [`/chapter/${written[0]?.id ?? 15}`, '/learn', '/changes', '/last-day', '/cards', '/cards/round', '/bank', '/']) {
            await go(page, route)
            await fits(route)
          }
          // the next morning: "1 day streak · practise today" stands beside the ring of the goal
          await page.clock.setFixedTime(new Date(MORNING.getTime() + 24 * 3600_000))
          await page.reload()
          await page.waitForSelector('main h1')
          check(/practise today/.test(await page.locator('.hello').innerText()), where + 'the streak asks for today')
          await fits('Today on the next morning')
        }
      } catch (e) {
        check(false, 'letters stopped', String(e.message).split('\n').slice(0, 4).join(' | '))
      } finally {
        await large.close()
      }
    })),
  )
}

/** Cards, ticks and all through a backup file, into an emptied app and into one that has more. */
async function backup(page) {
  await start(page)
  await go(page, `/chapter/${main.id}`)
  await page.getByLabel('I have learnt this chapter').check()
  await go(page, `/cards/round?chapter=${main.id}`)
  const met = []
  for (const key of ['1', '2', '2', '1']) {
    met.push((await cardOnScreen(page)).id)
    await page.keyboard.press('Space')
    await page.keyboard.press(key)
  }
  const before = (await saved(page)).q
  await go(page, '/me')
  const { text } = await savedFile(page, page.getByRole('button', { name: 'Export progress' }))
  const copy = path.join(tmp, 'cards.json')
  fs.writeFileSync(copy, text)
  page.on('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Delete all my progress' }).click()
  await page.getByText('All progress deleted.').waitFor()
  check(Object.keys((await saved(page)).q).length === 0, 'delete takes the cards too')
  await go(page, '/cards')
  check(/^0 of/.test(await page.locator('.cards-page .section-head .muted').first().innerText()), 'no card is known then')

  // one card answered before the backup is merged in: it is kept as well
  const other = main.notes.cards.map((c) => c.id).find((id) => !met.includes(id))
  await page.clock.setSystemTime(new Date(MORNING.getTime() + 3_600_000))
  await go(page, `/cards/round?chapter=${main.id}`)
  let now = await cardOnScreen(page)
  while (now.id !== other) {
    // on to the card that was not in the backup
    await page.evaluate(() => sessionStorage.removeItem('polity-card-round'))
    await page.keyboard.press('Space')
    await page.keyboard.press('2')
    now = await cardOnScreen(page)
  }
  await page.keyboard.press('Space')
  await page.keyboard.press('2')
  const mine = (await saved(page)).q
  await go(page, '/me')
  await page.locator('input[type=file]').setInputFiles(copy)
  await page.getByRole('button', { name: 'Merge into my progress' }).click()
  await page.waitForFunction((id) => !!JSON.parse(localStorage.getItem('polity-progress-v1')).q[id]?.mastered, 'ch' + main.id)
  const after = (await saved(page)).q
  check(after['ch' + main.id].mastered === true, 'the tick comes back')
  check(met.every((id) => after[id]?.srs && after[id].first === before[id].first), 'the cards of the backup come back with their first day', met.join())
  check(after[other]?.srs?.box === mine[other].srs.box, 'the card answered meanwhile is kept')
  const p = await saved(page)
  check(p.attempts.length === 0, 'and none of them became an answer', p.attempts.length)
}

/** The "Last day" list: what is on it, recall mode, ticks, paper, and the offer before the exam. */
async function lastday(page) {
  await start(page, new Date(2027, 4, 10, 9))
  const offer = page.locator('.home a[href="#/last-day"]')
  await counts(offer, 1, 'Today offers the list in the last three weeks')
  await go(page, '/last-day')
  const items = written.filter((c) => c.notes.points?.length || c.notes.traps?.length)
  await counts(page.locator('.last-day-chapter'), items.length, 'every chapter with notes is on the list')
  const points = items.reduce((n, c) => n + Math.min(4, c.notes.points.length), 0)
  const traps = items.reduce((n, c) => n + Math.min(2, c.notes.traps?.length ?? 0), 0)
  await counts(page.locator('.points > li'), points, 'the first four points of each')
  await counts(page.locator('.trap'), traps, 'and the first two traps')
  await page.getByRole('switch', { name: 'Recall mode' }).click()
  check((await readable(page, '.hid')).every((x) => !x), 'recall mode works here too')
  await page.getByLabel('Gone through').first().check()
  const ticks = await until(() => page.locator('.last-day-count').innerText(), (t) => t.startsWith('1 of'))
  check(ticks.startsWith('1 of'), 'the ticks are counted', ticks)
  await page.emulateMedia({ media: 'print' })
  check((await readable(page, '.hid')).every(Boolean), 'on paper nothing is hidden')
  check(!(await page.locator('.nav').isVisible()) && !(await page.locator('.recall-bar').isVisible()), 'no buttons on paper')
  if (shots) await page.pdf({ path: path.join(shots, 'last-day.pdf'), format: 'A4', preferCSSPageSize: true })
  await page.emulateMedia({ media: 'screen' })
  await page.getByRole('radio', { name: 'Tables' }).click()
  const tables = written.reduce((n, c) => n + (c.notes.tables?.length ?? 0), 0)
  await counts(page.locator('.compare'), tables, 'all comparison tables')
  await page.reload()
  await page.waitForSelector('.last-day h1')
  await page.getByRole('radio', { name: 'Points and traps' }).click()
  await page.getByRole('button', { name: 'Show again' }).waitFor()
}

/** Every new screen on a phone of 360 px, light or dark: nothing sticks out, nothing is too small to hit. */
const fits = (scheme) =>
  async function fits(page) {
    await start(page)
    await page.evaluate(() => sessionStorage.setItem('polity-notes-recall', 'on'))
    await page.reload()
    await page.waitForSelector('main h1')
    const tabs = await page.locator('.nav-tab').allInnerTexts()
    check([...tabs].sort().join() === 'Cards,Learn,Me,Questions,Revise,Tests,Today', 'seven tabs', tabs.join())
    const routes = ['/learn', '/learn?order=asked', '/learn?q=article', '/cards', '/cards/round', '/changes', '/last-day', '/last-day?show=tables']
    for (const c of scheme === 'dark' ? [main] : chapters) routes.push(`/chapter/${c.id}`, `/chapter/${c.id}?tab=topics`, `/chapter/${c.id}?tab=questions`)
    for (const route of routes) {
      await go(page, route)
      if (route === '/learn?q=article') await page.locator('.result-line').waitFor()
      const got = await page.evaluate(() => {
        const small = [...document.querySelectorAll('main .btn, main .chip, main .page-tabs button, main .switch, main .learn-row, main .hit, main .drill-row, main .set-row, .nav-tab')].find((el) => {
          const r = el.getBoundingClientRect()
          return r.width > 0 && (r.height < 43.5 || r.width < 43.5)
        })
        // text wider than its own box, outside the tables that scroll by themselves
        const cut = [...document.querySelectorAll('main p, main li, main h1, main h2, main h3, main strong')].find((el) => !el.closest('.table-wrap') && el.getBoundingClientRect().right > innerWidth + 1)
        return {
          h1: document.querySelectorAll('main h1').length,
          small: small && `${small.textContent.trim().slice(0, 30)} ${Math.round(small.getBoundingClientRect().height)} px`,
          cut: cut?.textContent.slice(0, 40),
          raw: /\*\*|undefined|\[object|NaN/.test(document.querySelector('main').innerText),
        }
      })
      check((await sideways(page)) <= 0 && !got.cut, `${route} fits a phone`, got.cut ?? '')
      check(got.h1 === 1, `${route} has one heading`, got.h1)
      check(!got.small, `${route} has no small targets`, got.small)
      check(!got.raw, `${route} has no stray marks`)
      if (!/chapter\/(?!15)/.test(route)) await picture(page, `${scheme}${route.replace(/[^\w]+/g, '-')}`)
    }
  }

/** While no notes are written: every screen opens and says what is missing (in a copy, with the notes taken out). */
async function unwritten(page) {
  const copy = path.join(tmp, 'copy')
  fs.mkdirSync(path.join(copy, 'data'), { recursive: true })
  fs.copyFileSync(path.join(dist, 'index.html'), path.join(copy, 'index.html'))
  fs.cpSync(path.join(dist, 'assets'), path.join(copy, 'assets'), { recursive: true })
  fs.writeFileSync(path.join(copy, 'data/bank.js'), bankFile({ ...bank, notes: {} }))
  await page.goto(pathToFileURL(path.join(copy, 'index.html')).href)
  await page.waitForSelector('main h1')
  await counts(page.locator('.today-row'), 0, 'Today offers no cards and no chapter')
  const says = { '/cards': 'not written yet', '/cards/round': 'No card is due', '/last-day': 'not written yet', '/chapter/15': 'not written yet', '/chapter/15?tab=topics': 'Practise', '/learn': 'notes to come', '/changes': 'What changed' }
  for (const [route, text] of Object.entries(says)) {
    await go(page, route)
    check((await page.locator('main').innerText()).includes(text), `${route} without notes`, (await page.locator('main').innerText()).slice(0, 120))
  }
}

const started = Date.now()
try {
  await Promise.all([
    ...(main
      ? [
          open({}, learn),
          open({}, keys),
          open({ viewport: PHONE }, taps),
          open({}, search),
          open({}, backup),
          open({}, lastday),
          open({}, labels),
          open({}, after),
          letters(),
          open({ viewport: PHONE }, fits('light')),
          open({ viewport: PHONE, colorScheme: 'dark' }, fits('dark')),
        ]
      : []),
    open({}, unwritten),
  ])
} finally {
  await browser.close()
  fs.rmSync(tmp, { recursive: true, force: true })
}
console.log(`${passed} checks passed, ${failed} failed, ${Math.round((Date.now() - started) / 1000)} s (${written.length} chapters with notes, ${cards.length} cards)`)
if (!main) console.log('Not checked: learning. The build has no chapter with key points, a table, a trap and six cards.')
process.exitCode = failed ? 1 : 0
