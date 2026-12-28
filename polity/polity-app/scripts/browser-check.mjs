/**
 * Opens the built app in Chrome the way a double-click does (file://) and uses it like a student.
 *   npm run build, then:  node scripts/browser-check.mjs [only=questions|screens|study|finding|sets|tests|exam|slips|looks] [dist=another/dist] [folder for screenshots]
 * Each part has its own browser profile, so they run side by side. All of it takes about a minute.
 *
 * "questions" and "screens" look at the data as it is. The other parts use a copy of the app with made-up questions and
 * notes wherever the data has too few, so that they check the app and do not depend on how much has been written.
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
const opener = pathToFileURL(path.join(root, '../Open Polity Practice.html')).href
const bank = readBankFile(fs.readFileSync(path.join(dist, 'data/bank.js'), 'utf8'))
const byId = new Map(bank.questions.map((q) => [q.id, q]))
const upsc = bank.questions.filter((q) => q.kind === 'upsc')
/** the questions that can be met before an unseen paper is taken */
const openOnes = bank.questions.filter((q) => !q.held)

/**
 * Whether it is known that the notes do not have what this question asks: its writer said so (note = null), or it was set
 * by hand in readAgain.ts. After a wrong answer such a question offers no notes; every other one does.
 */
const byHand = new Set([...fs.readFileSync(path.join(root, 'src/lib/readAgain.ts'), 'utf8').matchAll(/^\s*'([\w-]+)': null,/gm)].map((m) => m[1]))
const withoutNote = (q) => q.note === null || (q.note === undefined && byHand.has(q.id))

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

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polity-check-'))

/** The built app in another folder, with these data. */
function copyWith(name, data) {
  const dir = path.join(tmp, name)
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true })
  fs.copyFileSync(path.join(dist, 'index.html'), path.join(dir, 'index.html'))
  fs.cpSync(path.join(dist, 'assets'), path.join(dir, 'assets'), { recursive: true })
  fs.cpSync(path.join(dist, 'pages/2024-gs'), path.join(dir, 'pages/2024-gs'), { recursive: true })
  fs.cpSync(path.join(dist, 'pages/2026-gs'), path.join(dir, 'pages/2026-gs'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'data/bank.js'), bankFile(data))
  return pathToFileURL(path.join(dir, 'index.html')).href
}

/**
 * The bank with at least 14 new questions in every chapter, two unseen papers of 25, and notes for every chapter. What
 * the data already has stays; the rest is made up from UPSC's questions and says so.
 */
function filled() {
  const like = upsc.filter((q) => q.answer && q.answerStatus !== 'dropped')
  const questions = [...bank.questions]
  const notes = { ...(bank.notes ?? {}) }
  let k = 0
  for (const s of bank.taxonomy.subjects) {
    for (const t of s.topics) {
      const have = questions.filter((q) => q.topic === t.id && q.kind === 'new').length
      for (let i = have; i < 14; i++) {
        const { year, number, page, alsoAccepted, answerNote, ...q } = like[k++ % like.length]
        questions.push({
          ...q, id: `n${t.id}-9${String(i).padStart(2, '0')}`, kind: 'new', subject: s.id, topic: t.id, point: t.points[i % t.points.length].id,
          answerStatus: 'ai-checked', asOf: '2026-12-26', facts: [{ claim: 'A fact, made up for this check.', basis: 'Example source (https://example.org/page).' }],
        })
      }
      notes[t.id] ??= sampleNotes(t)
    }
  }
  // one question whose writer says that the notes do not have its point
  if (!questions.some((q) => q.note === null && !q.held)) {
    const i = questions.findLastIndex((q) => q.kind === 'new' && !q.held)
    questions[i] = { ...questions[i], note: null }
  }
  if (!questions.some((q) => q.held)) {
    const free = questions.filter((q) => q.kind === 'new' && q.note !== null)
    for (let i = 0; i < 50; i++) {
      const q = free[(i * 17 + 5) % free.length]
      questions[questions.indexOf(q)] = { ...q, held: i < 25 ? 1 : 2 }
    }
  }
  return { ...bank, questions, notes }
}
function sampleNotes(t) {
  const basis = 'Example source, https://example.org/page'
  const point = (i) => t.points[i % t.points.length].id
  return {
    chapter: t.id, asOf: '2026-12-26',
    about: `These notes on **${t.name}** are made up, only to look at the screen.`,
    howAsked: 'UPSC asks who decides, who is asked first, and what the text does not say.',
    points: t.points.slice(0, 12).map((p, i) => ({ id: `k${t.id}-${i + 1}`, point: p.id, text: `On "${p.title}": the rule needs **two-thirds of the members present and voting**, and the decision of the **Speaker** is final.`, basis })),
    tables: [
      { id: `t${t.id}-1`, title: 'Three Bills side by side', columns: ['', 'Ordinary Bill', 'Money Bill', 'Amendment Bill'], basis,
        rows: [['Where it starts', 'Either House', 'Lok Sabha only', 'Either House'], ['If the Houses disagree', 'Joint sitting', 'Lok Sabha decides', 'The Bill ends'], ['Majority', 'Simple', 'Simple', 'Special, in each House']] },
    ],
    traps: [
      { id: `x${t.id}-1`, point: point(0), wrong: 'The Chairman of the Rajya Sabha presides over a joint sitting.', right: 'The Speaker presides; the Chairman never does.', basis },
      { id: `x${t.id}-2`, point: point(1), wrong: 'Every Bill about taxes is a Money Bill.', right: 'Only if it has nothing else in it.', basis },
    ],
    changes: [{ id: `g${t.id}-1`, before: 'The old rule of the book.', now: 'The new rule, made up for this check.', date: 'November 2025', basis }],
    cards: ['article', 'number', 'term', 'body', 'article', 'number'].map((type, i) => ({ id: `c${t.id}-${i + 1}`, type, point: point(i), front: `Card ${i + 1} of chapter ${t.id}?`, back: `**Answer ${i + 1}**, made up for this check.`, basis })),
  }
}
const full = filled()
const fullUrl = copyWith('full', full)
for (const q of full.questions) if (!byId.has(q.id)) byId.set(q.id, q)
const fullOpen = full.questions.filter((q) => !q.held)

const browser = await chromium.launch({ channel: 'chrome', headless: true })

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
  // the address that is drawn, not the one asked for: a screen may take a moment, and an unknown address leads to Today
  await page.waitForFunction(() => document.querySelector('main')?.dataset.screen === location.hash.slice(1) && !!document.querySelector('main h1'))
}
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('polity-progress-v1') ?? 'null'))
const wrongOf = (q) => ['a', 'b', 'c', 'd'].find((c) => c !== q.answer && !q.alsoAccepted?.includes(c))
const currentQuestion = (page) =>
  page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('polity-session'))
    return s && { id: s.ids[s.index], index: s.index, total: s.ids.length }
  })

