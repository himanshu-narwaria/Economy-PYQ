import { useEffect, useState } from 'react'
import { dayNumber, dayToDate } from './srs'

/**
 * Today's day number, kept right in a tab that stays open: it changes at midnight, and is looked at again when
 * the tab comes back into view (timers do not run while a laptop sleeps).
 */
export function useToday(): number {
  const [today, setToday] = useState(() => dayNumber())
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const look = () => {
      setToday(dayNumber())
      clearTimeout(timer)
      timer = setTimeout(look, Math.max(1000, dayToDate(dayNumber() + 1).getTime() - Date.now() + 500))
    }
    look()
    const back = () => {
      if (document.visibilityState === 'visible') look()
    }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('focus', back)
    }
  }, [])
  return today
}
