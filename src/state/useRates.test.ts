import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useRates } from './useRates'
import { DEFAULT_RATES_2026, DEFAULT_RATES_2027 } from '../engine/defaultRates'
import type { TaxYear } from '../engine/taxYears'

describe('useRates', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('starts from the 2026 defaults and reports not-modified', () => {
    const { result } = renderHook(() => useRates())
    expect(result.current.isModified).toBe(false)
    expect(result.current.rates.params.ssRate).toBe(DEFAULT_RATES_2026.params.ssRate)
  })

  it('does not hand out the shared defaults object (edits cannot mutate it)', () => {
    const { result } = renderHook(() => useRates())
    expect(result.current.rates).not.toBe(DEFAULT_RATES_2026)
    expect(result.current.rates.federal).not.toBe(DEFAULT_RATES_2026.federal)
  })

  it('marks modified after a change and persists to localStorage', () => {
    const { result } = renderHook(() => useRates())
    act(() => {
      result.current.setRates({
        ...result.current.rates,
        params: { ...result.current.rates.params, ssRate: 0.07 },
      })
    })
    expect(result.current.isModified).toBe(true)
    expect(localStorage.getItem('thp.rates.v1')).toContain('0.07')
  })

  it('reloads persisted edits on a fresh mount', () => {
    const first = renderHook(() => useRates())
    act(() => {
      first.result.current.setRates({
        ...first.result.current.rates,
        params: { ...first.result.current.rates.params, medicareRate: 0.02 },
      })
    })
    first.unmount()

    const second = renderHook(() => useRates())
    expect(second.result.current.rates.params.medicareRate).toBe(0.02)
    expect(second.result.current.isModified).toBe(true)
  })

  it('reset restores the defaults and clears the modified flag', () => {
    const { result } = renderHook(() => useRates())
    act(() => {
      result.current.setRates({
        ...result.current.rates,
        params: { ...result.current.rates.params, ssRate: 0.09 },
      })
    })
    expect(result.current.isModified).toBe(true)
    act(() => result.current.reset())
    expect(result.current.isModified).toBe(false)
    expect(result.current.rates.params.ssRate).toBe(DEFAULT_RATES_2026.params.ssRate)
  })

  it('falls back to defaults on corrupt storage', () => {
    localStorage.setItem('thp.rates.v1', '{ not valid json')
    const { result } = renderHook(() => useRates())
    expect(result.current.isModified).toBe(false)
    expect(result.current.rates.params.ssRate).toBe(DEFAULT_RATES_2026.params.ssRate)
  })
})

describe('useRates — per tax year', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('hands out the 2027 defaults for 2027', () => {
    const { result } = renderHook(() => useRates(2027))
    expect(result.current.rates).toEqual(DEFAULT_RATES_2027)
    expect(result.current.rates).not.toBe(DEFAULT_RATES_2027)
    expect(result.current.isModified).toBe(false)
  })

  it('follows the year when it changes', () => {
    const { result, rerender } = renderHook(({ year }: { year: TaxYear }) => useRates(year), {
      initialProps: { year: 2026 as TaxYear },
    })
    expect(result.current.rates.params.ssWageBase).toBe(184500)
    rerender({ year: 2027 })
    expect(result.current.rates.params.ssWageBase).toBe(192300)
    rerender({ year: 2026 })
    expect(result.current.rates.params.ssWageBase).toBe(184500)
  })

  it('keeps each year’s edits separate, under separate storage keys', () => {
    const { result, rerender } = renderHook(({ year }: { year: TaxYear }) => useRates(year), {
      initialProps: { year: 2027 as TaxYear },
    })
    act(() => {
      result.current.setRates({
        ...result.current.rates,
        params: { ...result.current.rates.params, ssRate: 0.07 },
      })
    })
    expect(result.current.isModified).toBe(true)
    expect(JSON.parse(localStorage.getItem('thp.rates.2027.v1')!).params.ssRate).toBe(0.07)
    expect(JSON.parse(localStorage.getItem('thp.rates.v1')!).params.ssRate).toBe(0.062)

    rerender({ year: 2026 })
    expect(result.current.isModified).toBe(false)
    expect(result.current.rates.params.ssRate).toBe(0.062)

    rerender({ year: 2027 })
    expect(result.current.isModified).toBe(true)
    expect(result.current.rates.params.ssRate).toBe(0.07)
  })

  it('reset restores only the selected year', () => {
    const { result, rerender } = renderHook(({ year }: { year: TaxYear }) => useRates(year), {
      initialProps: { year: 2026 as TaxYear },
    })
    const edit = () =>
      act(() => {
        result.current.setRates({
          ...result.current.rates,
          params: { ...result.current.rates.params, medicareRate: 0.02 },
        })
      })
    edit()
    rerender({ year: 2027 })
    edit()
    act(() => result.current.reset())
    expect(result.current.isModified).toBe(false)
    expect(result.current.rates).toEqual(DEFAULT_RATES_2027)

    rerender({ year: 2026 })
    expect(result.current.isModified).toBe(true)
    expect(result.current.rates.params.medicareRate).toBe(0.02)
  })

  it('reloads each year’s persisted edits on a fresh mount', () => {
    const first = renderHook(() => useRates(2027))
    act(() => {
      first.result.current.setRates({
        ...first.result.current.rates,
        params: { ...first.result.current.rates.params, caSdiRate: 0.02 },
      })
    })
    first.unmount()

    expect(renderHook(() => useRates(2027)).result.current.rates.params.caSdiRate).toBe(0.02)
    expect(renderHook(() => useRates(2026)).result.current.rates.params.caSdiRate).toBe(0.013)
  })

  it('still reads 2026 edits saved under the original key before the year switch', () => {
    const legacy = structuredClone(DEFAULT_RATES_2026)
    legacy.params.ssRate = 0.08
    localStorage.setItem('thp.rates.v1', JSON.stringify(legacy))
    const { result } = renderHook(() => useRates(2026))
    expect(result.current.rates.params.ssRate).toBe(0.08)
    expect(result.current.isModified).toBe(true)
    expect(renderHook(() => useRates(2027)).result.current.isModified).toBe(false)
  })

  it('backfills a parameter missing from an older saved payload', () => {
    const old = structuredClone(DEFAULT_RATES_2026) as unknown as {
      params: Record<string, unknown>
    }
    delete old.params.nyPflAnnualCap
    old.params.ssRate = 0.08
    localStorage.setItem('thp.rates.v1', JSON.stringify(old))
    const { result } = renderHook(() => useRates(2026))
    expect(result.current.rates.params.nyPflAnnualCap).toBe(400) // from defaults
    expect(result.current.rates.params.ssRate).toBe(0.08) // saved edit kept
  })

  it('corrupt storage for one year does not disturb the other', () => {
    localStorage.setItem('thp.rates.2027.v1', '{ not valid json')
    const edited = structuredClone(DEFAULT_RATES_2026)
    edited.params.ssRate = 0.08
    localStorage.setItem('thp.rates.v1', JSON.stringify(edited))
    expect(renderHook(() => useRates(2027)).result.current.rates).toEqual(DEFAULT_RATES_2027)
    expect(renderHook(() => useRates(2026)).result.current.rates.params.ssRate).toBe(0.08)
  })
})
