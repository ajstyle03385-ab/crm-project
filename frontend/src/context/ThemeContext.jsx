import { useEffect, useState } from 'react'
import { ThemeContext } from './theme'
const storageKey = 'crm-color-theme'

function savedTheme() {
  try {
    const value = localStorage.getItem(storageKey)
    return ['light', 'dark'].includes(value) ? value : null
  } catch { return null }
}

export function ThemeProvider({ children }) {
  const [preference, setPreference] = useState(savedTheme)
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  const theme = preference || (systemDark ? 'dark' : 'light')
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => setSystemDark(media.matches)
    const sync = (event) => { if (event.key === storageKey || event.key === null) setPreference(savedTheme()) }
    media.addEventListener('change', update)
    window.addEventListener('storage', sync)
    return () => {
      media.removeEventListener('change', update)
      window.removeEventListener('storage', sync)
    }
  }, [])
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    setPreference(next)
    try { localStorage.setItem(storageKey, next) } catch { /* Theme still works without storage. */ }
  }
  return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>
}
