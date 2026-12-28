import { useEffect, useRef } from 'react'
import { HashRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { ErrorBoundary } from './components/ErrorBoundary'
import { focusOn, LIVE_REGION_ID } from './lib/a11y'
import { useBank } from './lib/bank'
import { dueQuestions } from './lib/filters'
import { useProgress } from './lib/store'
import { useToday } from './lib/useToday'
import Bank from './pages/Bank'
import Home from './pages/Home'
import Me from './pages/Me'
import Pillar from './pages/Pillar'
import Practice from './pages/Practice'
import Revision from './pages/Revision'
import TestResult from './pages/TestResult'
import TestRun from './pages/TestRun'
import Tests from './pages/Tests'

const TABS: [string, string][] = [
  ['/', 'Today'],
  ['/bank', 'Questions'],
  ['/tests', 'Tests'],
  ['/revision', 'Revise'],
  ['/me', 'Me'],
]

/** The name of the screen, for the browser tab and screen readers. */
function screenName(pathname: string, pillarName: (id: string) => string | undefined): string {
  const pillar = pathname.match(/^\/pillar\/([^/]+)/)
  if (pillar) return pillarName(pillar[1]) ?? 'Today'
  if (/^\/tests\/[^/]+\/result$/.test(pathname)) return 'Test result'
  if (/^\/tests\/[^/]+$/.test(pathname)) return 'Test in progress'
  const names: Record<string, string> = {
    '/bank': 'Questions',
    '/practice': 'Practice',
    '/tests': 'Tests',
    '/revision': 'Revise',
    '/me': 'My numbers',
  }
  return names[pathname] ?? 'Today'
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
  const { pathname } = useLocation()
  const bank = useBank()
  const progress = useProgress()
  // a new day draws every screen again: what is due, the streak and the day's goal all follow from it
  const today = useToday()
  const due = dueQuestions(bank.questions, progress, today).length
  const main = useRef<HTMLElement>(null)

  // a new screen starts at its top, and the browser tab says which screen it is
  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = `${screenName(pathname, (id) => bank.subjectById.get(id)?.name)} · Economy Practice`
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
  const focused = pathname === '/practice' || /^\/tests\/[^/]+$/.test(pathname)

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
      <nav className="nav" aria-label="Main">
        <span className="brand">Economy Practice</span>
        <div className="nav-tabs">
          {TABS.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => 'nav-tab' + (isActive ? ' is-active' : '')}>
              {label}
              {to === '/revision' && due > 0 && (
                <span className="badge" title={`${due} due for revision`} aria-label={`${due} due`}>
                  {due}
                </span>
              )}
            </NavLink>
          ))}
        </div>
        <SubjectsLink />
      </nav>
      <main id="main" ref={main}>
        {pathname === '/' && <SubjectsLink />}
        <ErrorBoundary resetKey={pathname}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/pillar/:id" element={<Pillar />} />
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
