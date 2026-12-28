import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import App from '../App'
import { DEFAULT_INPUTS } from '../engine/defaultRates'
import { buildShareUrl, decodeInputs } from './shareUrl'
import { formatHash, page, parseHash, sharedParamsOf, sharedQuery } from './address'

// Where the page keeps things in its address: the tab and a shared scenario's
// numbers both sit after the "#", which a browser does not send to the server.

const setUrl = (rest: string) => window.history.replaceState({}, '', `/take-home-pay/${rest}`)
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement
const tab = (name: string) => screen.getByRole('tab', { name })

describe('the part of the address after "#"', () => {
  it.each([
    ['', 'calculator', ''],
    ['#', 'calculator', ''],
    ['#budget', 'budget', ''],
    ['#?y=2027&g=140000', 'calculator', 'y=2027&g=140000'],
    ['#budget?y=2027&g=140000', 'budget', 'y=2027&g=140000'],
    ['#budget?', 'budget', ''],
    ['#somethingelse', 'calculator', ''],
    ['#somethingelse?g=1', 'calculator', 'g=1'],
    ['#?a=1?b=2', 'calculator', 'a=1?b=2'],
    ['budget', 'budget', ''],
  ])('%j is the %s tab with numbers %j', (hash, view, query) => {
    expect(parseHash(hash)).toEqual({ view, query })
  })

  it.each([
    ['calculator', '', ''],
    ['budget', '', '#budget'],
    ['calculator', 'g=1', '#?g=1'],
    ['budget', 'g=1', '#budget?g=1'],
  ] as const)('the %s tab with numbers %j is written %j', (view, query, hash) => {
    expect(formatHash(view, query)).toBe(hash)
    expect(parseHash(hash)).toEqual({ view, query })
  })

  it('numbers after the "#" win; an older link’s "?" is read when there are none', () => {
    expect(sharedQuery({ hash: '#?g=1', search: '?g=2' })).toBe('?g=1')
    expect(sharedQuery({ hash: '#budget?g=1', search: '' })).toBe('?g=1')
    expect(sharedQuery({ hash: '#budget', search: '?g=2' })).toBe('?g=2')
    expect(sharedQuery({ hash: '', search: '?g=2' })).toBe('?g=2')
    expect(sharedQuery({ hash: '', search: '' })).toBe('')
  })

  it('reads a link’s numbers in either form', () => {
    expect(sharedParamsOf('https://example.test/take-home-pay/#?g=5&y=2027').get('g')).toBe(
      '5',
    )
    expect(sharedParamsOf('https://example.test/take-home-pay/?g=6#budget').get('g')).toBe('6')
  })
})

describe('share links keep their numbers out of what is sent to the server (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => {
    setUrl('')
    vi.restoreAllMocks()
  })

  it('the copied link has nothing after a "?" and everything after the "#"', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    try {
      render(<App />)
      fireEvent.change(field('Annual gross salary'), { target: { value: '123000' } })
      fireEvent.click(screen.getByRole('button', { name: /copy shareable link/i }))
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
      const link: string = writeText.mock.calls[0][0]
      const url = new URL(link)
      expect(url.search).toBe('')
      expect(url.pathname).toBe('/take-home-pay/')
      expect(url.hash).toMatch(/^#\?y=2026&g=123000&/)
      // what a browser would request from the server for this link
      expect(`${url.origin}${url.pathname}${url.search}`).not.toMatch(/123000/)
      // and it opens on the same scenario
      expect(decodeInputs(`?${parseHash(url.hash).query}`)).toEqual({
        ...DEFAULT_INPUTS,
        grossSalary: 123000,
      })
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('a new link opens on its numbers and its year', () => {
    setUrl('#?y=2027&g=95000&fs=m&k=10000&hsa=3000&b=5000')
    render(<App />)
    expect(screen.getByText('2027 Tax Model')).toBeInTheDocument()
    expect(tab('Calculator')).toHaveAttribute('aria-selected', 'true')
    expect(field('Annual gross salary')).toHaveValue('95,000')
    expect(field('Filing status')).toHaveValue('Married Filing Jointly')
    expect(field('401(k) / 403(b)')).toHaveValue('10,000')
    expect(field('Annual cash bonus')).toHaveValue('5,000')
  })

  it('a new link can open on the Budget tab', () => {
    setUrl('#budget?y=2027&g=95000&fs=s&k=10000&hsa=0')
    render(<App />)
    expect(tab('Budget')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/Based on a \$95,000 salary, Single, 2027/)).toBeInTheDocument()
  })

  it('a link made before this change opens exactly as it did', () => {
    setUrl('?y=2027&g=95000&fs=m&k=10000&hsa=3000&b=5000#budget')
    render(<App />)
    expect(tab('Budget')).toHaveAttribute('aria-selected', 'true')
    expect(
      screen.getByText(/Based on a \$95,000 salary, Married Filing Jointly, 2027/),
    ).toBeInTheDocument()
  })

  it('a round trip: the link built for a scenario opens that scenario', () => {
    const inputs = {
      ...DEFAULT_INPUTS,
      grossSalary: 111000,
      bonus: 9000,
      medicalPremium: 45.5,
    }
    const link = new URL(buildShareUrl(inputs, 2027))
    setUrl(link.hash)
    render(<App />)
    expect(field('Annual gross salary')).toHaveValue('111,000')
    expect(field('Annual cash bonus')).toHaveValue('9,000')
    expect(field('Medical premium')).toHaveValue('45.5')
    expect(screen.getByText('2027 Tax Model')).toBeInTheDocument()
  })

  it('switching tabs keeps the numbers after the "#"', () => {
    setUrl('#?y=2027&g=95000')
    render(<App />)
    fireEvent.click(tab('Budget'))
    expect(window.location.hash).toBe('#budget?y=2027&g=95000')
    expect(window.location.search).toBe('')
    fireEvent.click(tab('Calculator'))
    expect(window.location.hash).toBe('#?y=2027&g=95000')
  })

  it('reset takes the numbers out of the address and undo puts them back', () => {
    setUrl('#budget?y=2026&g=95000&fs=m')
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }))
    expect(window.location.hash).toBe('#budget')
    expect(window.location.search).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Undo reset' }))
    expect(window.location.hash).toBe('#budget?y=2026&g=95000&fs=m')
    expect(window.location.search).toBe('')
  })

  it('a link with numbers pasted over an open page is opened afresh', () => {
    const reload = vi.spyOn(page, 'reload').mockImplementation(() => {})
    render(<App />)
    setUrl('#?y=2027&g=95000')
    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('a bare tab address just switches tab, with no reload', () => {
    const reload = vi.spyOn(page, 'reload').mockImplementation(() => {})
    render(<App />)
    fireEvent.change(field('Annual gross salary'), { target: { value: '123000' } })
    setUrl('#budget')
    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(tab('Budget')).toHaveAttribute('aria-selected', 'true')
    setUrl('')
    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(tab('Calculator')).toHaveAttribute('aria-selected', 'true')
    expect(field('Annual gross salary')).toHaveValue('123,000') // nothing was lost
    expect(reload).not.toHaveBeenCalled()
  })
})
