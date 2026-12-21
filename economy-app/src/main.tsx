import { StrictMode, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { BankContext, loadBank, type BankIndex } from './lib/bank'
import { bootDone, bootFailed } from './lib/boot'
import { loadProgress } from './lib/store'
import './styles.css'
import './styles/r3-data.css'
import './styles/r3-learning.css'
import './styles/r3-phone.css'
import './styles/r3-a11y.css'
import './styles/quick-solve.css'
import './styles/economy.css'

function Root({ bank }: { bank: BankIndex }) {
  // before the browser paints, so the loading screen and the app are never on screen together
  useLayoutEffect(bootDone, [])
  return (
    <BankContext.Provider value={bank}>
      <App />
    </BankContext.Provider>
  )
}

// Until the bank is here the page shows the loading screen written into index.html.
Promise.all([loadBank(), loadProgress()])
  .then(([bank]) =>
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <Root bank={bank} />
      </StrictMode>,
    ),
  )
  .catch((err: unknown) => bootFailed(err instanceof Error ? err.message : String(err)))