/** Open the app at these questions, as a set that was left part done (each tab keeps a copy of its own). */
const openSet = async (page, ids, kind = 'practice') => {
  await page.evaluate(
    (set) => {
      for (const copy of [sessionStorage, localStorage]) copy.setItem('polity-session', JSON.stringify(set))
    },
    { kind, title: 'Check', ids, index: 0, answered: {}, back: '/' },
  )
  await page.reload() // the app keeps the open set in memory
  await page.waitForSelector('main h1')
  await go(page, '/practice')
  // on a busy computer the question can be on the screen a moment before the keys work
  await page.waitForSelector('.q-card')
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 50)))))
}

/**
 * Answers one question after the other in the page itself, and says what was on the screen each time. Sending every key
 * from here and waiting for the answer would take ten times as long, with 1,900 questions.
 */
async function answerThem({ list, total }) {
  const wait = async (what, ready) => {
    for (const end = performance.now() + 8000; !ready(); ) {
      if (performance.now() > end) throw new Error('waited for ' + what)
      await new Promise((next) => setTimeout(next))
    }
  }
  const press = (key) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  const tooWide = () => document.documentElement.scrollWidth - window.innerWidth
  const seen = []
  for (const { n, id, pick, statements } of list) {
    await wait(id, () => [...document.querySelectorAll('.q-card h2, .q-card .sr-only')].some((h) => h.textContent.trim() === `Question ${n} of ${total}`))
    press(pick)
    await wait(id + ' to be picked', () => document.querySelector('.commit-buttons'))
    const card = document.querySelector('.q-card')
    const edge = card.getBoundingClientRect().right - 8
    const got = { id, out: [...card.querySelectorAll('button')].find((b) => b.getBoundingClientRect().right > edge)?.textContent ?? '' }
    if (statements) {
      const texts = [...card.querySelectorAll('.judge-text')]
      got.judge = {
        texts: texts.map((t) => t.textContent.replace(/\s+/g, ' ').trim()),
        cut: texts.some((t) => t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 4 || getComputedStyle(t).textOverflow === 'ellipsis'),
        narrow: Math.min(...texts.map((t) => t.getBoundingClientRect().width)),
        buttons: card.querySelectorAll('.judge-buttons button').length,
        // how often the longest statement is on the screen (a short one can be part of another)
        times: card.textContent.replace(/\s+/g, '').split(texts.map((t) => t.textContent.replace(/\s+/g, '')).sort((a, b) => b.length - a.length)[0]).length - 1,
      }
    }
    press('1')
    await wait(id + ' to be marked', () => document.querySelector('.answer-panel'))
    const panel = document.querySelector('.answer-panel')
    Object.assign(got, {
      verdict: panel.querySelector('.verdict')?.textContent,
      options: [...document.querySelectorAll('.option')].map((o) => o.textContent.trim().length > 1),
      right: [...document.querySelectorAll('.option.is-correct')].map((o) => o.dataset.choice).join(''),
      explanation: (panel.querySelector('.explanation')?.textContent ?? '').length,
      raw: document.querySelector('.q-card').innerText.match(/\*\*|undefined|\[object/)?.[0],
      wide: tooWide(),
      chip: document.querySelector('.q-meta .year-chip, .q-meta .options-badge')?.textContent,
    })
    const sources = panel.querySelector('details.sources')
    if (sources) {
      sources.open = true
      got.sources = {
        facts: sources.querySelectorAll('li').length,
        dated: /Checked on/.test(sources.innerText),
        bad: [...sources.querySelectorAll('a')].map((a) => a.href).filter((h) => !/^https?:\/\/\S+[^\s.,;:)]$/.test(h)).join(' '),
        wide: tooWide(),
      }
    }
    seen.push(got)
    press('ArrowRight')
  }
  return seen
}

/** Every one of the questions, on a phone screen: opens, fits, and the app agrees with the answer key. */
function everyQuestion(from, to) {
  return async function questions(page) {
    await page.goto(appUrl)
    await page.waitForSelector('.home h1')
    const all = openOnes.slice(from, to)
    await page.evaluate((list) => {
      localStorage.setItem('polity-session', JSON.stringify({ kind: 'practice', title: 'All', ids: list, index: 0, answered: {}, back: '/', startedAt: Date.now() }))
    }, all.map((q) => q.id))
    await go(page, '/practice')
    for (let i = 0; i < all.length; i += 25) {
      const list = all.slice(i, i + 25).map((q, j) => ({ n: i + j + 1, id: q.id, pick: q.answer ?? 'a', statements: !!q.statements }))
      for (const got of await page.evaluate(answerThem, { list, total: all.length })) {
        const q = byId.get(got.id)
        const { id, judge, sources } = got
        met.add(id)
        if (q.statements) {
          const n = q.statements.items.length
          check(judge.texts.length === n && judge.buttons === 2 * n, id + ' has two buttons for each statement', judge.buttons)
          check(!judge.cut && judge.texts.every((t) => !/…$|\.\.\.$/.test(t)), id + ' has no statement cut short')
          if (q.statements.kind !== 'pairs') check(judge.times === 1, id + ' prints its statements once', judge.times)
          check(judge.narrow >= 120, id + ' leaves its statements enough width', judge.narrow)
        }
        const scored = q.answer && q.answerStatus !== 'dropped'
        const good = [q.answer, ...(q.alsoAccepted ?? [])].filter(Boolean).sort().join('')
        check(got.verdict === (scored ? 'Correct' : 'Not scored'), id + ' verdict', got.verdict)
        check(!scored || got.right === good, id + ' marked answer', got.right + ' instead of ' + good)
        check(got.options.length === 4 && got.options.every(Boolean), id + ' has four options')
        check(got.explanation > 80, id + ' has an explanation')
        // (the word "undefined" may be a word of the question itself)
        check(!got.raw || (got.raw === 'undefined' && JSON.stringify(q).includes('undefined')), id + ' has no stray marks in its text', got.raw)
        check(got.wide <= 0, id + ' fits a phone', got.wide + ' px too wide')
        check(!got.out, id + ' keeps its buttons inside the card', got.out)
        check(got.chip === (q.kind === 'new' ? 'New question, not from UPSC' : `UPSC ${q.year} · Q${q.number}`), id + ' label', got.chip)
        if (q.kind === 'new') {
          check(sources?.facts === q.facts.length, id + ' shows its sources', sources?.facts)
          check(sources?.dated === !!q.asOf, id + ' shows the day its facts were checked')
          check(!sources?.bad, id + ' has clean links', sources?.bad)
          check(sources?.wide <= 0, id + ' sources fit a phone', sources?.wide + ' px too wide')
        }
      }
    }
    await page.locator('.summary h1').waitFor()
    const p = await saved(page)
    check(p.attempts.length === all.length, 'every answer is saved', p.attempts.length)
  }
}
/** the questions that were on the screen */
const met = new Set()

