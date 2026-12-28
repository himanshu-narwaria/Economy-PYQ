import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { HashRouter, NavLink, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { ErrorBoundary } from './components/ErrorBoundary'
import { focusOn, LIVE_REGION_ID } from './lib/a11y'
import { useBank, type BankIndex } from './lib/bank'
import { allCards, dueCards } from './lib/cards'
import { chapterById } from './lib/notes'
import { useProgress } from './lib/store'
import { dayOf } from './lib/today'
import { useMedia } from './lib/useMedia'
import { useToday } from './lib/useToday'
import Bank from './pages/Bank'
import CardRound from './pages/CardRound'
import Cards from './pages/Cards'
import Changes from './pages/Changes'
import Chapter from './pages/Chapter'
import Home from './pages/Home'
import LastDay from './pages/LastDay'
import Learn from './pages/Learn'
import Me from './pages/Me'
import Unit from './pages/Unit'
import Practice from './pages/Practice'
import Revision from './pages/Revision'
import TestResult from './pages/TestResult'
import TestRun from './pages/TestRun'
import Tests from './pages/Tests'

const TABS: [string, string][] = [
  ['/', 'Today'],
  ['/learn', 'Learn'],
  ['/cards', 'Cards'],
  ['/bank', 'Questions'],
  ['/tests', 'Tests'],
  ['/revision', 'Revise'],
  ['/me', 'Me'],
]
/** On a phone seven tabs do not fit under a thumb: these two, not needed every day, are in the line at the top. */
const ON_TOP = new Set(['/tests', '/me'])

/** The name of the screen, for the browser tab and screen readers. */
function screenName(pathname: string, bank: BankIndex): string {
  const unit = pathname.match(/^\/unit\/([^/]+)/)
  if (unit) return bank.subjectById.get(unit[1])?.name ?? 'Today'
  const chapter = pathname.match(/^\/chapter\/([^/]+)/)
  if (chapter) return chapterById(bank, chapter[1])?.topic.name ?? 'Learn'
  if (/^\/tests\/[^/]+\/result$/.test(pathname)) return 'Test result'
  if (/^\/tests\/[^/]+$/.test(pathname)) return 'Test in progress'
  const names: Record<string, string> = {
    '/learn': 'Learn',
    '/last-day': 'Last day list',
    '/changes': 'What changed after the book',
    '/cards': 'Cards',
    '/cards/round': 'Cards',
    '/bank': 'Questions',
    '/practice': 'Practice',
    '/tests': 'Tests',
    '/revision': 'Revise',
    '/me': 'My numbers',
  }
  return names[pathname] ?? 'Today'
}

/** Screens for one thing at a time: a question, a card, a running test. They get the whole phone, without tabs. */
const isFocused = (pathname: string) => pathname === '/practice' || pathname === '/cards/round' || /^\/tests\/[^/]+$/.test(pathname)
/** Pages that belong to a tab without being under its address. */
const underLearn = (pathname: string) => /^\/(chapter\/|changes$|last-day$)/.test(pathname)

/**
 * A new screen starts at its top. One the student comes back to, with Back or from a set, a card round or a test,
 * is where they left it. (A layout effect, so that a page which scrolls to a place of its own does so after this.)
 */
function useScrollPlace() {
  const { pathname, search } = useLocation()
  const kind = useNavigationType()
  const places = useRef(new Map<string, number>())
  const here = useRef({ pathname, url: pathname + search })
  useEffect(() => {
    const note = () => places.current.set(here.current.url, window.scrollY)
    window.addEventListener('scroll', note, { passive: true })
    return () => window.removeEventListener('scroll', note)
  }, [])
  useLayoutEffect(() => {
    const from = here.current
    here.current = { pathname, url: pathname + search }
    if (from.pathname === pathname) return
    const back = kind === 'POP' || (isFocused(from.pathname) && !isFocused(pathname))
    window.scrollTo(0, back ? (places.current.get(pathname + search) ?? 0) : 0)
  }, [pathname, search, kind])
}

/** The page where a subject is chosen. Only the website has one: its build writes the address into index.html. */
const startPage = document.querySelector<HTMLMetaElement>('meta[name="start-page"]')?.content

/** Back to that page: in the top bar on a wide screen, above Today on a phone. */
function SubjectsLink() {
  if (!startPage) return null
  return (
    <a className="to-subjects" href={startPage}>
      <span aria-hidden="true">← </span>All subjects
    </a>
  )
}

function Shell() {
  const { pathname, search } = useLocation()
  const bank = useBank()
  const progress = useProgress()
  // a new day draws every screen again: what is due, the streak and the day's goal all follow from it
  const today = useToday()
  // the numbers on the tabs are today's part, never the whole queue; in the last two days there are none
  const waiting = useMemo((): Record<string, [number, string]> => {
    const { state, part } = dayOf(bank, progress, progress.settings?.dailyGoal, today)
    const calm = state === 'stop' || state === 'exam' || state === 'over'
    return {
      '/revision': [part.length, 'to revise today'],
      '/cards': [calm ? 0 : dueCards(allCards(bank), progress, today).length, 'cards due'],
    }
  }, [bank, progress, today])
  const main = useRef<HTMLElement>(null)
  const wide = useMedia('(min-width: 820px)')

  useScrollPlace()
  // the browser tab says which screen it is
  useEffect(() => {
    document.title = `${screenName(pathname, bank)} · Polity Practice`
  }, [pathname, bank])
  // ...and keyboard and screen-reader focus go to its heading, so the new screen is announced and Tab starts
  // inside it instead of back at the link that was followed. Not on the first load: nothing was followed.
  const toHeading = () => focusOn('h1', main.current ?? undefined) || focusOn(main.current)
  const shown = useRef(pathname)
  useEffect(() => {
    if (shown.current === pathname) return
    shown.current = pathname
    toHeading()
  }, [pathname])
  // a question on screen gets the whole phone: no tab bar
  const focused = isFocused(pathname)

  const tab = ([to, label]: [string, string]) => {
    const [n, what] = waiting[to] ?? [0, '']
    return (
      <NavLink
        key={to}
        to={to}
        end={to === '/'}
        className={({ isActive }) => 'nav-tab' + (isActive || (to === '/learn' && underLearn(pathname)) ? ' is-active' : '')}
      >
        {label}
        {n > 0 && (
          <span className="badge" title={`${n} ${what}`} aria-label={`${n} ${what}`}>
            {n > 99 ? '99+' : n}
          </span>
        )}
      </NavLink>
    )
  }

  return (
    <div className={'app' + (focused ? ' is-focused' : '') + (progress.settings?.shortcuts === false ? ' no-shortcuts' : '')}>
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          // the address after # is the screen, so the link must not change it: just move focus
          e.preventDefault()
          toHeading()
        }}
      >
        Skip to the main content
      </a>
      {wide ? (
        <nav className="nav" aria-label="Main">
          <span className="brand">Polity Practice</span>
          <div className="nav-tabs">{TABS.map(tab)}</div>
          <SubjectsLink />
        </nav>
      ) : (
        <>
          <nav className="nav-top" aria-label="More">
            <span className="brand">Polity Practice</span>
            {TABS.filter(([to]) => ON_TOP.has(to)).map(tab)}
          </nav>
          <nav className="nav" aria-label="Main">
            <div className="nav-tabs">{TABS.filter(([to]) => !ON_TOP.has(to)).map(tab)}</div>
          </nav>
        </>
      )}
      {/* data-screen: the address that is drawn, which the browser checks wait for */}
      <main id="main" ref={main} data-screen={pathname + search}>
        {pathname === '/' && <SubjectsLink />}
        <ErrorBoundary resetKey={pathname}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/learn" element={<Learn />} />
            <Route path="/unit/:id" element={<Unit />} />
            <Route path="/chapter/:id" element={<Chapter />} />
            <Route path="/last-day" element={<LastDay />} />
            <Route path="/changes" element={<Changes />} />
            <Route path="/cards" element={<Cards />} />
            <Route path="/cards/round" element={<CardRound />} />
            <Route path="/bank" element={<Bank />} />
            <Route path="/practice" element={<Practice />} />
            <Route path="/tests" element={<Tests />} />
            <Route path="/tests/:id" element={<TestRun />} />
            <Route path="/tests/:id/result" element={<TestResult />} />
            <Route path="/revision" element={<Revision />} />
            <Route path="/me" element={<Me />} />
            <Route path="*" element={<Home />} />
          </Routes>
        </ErrorBoundary>
      </main>
      {/* always in the page, filled by announce(): short messages for screen readers (the verdict) */}
      <div id={LIVE_REGION_ID} className="sr-only" aria-live="polite" aria-atomic="true" />
    </div>
  )
}

export default function App() {
  return (
    <HashRouter>
      <Shell />
    </HashRouter>
  )
}
