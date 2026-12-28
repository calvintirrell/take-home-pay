import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import App from '../App'
import { THEME_STORAGE_KEY } from '../state/useTheme'

const html = () => document.documentElement
const group = () => screen.getByRole('radiogroup', { name: 'Theme' })
const option = (name: string) => within(group()).getByRole('radio', { name })

describe('Light / dark theme (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    html().classList.remove('dark')
    window.history.replaceState(null, '', '/')
  })

  it('opens in light mode, with Light selected', () => {
    render(<App />)
    expect(html()).not.toHaveClass('dark')
    expect(option('Light')).toHaveAttribute('aria-checked', 'true')
    expect(option('Dark')).toHaveAttribute('aria-checked', 'false')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull()
  })

  it('switches to dark and back', () => {
    render(<App />)
    fireEvent.click(option('Dark'))
    expect(html()).toHaveClass('dark')
    expect(option('Dark')).toHaveAttribute('aria-checked', 'true')
    expect(option('Light')).toHaveAttribute('aria-checked', 'false')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')

    fireEvent.click(option('Light'))
    expect(html()).not.toHaveClass('dark')
    expect(option('Light')).toHaveAttribute('aria-checked', 'true')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
  })

  it('remembers dark mode on the next visit', () => {
    const first = render(<App />)
    fireEvent.click(option('Dark'))
    first.unmount()
    html().classList.remove('dark') // a fresh page starts without the class

    render(<App />)
    expect(html()).toHaveClass('dark')
    expect(option('Dark')).toHaveAttribute('aria-checked', 'true')
  })

  it('treats an unknown saved value as light', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'sepia')
    render(<App />)
    expect(html()).not.toHaveClass('dark')
    expect(option('Light')).toHaveAttribute('aria-checked', 'true')
  })

  it('stays on while moving between the Calculator and Budget tabs', () => {
    render(<App />)
    fireEvent.click(option('Dark'))
    fireEvent.click(screen.getByRole('tab', { name: 'Budget' }))
    expect(html()).toHaveClass('dark')
    expect(option('Dark')).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('tab', { name: 'Calculator' }))
    expect(html()).toHaveClass('dark')
  })

  it('changes no figure: the results read the same in both modes', () => {
    render(<App />)
    const table = () => screen.getAllByRole('table')[0].textContent
    const light = table()
    fireEvent.click(option('Dark'))
    expect(table()).toBe(light)
  })

  it('is not carried in a share link', () => {
    render(<App />)
    fireEvent.click(option('Dark'))
    expect(window.location.search).not.toMatch(/theme|dark/)
  })
})