/** The counts on every screen against the data. */
async function screens(page) {
  await page.goto(option('dist') ? appUrl : opener)
  await page.waitForSelector('.home h1')
  check(page.url().startsWith(appUrl), 'the opener file opens the app', page.url())
  check((await page.title()) === 'Today · Polity Practice', 'title', await page.title())
  check((await page.locator('.nav-tab').allInnerTexts()).join() === 'Today,Learn,Cards,Questions,Tests,Revise,Me', 'seven tabs', (await page.locator('.nav-tab').allInnerTexts()).join())
  const bars = await page.locator('.hot-row').first().locator('.spark i').evaluateAll((list) => list.map((i) => i.getBoundingClientRect()).filter((r) => r.width > 2 && r.height > 1).length)
  check(bars === 11, 'the year bars show', bars)
  const cards = await page.locator('.subject-card').allInnerTexts()
  check(cards.length === 7, 'seven units on Today', cards.length)
  for (const [i, s] of bank.taxonomy.subjects.entries()) {
    // (the first round: extra questions are named beside it, on the page of the unit)
    const own = openOnes.filter((q) => q.subject === s.id && q.answer && q.answerStatus !== 'dropped')
    const n = own.filter((q) => q.round !== 2).length
    const extra = own.length - n
    check(cards[i].includes(s.name) && cards[i].includes(`${s.topics.length} chapters`) && cards[i].includes(`${n} questions`), 'card of unit ' + s.id, cards[i])
    await page.locator('.subject-card').nth(i).click()
    await page.waitForSelector('.subject-page h1')
    const hero = await page.locator('.subject-hero-main').innerText()
    check(hero.includes(`${n} questions`) && hero.includes(`${extra} extra`) === extra > 0, 'the page of unit ' + s.id + ' has the same numbers', hero)
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll('.topic-card')].map((li) => ({
        name: li.querySelector('.topic-title strong').textContent.trim(),
        asked: li.querySelector('.topic-top').textContent,
        points: li.querySelectorAll('.book-points li').length,
        pages: [...li.querySelectorAll('.book-points li')].filter((x) => /page \d/.test(x.textContent)).length,
        said: li.querySelector('.book-points summary')?.textContent ?? '',
        added: li.querySelectorAll('.book-points .tag-first').length,
        mark: li.querySelector('.topic-labels .tag-first')?.textContent ?? '',
        learn: [...li.querySelectorAll('a.btn')].find((a) => a.textContent.trim() === 'Learn')?.getAttribute('href'),
        see: [...li.querySelectorAll('a.btn')].find((a) => /See all/.test(a.textContent))?.textContent ?? '',
      })),
    )
    check(rows.length === s.topics.length, `unit ${s.id} shows its chapters`, rows.length)
    for (const [j, t] of s.topics.entries()) {
      const qs = openOnes.filter((q) => q.topic === t.id)
      const asked = upsc.filter((q) => q.topic === t.id).length
      const extra = t.points.filter((p) => p.added).length
      const r = rows[j]
      check(r.name === `${t.id} ${t.name}`, 'chapter name ' + t.id, r.name)
      check(r.points === t.points.length, 'topics of chapter ' + t.id, r.points)
      check(asked ? r.asked.includes(`${asked}`) : /not asked yet/i.test(r.asked), 'asked count of ' + t.id, r.asked)
      check(r.see.trim() === (qs.length ? `See all ${qs.length}` : ''), 'question count of ' + t.id, r.see)
      check(r.learn === '#/chapter/' + t.id, 'the Learn button of ' + t.id, r.learn)
      check(r.pages === t.points.filter((p) => p.page !== null).length, 'page numbers only for topics of the book in ' + t.id, r.pages)
      check(!!r.mark === !!t.added, 'a chapter that is not in the book says so: ' + t.id, r.mark)
      // (in a chapter that is added as a whole, its own label says it once for all)
      check(r.added === (extra === t.points.length ? 0 : extra), 'added topics are marked in ' + t.id, `${r.added} of ${extra}: ${r.said}`)
    }
    check((await page.locator('main h1').count()) === 1, 'one main heading on unit ' + s.id)
    await page.getByRole('radio', { name: 'Most asked first' }).click()
    const first = await page.locator('.topic-title strong').first().innerText()
    const most = [...s.topics].sort((a, b) => count(b.id) - count(a.id))[0]
    check(first.includes(most.name), 'most asked first in unit ' + s.id, first)
    await go(page, '/')
  }
  // a link to one chapter of a unit still works, and its outline does not stay for good
  await go(page, '/unit/4?chapter=16')
  await page.waitForSelector('#chapter-16.is-target')
  await page.waitForFunction(() => !document.querySelector('.is-target'), null, { timeout: 7000 })
  check(true, 'the outline of the chapter goes away')
  for (const r of ['/learn', '/chapter/15', '/chapter/31', '/cards', '/changes', '/last-day', '/bank', '/tests', '/revision', '/me', '/practice']) {
    await go(page, r)
    check((await page.locator('main h1').count()) === 1, 'one main heading on ' + r)
  }
  await go(page, '/no-such-screen')
  check(await page.locator('.home').isVisible(), 'an unknown address shows Today')
  const words = await page.evaluate(() => document.querySelector('main').innerText)
  check(!/econom|budget & tax|repo rate/i.test(words), 'nothing is left of the Economy app')
}
const count = (topic) => upsc.filter((q) => q.topic === topic).length

