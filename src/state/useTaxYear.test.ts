import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useTaxYear } from './useTaxYear'

const setUrl = (search: string) =>
  window.history.replaceState({}, '', `/take-home-pay/${search}`)

describe('useTaxYear', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('defaults to 2026 with no link and nothing stored', () => {
    const { result } = renderHook(() => useTaxYear())
    expect(result.current[0]).toBe(2026)
  })

  it('switches year and remembers it for the next visit', () => {
    const first = renderHook(() => useTaxYear())
    act(() => first.result.current[1](2027))
    expect(first.result.current[0]).toBe(2027)
    expect(localStorage.getItem('thp.taxYear')).toBe('2027')
    first.unmount()

    const second = renderHook(() => useTaxYear())
    expect(second.result.current[0]).toBe(2027)
  })

  it('a link with y=2027 wins over the stored year', () => {
    localStorage.setItem('thp.taxYear', '2026')
    setUrl('?g=120000&y=2027')
    const { result } = renderHook(() => useTaxYear())
    expect(result.current[0]).toBe(2027)
  })

  it('a link made before the year switch means 2026, whatever is stored', () => {
    localStorage.setItem('thp.taxYear', '2027')
    setUrl('?g=120000&fs=s&k=0&hsa=0')
    const { result } = renderHook(() => useTaxYear())
    expect(result.current[0]).toBe(2026)
  })

  it('opening a link does not overwrite the stored year', () => {
    localStorage.setItem('thp.taxYear', '2026')
    setUrl('?y=2027')
    renderHook(() => useTaxYear())
    expect(localStorage.getItem('thp.taxYear')).toBe('2026')
  })

  it.each(['2025', '2030', 'abc', '', '2027.5'])(
    'ignores an invalid stored year %j',
    (bad) => {
      localStorage.setItem('thp.taxYear', bad)
      const { result } = renderHook(() => useTaxYear())
      expect(result.current[0]).toBe(2026)
    },
  )

  it('unrelated query params fall through to the stored year', () => {
    localStorage.setItem('thp.taxYear', '2027')
    setUrl('?utm_source=newsletter')
    const { result } = renderHook(() => useTaxYear())
    expect(result.current[0]).toBe(2027)
  })
})
