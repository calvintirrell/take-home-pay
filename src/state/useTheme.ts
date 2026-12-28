import { useCallback, useEffect, useState } from 'react'

// Light or dark colours. Light is the default; the choice is remembered on this
// device and is not part of a shared link. The stylesheet does the work: dark
// mode is the `dark` class on <html> (see index.css). index.html sets the same
// class before the app loads, so a dark page does not flash white first.
export type Theme = 'light' | 'dark'

export const THEMES: { key: Theme; label: string }[] = [
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
]

export const THEME_STORAGE_KEY = 'thp.theme'

function initialTheme(): Theme {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light' // unavailable localStorage
  }
}

export function useTheme(): [Theme, (theme: Theme) => void] {
  const [theme, setState] = useState<Theme>(initialTheme)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  const setTheme = useCallback((next: Theme) => {
    setState(next)
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      // ignore quota / unavailable localStorage
    }
  }, [])

  return [theme, setTheme]
}