/** Today's set from the welcome to the end, then the mistakes come back the next day. */
async function study(page, context) {
  await context.addInitScript(() => {
    if (localStorage.getItem('pyq-progress-v1')) return
    localStorage.setItem('pyq-progress-v1', '{"from":"the UPSC app"}')
    localStorage.setItem('pyq-theme', 'dark')
  })
  await page.clock.install({ time: new Date(2026, 11, 26, 9) })
  await page.goto(fullUrl)
  await page.waitForSelector('.home h1')
  const line = await page.locator('.exam-line').innerText()
  check(line.startsWith('148 days to Prelims') && /\d+ new a day finishes the first round by 10 April/.test(line), 'the days to the exam and the pace', line)
  const step = await page.locator('.mission-steps').innerText()
  check(Number(step.match(/from (\d+) chapters/)?.[1]) >= 3, 'new questions from three chapters or more', step)
  const card = () => page.locator('.mission').innerText()
  check((await card()).includes('The first set is all new. From tomorrow, revision comes first.'), 'the first visit says what comes tomorrow', await card())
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
    if (i < 3) {
      wrong.push(q.id)
      check((await page.locator('.read-again').count()) === (withoutNote(q) ? 0 : 1), withoutNote(q) ? 'a wrong answer offers no notes that do not help' : 'a wrong answer links to the notes', q.id)
    }
    if (i === 0) {
      await page.locator('.why-chips .chip').nth(1).click()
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
      await go(page, '/')
      check(/11 questions left today/.test(await card()) && (await page.locator('.continue').count()) === 0, 'a set left half way is offered once, with what is missing', await card())
      await page.getByRole('link', { name: "Finish today's set" }).click()
      await page.waitForSelector('.practice .verdict')
      check((await currentQuestion(page)).index === 9, 'and goes on where it stopped')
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
  // one was skipped: one is missing, not twenty; after it the day is done
  check(/1 question left today/.test(await card()), 'only what is missing is left', await card())
  await page.getByRole('button', { name: "Finish today's set" }).click()
  await page.waitForSelector('.practice')
  const extra = await currentQuestion(page)
  check(extra.total === 1, 'a set of one')
  await page.locator(`.option[data-choice="${byId.get(extra.id).answer}"]`).click()
  await page.locator('.conf-sure').click()
  await page.getByRole('button', { name: 'Finish' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await page.waitForSelector('.home h1')
  check(/Today.s set is done\.\s*Come back tomorrow\. If you have time now, read the next chapter\./.test(await card()), 'the day is done', await card())
  check((await page.getByRole('button', { name: "Start today's set" }).count()) === 0 && (await page.getByRole('button', { name: '10 more questions' }).isVisible()), 'and more is only an offer')
  check(/^#\/chapter\/\d+/.test(await page.getByRole('link', { name: /^Read: / }).getAttribute('href')), 'the next chapter to read')

  // the next day
  await page.clock.setFixedTime(new Date(2026, 11, 27, 9))
  await page.reload()
  await page.waitForSelector('.home h1')
  check((await page.locator('.nav-tab .badge').first().innerText()) === '3', 'the three wrong ones the next day; the guess comes back after a week')
  await go(page, '/revision')
  check((await page.locator('.hero-number').innerText()) === '3', 'today’s part on Revise')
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
  const { name, text } = await savedFile(page, page.getByRole('button', { name: 'Export progress' }))
  check(/^polity-practice-progress-.*\.json$/.test(name), 'backup file name', name)
  const backup = path.join(tmp, 'backup.json')
  fs.writeFileSync(backup, text)
  check(JSON.parse(fs.readFileSync(backup, 'utf8')).attempts.length === 22, 'the backup holds every answer')
  page.on('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Delete all my progress' }).click()
  await page.getByText('All progress deleted.').waitFor()
  check((await saved(page)).attempts.length === 0, 'delete all')
  await page.getByRole('button', { name: 'Undo the reset' }).click()
  await page.getByText('Undone: your progress is back').waitFor()
  check((await saved(page)).attempts.length === 22, 'undo brings it back')
  await page.getByRole('button', { name: 'Delete all my progress' }).click()
  await page.getByText('All progress deleted.').waitFor()
  await page.locator('input[type=file]').setInputFiles(backup)
  await page.getByRole('button', { name: 'Merge into my progress' }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('polity-progress-v1')).attempts.length === 22)
  const back = await saved(page)
  check(back.q[wrong[0]]?.note === 'a note of mine' && back.q[wrong[0]]?.bookmarked === true, 'the backup brings the note and the bookmark back')
  check((await page.evaluate(() => localStorage.getItem('pyq-progress-v1'))) === '{"from":"the UPSC app"}', 'the UPSC app’s progress is untouched')
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith('polity-') && !k.startsWith('pyq-')))
  check(keys.length === 0, 'every saved key has this app’s own name', keys.join())
}

/** Finding questions: filters, a topic, a year, the search box with real typing, and the way back to the same place. */
async function finding(page) {
  const made = {
    id: 'n31-901', kind: 'new', stem: 'A made-up question, only for this check?', options: { a: 'One', b: 'Two', c: 'Three', d: 'Four' },
    answer: 'b', answerStatus: 'ai-checked', subject: '7', topic: '31', format: 'direct', explanation: 'Only for this check.',
    point: '31.1', asOf: '2026-12-21', facts: [{ claim: 'A fact.', basis: 'Example source (https://example.org/page).', quote: 'its own words' }],
  }
  await page.goto(copyWith('one', { ...bank, questions: [...upsc, made] }))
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
  // UPSC's questions without a key are not "not attempted"
  await page.getByRole('button', { name: 'Not attempted', exact: true }).click()
  await lists(upsc.filter((q) => q.answer && q.answerStatus !== 'dropped').length, 'not attempted, without the dropped ones')
  await page.getByRole('button', { name: 'Everything' }).click()
  await page.getByRole('button', { name: 'New questions' }).click()
  await lists(1, 'new questions')
  await page.locator('.q-row').first().click()
  await page.waitForSelector('.practice')
  check((await page.locator('.q-meta').innerText()).includes('New question, not from UPSC'), 'a new question says it is not from UPSC')
  check((await page.locator('.q-meta a.chapter-link').getAttribute('href')) === '#/chapter/31', 'the chapter’s name leads to the chapter')
  check(/not asked yet/i.test(await page.locator('.q-meta').innerText()), 'a new question does not add to “Asked”')
  await page.keyboard.press('b')
  await page.keyboard.press('2')
  check((await page.locator('.status-note').innerText()).includes('AI-written'), 'a new question says who wrote it')
  await page.getByText('Facts and sources (1)').click()
  check((await page.locator('.sources a').getAttribute('href')) === 'https://example.org/page', 'the source is a link')
  check((await page.locator('.sources').innerText()).includes('Checked on'), 'the day it was checked')
  check((await page.locator('.sources q').innerText()) === 'its own words', 'the words of the source are quoted')
  check((await page.getByRole('button', { name: 'View original page' }).count()) === 0, 'no original page for a new question')
  await page.getByRole('link', { name: 'Exit' }).click()
  await page.waitForSelector('.result-bar')
  check(page.url().includes('kind=new'), 'Exit goes back to the same list')
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await lists(upsc.length + 1, 'clear filters')

  // unit, chapter, topic, paper
  const select = (name) => page.locator('.filter-grid label', { hasText: new RegExp('^' + name) }).locator('select')
  await select('Unit').selectOption('4')
  await lists(upsc.filter((q) => q.subject === '4').length, 'unit filter')
  await select('Chapter').selectOption('15')
  await lists(count('15'), 'chapter filter')
  const perPoint = {}
  for (const q of upsc.filter((x) => x.topic === '15' && x.point)) perPoint[q.point] = (perPoint[q.point] ?? 0) + 1
  const [point, n] = Object.entries(perPoint).sort((a, b) => b[1] - a[1])[0] ?? []
  if (point) {
    await select('Topic').selectOption(point)
    await lists(n, 'topic filter')
    await go(page, '/bank')
    await go(page, '/bank?topic=' + point)
    await lists(n, 'a link to a topic alone')
    check((await select('Chapter').inputValue()) === '15', 'which knows its chapter')
  }
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await select('UPSC paper').selectOption('2024')
  await lists(upsc.filter((q) => q.year === 2024).length, 'the paper of one year')
  await page.getByRole('button', { name: 'Clear filters' }).click()

  // typing at the speed of a hand, with pauses longer than the box waits, loses no letter
  const box = page.getByLabel('Search the text')
  await box.click()
  let typed = ''
  let lost = ''
  for (const [i, letter] of [...'gram nyayalaya'].entries()) {
    await page.keyboard.press(letter === ' ' ? 'Space' : letter)
    typed += letter
    await page.waitForTimeout(i % 4 === 3 ? 270 : 60)
    if ((await box.inputValue()) !== typed) lost ||= `"${await box.inputValue()}" for "${typed}"`
  }
  check(!lost, 'the search box keeps every letter', lost)
  await lists(1, 'the search finds it')
  await box.press('Backspace')
  await page.keyboard.type('a', { delay: 40 })
  // a filter pressed straight after typing keeps the text
  await box.fill('president')
  await page.getByRole('button', { name: 'Asked by UPSC' }).click()
  await page.waitForTimeout(400)
  check((await box.inputValue()) === 'president' && page.url().includes('q=president') && page.url().includes('kind=upsc'), 'a filter keeps the text just typed', page.url())
  // a question opened in the moment after typing, before the pause of the box is over
  for (const slow of [0, 400]) {
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await lists(upsc.length + 1, 'the whole list before the search')
    await page.evaluate((busy) => {
      const input = document.querySelector('.filter-search input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'ordinance')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      return new Promise((done) =>
        requestAnimationFrame(() => {
          document.querySelector('.q-row').click()
          // a slow phone: the pause of the box ends while the next screen is still being made
          for (const end = performance.now() + busy; performance.now() < end; );
          done()
        }),
      )
    }, slow)
    await page.waitForSelector('.practice')
    await page.waitForTimeout(500)
    const how = slow ? ' on a slow phone' : ''
    check(page.url().endsWith('#/practice') && (await page.locator('.practice').isVisible()), 'a question opened straight after typing stays open' + how, page.url())
    await page.goBack()
    await page.waitForSelector('.result-bar')
    await page.waitForTimeout(400)
    check((await box.inputValue()) === 'ordinance' && page.url().includes('q=ordinance'), 'and Back finds the search again' + how, `"${await box.inputValue()}" ${page.url()}`)
  }
  await box.fill('zzzz')
  await page.getByText('No question has “zzzz”. Check the spelling').waitFor()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  check((await box.inputValue()) === '', 'clear filters empties the box')
  await lists(upsc.length + 1, 'and shows everything')

  // a question far down a long list, and back: the same rows, the same place
  await page.getByRole('button', { name: /^Show more/ }).click()
  const row = page.locator('.q-row').nth(110)
  await row.scrollIntoViewIfNeeded()
  const name = await row.innerText()
  const was = await page.evaluate(() => window.scrollY)
  await row.click()
  await page.waitForSelector('.practice')
  await page.getByRole('link', { name: 'Exit' }).click()
  await page.waitForSelector('.result-bar')
  await page.waitForTimeout(200)
  const now = await page.evaluate(() => window.scrollY)
  check((await page.locator('.q-row').nth(110).innerText().catch(() => '')) === name && Math.abs(now - was) < 60, 'Exit goes back to the same place in the list', `${was} then ${now}`)
}

/** What went wrong in practice sets before: retry, a held key, looking through, answers only looked at. */
async function sets(page) {
  await page.clock.install({ time: new Date(2027, 0, 4, 9) })
  await page.goto(fullUrl)
  await page.waitForSelector('.home h1')
  const five = upsc.filter((q) => q.answerStatus === 'official' && q.answer && !q.statements).slice(0, 5)
  const answer = async (q, right, how = 'sure') => {
    await page.locator(`.option[data-choice="${right ? q.answer : wrongOf(q)}"]`).click()
    await page.locator('.conf-' + how).click()
  }
  await openSet(page, five.map((q) => q.id))
  // a key held down moves nothing on and logs no skips
  for (let i = 0; i < 12; i++) await page.keyboard.down('ArrowRight')
  await page.keyboard.up('ArrowRight')
  check((await currentQuestion(page)).index === 1, 'an arrow key held down moves one question', JSON.stringify(await currentQuestion(page)))
  check((await saved(page)).attempts.filter((a) => a.skipped).length === 1, 'and logs one skip', (await saved(page)).attempts.length)
  await page.keyboard.press('ArrowLeft')
  for (const [i, q] of five.entries()) {
    await page.getByRole('heading', { name: `Question ${i + 1} of 5` }).waitFor({ state: 'attached' })
    if (i === 4) {
      await page.getByRole('button', { name: 'Just show the answer' }).click()
      await page.waitForSelector('.answer-panel')
      // it stays in sight on coming back
      await page.keyboard.press('ArrowLeft')
      await page.keyboard.press('ArrowRight')
      check(await page.locator('.answer-panel').isVisible(), 'an answer that was shown stays shown')
    } else await answer(q, i > 1)
    await page.getByRole('button', { name: i === 4 ? 'Finish' : 'Next' }).click()
  }
  const facts = (await page.locator('.summary-facts').innerText()).replace(/\s+/g, ' ')
  check(/2 right 2 wrong 1 shown, not answered/.test(facts) && !/skipped/.test(facts), 'the result of the set', facts)
  check((await page.locator('.summary').innerText()).includes('3 questions come back for revision tomorrow'), 'what comes back, and when', await page.locator('.summary').innerText())
  const after = await saved(page)
  check(after.attempts.filter((a) => a.correct === false).length === 2, 'an answer only shown is not a wrong one')

  // Retry the wrong ones: a new set of two, from its first question, without answers
  await page.getByRole('button', { name: 'Retry the 2 wrong now' }).click()
  await page.getByRole('heading', { name: 'Question 1 of 2' }).waitFor({ state: 'attached' })
  check((await page.locator('.answer-panel').count()) === 0, 'the retry starts afresh')
  const gate = page.getByRole('button', { name: 'Show options' })
  for (const [i, q] of five.slice(0, 2).entries()) {
    await page.getByRole('heading', { name: `Question ${i + 1} of 2` }).waitFor({ state: 'attached' })
    if (await gate.count()) await gate.click()
    await answer(q, true)
    await page.getByRole('button', { name: /Next|Finish/ }).click()
  }
  await page.locator('.summary h1').waitFor()
  check((await page.locator('.summary h1').innerText()) === 'Set closed early' || /set/i.test(await page.locator('.summary h1').innerText()), 'the retry has a result of its own')
  check(/2\s*of 2/.test(await page.locator('.summary .ring').innerText()), 'both right in the retry', await page.locator('.summary').innerText())

  // only looked through: no "0 of 0"
  await openSet(page, five.slice(2, 4).map((q) => q.id))
  await page.getByRole('button', { name: 'Skip' }).click()
  await page.getByRole('button', { name: 'Finish' }).click()
  const nothing = await page.locator('.summary').innerText()
  check(nothing.includes('Nothing answered this time') && !/0\s*of 0/.test(nothing), 'a set without answers', nothing)

  // the next day: two wrong and the one shown
  await page.clock.setFixedTime(new Date(2027, 0, 5, 9))
  await go(page, '/revision')
  await page.reload()
  await page.waitForSelector('.hero-number')
  check((await page.locator('.hero-number').innerText()) === '3', 'the answer only looked at is due with the wrong ones', await page.locator('.hero-number').innerText())
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)))
  const how = await page.locator('.how-revision').innerText()
  check(/fairly sure: it comes back once, after six weeks/i.test(how) && /Wrong: it comes back the next day\. .* after a week, then after six weeks/.test(how), 'how questions come back', how)
}

/** Timed tests: one taken and submitted, one left until its time ran out, one abandoned. */
async function tests(page) {
  const dialogs = []
  page.on('dialog', (d) => (dialogs.push(d.message()), d.accept()))
  await page.clock.install({ time: new Date(2026, 11, 21, 9) })
  await page.goto(fullUrl)
  await page.waitForSelector('.home h1')
  await go(page, '/tests')
  check((await page.locator('.test-card').count()) === 11, 'a mixed test, UPSC only, seven units and two unseen papers', await page.locator('.test-card').count())
  check((await page.locator('.year-tests li').count()) === 11, 'and UPSC’s own of eleven years')
  const running = async () => (await saved(page)).mocks.at(-1)
  const at = (n) => page.getByRole('heading', { name: `Question ${n} of 25` }).waitFor()

  // an unseen paper works only once: in December its start box says so
  await page.getByRole('button', { name: 'Start: Unseen paper 1' }).click()
  const box = await page.locator('.rules').innerText()
  check(/unseen only once.*Best kept for April\. Today is 21 December\./s.test(box), 'an unseen paper is best kept for April', box)
  await page.getByRole('button', { name: 'Not now' }).click()

  // from a unit page to its test
  await go(page, '/unit/2')
  await page.getByRole('link', { name: 'Timed test' }).click()
  await page.getByRole('button', { name: 'Not now' }).click()
  check((await page.locator('dialog').count()) === 0 && page.url().endsWith('#/tests'), '"Not now" closes the start box', page.url())
  await page.getByRole('button', { name: 'Start: Citizens and rights test' }).click()
  await page.getByRole('button', { name: 'Start the clock' }).click()
  await at(1)
  const list = (await running()).ids.map((id) => byId.get(id))
  check(list.length === 25 && list.every((q) => q.subject === '2' && q.answer), '25 questions of the unit')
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
    // two of the blank ones are read
    if (i === 16 || i === 17) await page.clock.runFor(20_000)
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
  check(/^2[123]:\d\d$/.test(left), 'the clock kept running', left)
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
  const said = await page.locator('.guess-advice').innerText()
  check(said.startsWith('Guessing gained you 2 marks (1 of 1 right)'), 'what the guess did', said)
  const p = await saved(page)
  check(p.attempts.filter((a) => a.choice).length === 16 && p.attempts.every((a) => a.mode === 'mock'), 'the answers are saved', p.attempts.length)
  const back = Object.entries(p.q).filter(([, x]) => x.srs).map(([id]) => id)
  check(back.length === 7 && back.includes(list[16].id) && back.includes(list[17].id) && !back.includes(list[20].id), 'wrong answers, the guess and the blanks that were read come back in revision', back.length)
  check(!p.attempts.some((a) => a.blank && a.correct === false), 'and a blank is not a wrong answer')
  check((await sideways(page)) <= 0, 'the result fits a phone')
  await page.getByRole('button', { name: 'Review 9 blank' }).click()
  await page.waitForSelector('.answer-panel')
  check((await currentQuestion(page)).id === list[16].id, 'the review starts at the first blank one')
  // through all nine: the end says what was looked through, not "0 of 0"
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight')
  const through = await page.locator('.summary').innerText()
  check(through.includes('9 questions looked through') && !/0\s*of 0/.test(through), 'the end of a review of blanks', through)
  await page.getByRole('button', { name: 'Done' }).click()
  await page.waitForSelector('.result-hero')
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
  check(new Set(mixed.map((q) => q.subject)).size === 7, 'the mixed test has all seven units')
  const kept = new Set(full.questions.filter((q) => q.held).map((q) => q.id))
  check(kept.size > 0 && !mixed.some((q) => kept.has(q.id)), 'and none of the unseen papers')
  check(!mixed.some((q) => list.indexOf(q) >= 0 && list.indexOf(q) < 16), 'and nothing answered before')
  for (const q of mixed.slice(0, 15)) {
    await page.keyboard.press(q.answer)
    await page.keyboard.press('ArrowRight')
  }
  await at(16)
  await page.goto('about:blank')
  await page.clock.setSystemTime(new Date(2026, 11, 21, 12))
  await page.goto(fullUrl)
  await page.getByText('Your Mixed test ran out of time').waitFor()
  await page.getByRole('link', { name: 'See the result' }).click()
  await page.getByRole('heading', { name: 'Well above the cut-off rate' }).waitFor()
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
  await start('Judiciary test')
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByText('Abandon without scoring').click()
  await page.getByRole('heading', { name: 'Timed tests' }).waitFor()
  const end = await saved(page)
  const given = end.attempts.filter((a) => a.choice).length
  check(end.mocks.length === 2 && given === 31, 'nothing is left of the other two', `${end.mocks.length} tests, ${given} answers`)
  check(new Set(end.attempts.filter((a) => a.seen).map((a) => a.qid)).size === 9, 'blank questions seen in a review are no longer untried', end.attempts.filter((a) => a.seen).length)
  check(dialogs.length === 2, 'both asked first', dialogs.join(' | '))

  // UPSC's own of one year: as many as there are, 72 seconds each, in the order of the paper, with that year's cut-off
  const own = upsc.filter((q) => q.year === 2024 && q.answer && q.answerStatus !== 'dropped').sort((a, b) => a.number - b.number)
  await go(page, '/tests')
  await page.getByRole('button', { name: 'Start: UPSC 2024' }).click()
  check((await page.locator('dialog').innerText()).includes(`${own.length} questions, ${Math.round(own.length * 1.2)} minutes`), 'the start box says how long it is', await page.locator('dialog').innerText())
  await page.getByRole('button', { name: 'Start the clock' }).click()
  await page.getByRole('heading', { name: `Question 1 of ${own.length}` }).waitFor()
  check((await running()).ids.join() === own.map((q) => q.id).join(), 'the questions of 2024 in the order of the paper')
  for (const q of own) {
    await page.keyboard.press(q.answer)
    await page.keyboard.press('ArrowRight')
  }
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByRole('button', { name: 'Submit and see score' }).click()
  await page.waitForSelector('.result-hero')
  check((await page.locator('.result-hero').innerText()).includes('cut-off of 2024 was 87.98'), 'held against the cut-off of 2024', await page.locator('.result-hero').innerText())
  // a paper of few questions gets a score and no verdict
  const few = bank.taxonomy && upsc.filter((q) => q.year === 2016 && q.answer && q.answerStatus !== 'dropped')
  if (few.length < 10) {
    await go(page, '/tests')
    await page.getByRole('button', { name: 'Start: UPSC 2016' }).click()
    await page.getByRole('button', { name: 'Start the clock' }).click()
    await page.getByRole('heading', { name: 'Question 1 of ' + few.length }).waitFor()
    for (const id of (await running()).ids) {
      await page.keyboard.press(byId.get(id).answer)
      await page.keyboard.press('ArrowRight')
    }
    await page.getByRole('button', { name: 'Submit', exact: true }).click()
    await page.getByRole('button', { name: 'Submit and see score' }).click()
    await page.getByRole('heading', { name: `${few.length} of ${few.length} right` }).waitFor()
    await go(page, '/tests')
    check((await page.locator('table.data tbody tr').first().innerText()).includes('too short'), 'nor a verdict in the list')
  }

  // the first unseen paper: its questions are nowhere before it is taken, and like any other afterwards
  const listed = async () => (await go(page, '/bank'), Number(await page.locator('.result-bar strong').innerText()))
  const heldOnes = full.questions.filter((q) => q.held === 1)
  check((await listed()) === fullOpen.length, 'an unseen paper is not listed in Questions')
  await go(page, '/tests')
  await page.getByRole('button', { name: 'Start: Unseen paper 1' }).click()
  await page.getByRole('button', { name: 'Start the clock' }).click()
  await page.getByRole('heading', { name: 'Question 1 of ' + heldOnes.length }).waitFor()
  const taken = (await running()).ids
  check(taken.length === heldOnes.length && heldOnes.every((q) => taken.includes(q.id)), 'the questions of unseen paper 1')
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('a')
    await page.keyboard.press('ArrowRight')
  }
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByRole('button', { name: 'Submit and see score' }).click()
  await page.waitForSelector('.result-hero')
  check((await listed()) === fullOpen.length + heldOnes.length, 'once taken, they are listed')

  const keys = await page.evaluate(() => Object.keys(localStorage))
  check(keys.every((k) => k.startsWith('polity-')), 'everything is saved under this app’s own names', keys.join())
}

/** The day of the exam: the countdown, the setting on Me, the last weeks, the day itself and after it. */
async function exam(page) {
  await page.clock.install({ time: new Date(2027, 3, 1, 9) })
  await page.goto(fullUrl)
  await page.waitForSelector('.home h1')
  const line = () => page.locator('.exam-line').innerText()
  const at = async (y, m, d) => {
    await page.clock.setFixedTime(new Date(y, m - 1, d, 9))
    await go(page, '/')
    await page.reload()
    await page.waitForSelector('.home h1')
  }
  const three = upsc.filter((q) => q.answerStatus === 'official' && q.answer).slice(0, 3)
  const reply = async (q, right) => {
    const gate = page.getByRole('button', { name: 'Show options' })
    if (await gate.count()) await gate.click()
    await page.locator(`.option[data-choice="${right ? q.answer : wrongOf(q)}"]`).click()
    await page.locator('.conf-sure').click()
    await page.getByRole('button', { name: /Next|Finish/ }).click()
  }
  await openSet(page, three.map((q) => q.id))
  for (const q of three) await reply(q, false)
  await at(2027, 4, 9)
  check(/(there is not time for every question|You are behind an even pace), and that is all right/.test(await line()), 'behind the pace, said calmly', await line())

  // another date on Me: half typed it cannot be saved
  await go(page, '/me?at=plan')
  const box = page.getByLabel('Date of Prelims')
  const save = page.getByRole('button', { name: 'Save the date' })
  check((await box.inputValue()) === '2027-05-23' && (await save.isDisabled()), 'the date of UPSC is set at first')
  await box.fill('2027-04-19')
  check((await saved(page)).settings.examDate === undefined, 'a date being typed changes nothing')
  await save.click()
  check((await saved(page)).settings.examDate === '2027-04-19', 'the date is saved')
  const days = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 86_400_000)
  const due = Object.values((await saved(page)).q).filter((x) => x.srs).map((x) => x.srs.due)
  check(due.length === 3 && due.every((x) => x < days(2027, 4, 19)), 'no revision after the exam', due.join())
  await go(page, '/')
  check((await line()).startsWith('10 days to Prelims'), 'Today counts to the new date', await line())
  const main = () => page.locator('main').innerText()
  const badges = () => page.locator('.nav-tab .badge').count()
  check(/20 questions, picked for you/.test(await main()), 'a set in the last three weeks', await main())
  check((await page.locator('.today-row.is-learn').count()) === 0 && !/new cards/.test(await main()), 'but nothing new to learn')
  // the last two days: the list is the task, the questions are a quiet offer
  await at(2027, 4, 17)
  check(/Read the last day list\. Then stop\./.test(await main()) && (await badges()) === 0, 'two days before: the last day list, no numbers', await main())
  check(await page.getByRole('button', { name: '20 questions, if you want them' }).isVisible(), 'and the questions for who wants them')
  await page.getByRole('link', { name: 'Open the last day list' }).click()
  await page.waitForSelector('.last-day h1')
  await at(2027, 4, 19)
  check(/Prelims is today\.\s*Good luck\. You have done the work\.\s*Last day list$/.test((await main()).trim()) && (await badges()) === 0, 'the day itself: a good wish and nothing else', await main())
  await at(2027, 4, 25)
  check(/Prelims is over\.\s*Rest first\. When you plan again, set the new date in Me\.\s*Set the new date$/.test((await main()).trim()) && (await badges()) === 0, 'after it: rest', await main())
  for (const r of ['/revision', '/tests', '/me', '/learn', '/cards', '/last-day', '/bank']) await go(page, r)
  await go(page, '/me?at=plan')
  await page.getByRole('button', { name: /Back to UPSC/ }).click()
  await go(page, '/')
  check((await line()).startsWith('28 days to Prelims'), 'and back to the date of UPSC', await line())
}

/** The slips and mishaps of real use: double taps, a note left unsaved, midnight, a changed clock. */
async function slips(page) {
  await page.clock.install({ time: new Date(2026, 11, 21, 9) })
  await page.goto(fullUrl)
  await page.waitForSelector('.home h1')
  const set = fullOpen.filter((q) => q.kind === 'new' && q.statements?.kind === 'statements' && !withoutNote(q)).slice(0, 3)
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

  // after a wrong answer: the one note that fits, opened at its place, or the notes of the chapter as a whole
  await page.locator('.conf-sure').click()
  const again = page.locator('.read-again')
  const to = await again.getAttribute('href')
  check(new RegExp(`^#/chapter/${one.topic}(\\?at=[kxt]${one.topic}-\\d+)?$`).test(to), 'a wrong answer leads to the notes of its chapter', to)
  if (to.includes('?')) {
    const id = to.split('at=')[1]
    check((await again.innerText()).length > 40 && !/\*\*|undefined/.test(await again.innerText()), 'with the text of the note', await again.innerText())
    await again.click()
    await page.waitForSelector('#' + id + '.is-found')
    check(true, 'and opens at it')
    await page.goBack()
    await page.waitForSelector('.answer-panel')
  } else check((await again.innerText()).startsWith(`Read the notes of chapter ${one.topic}`), 'or says which notes', await again.innerText())

  // a note that was typed but not saved is there on coming back, and under its own question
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

  // a question whose point is not in the notes: no link to them, and the rest of the answer as always
  const none = fullOpen.find((q) => q.note === null && q.answer && !set.includes(q))
  await openSet(page, [none.id])
  await option(wrongOf(none)).click()
  await page.locator('.conf-sure').click()
  await page.locator('.why-chips').waitFor()
  check((await page.locator('.read-again').count()) === 0 && (await page.locator('.explanation').count()) === 1, 'a question that the notes do not teach offers no notes', none.id)

  // the app stays open over midnight: both wrong answers are due
  await go(page, '/')

  check((await page.locator('.nav-tab .badge').count()) === 0, 'nothing due before midnight')
  await page.clock.runFor(15 * 3_600_000 + 60_000)
  check((await page.locator('.nav-tab .badge').first().innerText().catch(() => 'none')) === '3', 'three due after midnight, without a reload', await page.locator('.nav-tab .badge').first().innerText().catch(() => 'none'))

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

  // much revision waiting: Today and the tab name today's part, and never all of it
  const waiting = fullOpen.filter((q) => q.answer && q.answerStatus !== 'dropped').slice(0, 90)
  await page.evaluate(
    (ids) => {
      const p = JSON.parse(localStorage.getItem('polity-progress-v1'))
      for (const id of ids) p.q[id] = { ...p.q[id], srs: { box: 0, due: 20000 } }
      localStorage.setItem('polity-progress-v1', JSON.stringify(p))
    },
    waiting.map((q) => q.id),
  )
  await page.reload()
  await page.waitForSelector('main h1')
  await go(page, '/')
  const card = await page.locator('.mission').innerText()
  const part = Number(card.match(/The (\d+) that matter most today\. The others wait their turn\./)?.[1])
  check(part > 0 && part <= 20 && !/\b(8|9)\d\b/.test(card), 'Today names its part of the revision, not the whole queue', card)
  const badge = page.locator('.nav-tab', { hasText: 'Revise' }).locator('.badge')
  check(Number(await badge.innerText()) === part, 'and so does the tab', await badge.innerText())
  await go(page, '/revision')
  check((await page.locator('.hero-number').innerText()) === String(part), 'and the page Revise')
}

/** Every screen at phone and laptop width, light and dark; pictures when a folder is given. */
const look = (name, viewport, colorScheme) =>
  async function looks(page) {
    // the data as they are once they are written; the filled copy until then
    const real = Object.keys(bank.notes ?? {}).length === bank.taxonomy.subjects.flatMap((s) => s.topics).length && bank.questions.length > 400
    const news = (real ? openOnes : fullOpen).filter((q) => q.kind === 'new')
    await page.goto(real ? appUrl : fullUrl)
    await page.waitForSelector('.home h1')
    const picture = async (what, fullPage = true) => {
      const over = await sideways(page)
      check(over <= 0, `${what} fits (${name})`, over + ' px too wide')
      if (!shots) return
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(450) // the entry animations
      await page.screenshot({ path: path.join(shots, `${name}-${what}.png`), fullPage })
    }
    /** the tables of my own numbers are read as a whole: none may need scrolling sideways */
    const tables = async (what) => {
      const wide = await page.locator('.table-wrap').evaluateAll((all) => all.map((t) => [t.innerText.slice(0, 30), t.scrollWidth - t.clientWidth]).filter(([, over]) => over > 1))
      check(wide.length === 0, `the tables of ${what} fit (${name})`, JSON.stringify(wide))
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
        localStorage.setItem('polity-progress-v1', JSON.stringify({ version: 1, attempts, q, mocks: [], savedAt: now, settings: {} }))
      },
      { qs: upsc.filter((q) => q.answer && q.answerStatus === 'official').filter((_, i) => i % 4 === 0).slice(0, 45).map((q) => ({ id: q.id, answer: q.answer, wrong: wrongOf(q) })) },
    )
    await page.reload()
    await page.waitForSelector('.quick')
    await picture('today')
    await go(page, '/unit/1')
    await picture('unit', false)
    await page.locator('.book-points summary').first().click()
    await picture('unit-book', false)
    await go(page, '/unit/7')
    await picture('unit-7')
    await go(page, '/learn')
    await picture('learn')
    await go(page, '/chapter/15')
    await picture('chapter')
    await go(page, '/chapter/15?tab=topics')
    await picture('chapter-topics')
    await go(page, '/chapter/15?tab=questions')
    await picture('chapter-questions')
    await go(page, '/cards')
    await picture('cards')
    await go(page, '/cards/round?chapter=15')
    await picture('card', false)
    await go(page, '/changes')
    await picture('changes')
    await go(page, '/last-day')
    await picture('last-day', false)
    await go(page, '/bank')
    await picture('questions', false)
    if (viewport.width < 800) {
      await page.getByRole('button', { name: /^Filters/ }).click()
      await picture('filters', false)
      check((await page.locator('.filter-sheet').evaluate((d) => d.scrollWidth - d.clientWidth)) <= 0, 'the filters fit a phone')
      await page.locator('.modal').getByRole('button', { name: 'Close' }).click()
    }
    await go(page, '/revision')
    await picture('revise')
    await go(page, '/me')
    await picture('me')
    await tables('me')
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
    await tables('test-result')
    await go(page, '/tests')
    await picture('tests-after')
    await tables('tests')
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
    // a table of three columns
    const table = upsc.findLast((q) => q.statements?.kind === 'pairs' && (q.statements.columns?.length ?? 0) > 2) ?? upsc.findLast((q) => /\|[^\n]*\|[^\n]*\|[^\n]*\|[^\n]*\|/.test(q.stem))
    if (table) await show(table, '-table')
    // one new question of each type
    for (const type of new Set(news.map((q) => q.format))) await show(news.findLast((q) => q.format === type), '-new-' + type)

    // the other days of Today: the goal reached, the last three weeks, the last two days, the exam, after it
    await go(page, '/')
    check(/set is done/.test(await page.locator('.mission').innerText()), `after a test of 25 the day is done (${name})`)
    await picture('today-done')
    await go(page, '/me?at=plan')
    await page.getByLabel('Daily goal').selectOption('50')
    for (const [what, days, title] of [['sweep', 12, 'Keep going.'], ['last-days', 2, 'Nearly there.'], ['exam-day', 0, 'Prelims is today.'], ['after-exam', -1, 'Prelims is over.']]) {
      await go(page, '/me?at=plan')
      const d = new Date()
      d.setDate(d.getDate() + days)
      const two = (x) => String(x).padStart(2, '0')
      await page.getByLabel('Date of Prelims').fill(`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`)
      await page.getByRole('button', { name: 'Save the date' }).click()
      await go(page, '/')
      check((await page.locator('h1').allInnerTexts()).join() === title, `${what}: “${title}” (${name})`, await page.locator('h1').allInnerTexts())
      await picture('today-' + what)
    }
  }

if (shots) fs.mkdirSync(shots, { recursive: true })
const started = Date.now()
try {
  // the longest parts first; the questions in pieces, which fill the places that become free (windows.mjs)
  const PIECE = 150
  await Promise.all([
    open({ viewport: PHONE }, look('phone-light', PHONE, 'light')),
    open({ viewport: PHONE, colorScheme: 'dark' }, look('phone-dark', PHONE, 'dark')),
    open({}, look('laptop-light', LAPTOP, 'light')),
    open({ colorScheme: 'dark' }, look('laptop-dark', LAPTOP, 'dark')),
    open({}, screens),
    open({}, study),
    open({}, finding),
    open({}, sets),
    open({}, exam),
    open({ viewport: PHONE }, tests),
    open({}, slips),
    ...Array.from({ length: Math.ceil(openOnes.length / PIECE) }, (_, i) => open({ viewport: PHONE }, everyQuestion(i * PIECE, (i + 1) * PIECE))),
  ])
  if (!only || only === 'questions') check(met.size === openOnes.length, 'every question was on the screen', `${met.size} of ${openOnes.length}`)
} finally {
  await browser.close()
  fs.rmSync(tmp, { recursive: true, force: true })
}
console.log(`${passed} checks passed, ${failed} failed, ${Math.round((Date.now() - started) / 1000)} s`)
process.exitCode = failed ? 1 : 0
