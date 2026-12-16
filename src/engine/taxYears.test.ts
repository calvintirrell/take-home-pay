import { describe, it, expect } from 'vitest'
import { DEFAULT_RATES_2026, DEFAULT_RATES_2027 } from './defaultRates'
import {
  DEFAULT_TAX_YEAR,
  TAX_YEARS,
  TAX_YEAR_INFO,
  defaultRatesFor,
  isTaxYear,
} from './taxYears'

describe('tax years', () => {
  it('offers 2026 and 2027, defaulting to 2026', () => {
    expect([...TAX_YEARS]).toEqual([2026, 2027])
    expect(DEFAULT_TAX_YEAR).toBe(2026)
  })

  it('isTaxYear accepts only the supported years as numbers', () => {
    expect(isTaxYear(2026)).toBe(true)
    expect(isTaxYear(2027)).toBe(true)
    expect(isTaxYear(2025)).toBe(false)
    expect(isTaxYear(2028)).toBe(false)
    expect(isTaxYear('2027')).toBe(false)
    expect(isTaxYear(NaN)).toBe(false)
    expect(isTaxYear(null)).toBe(false)
    expect(isTaxYear(undefined)).toBe(false)
  })

  it('maps each year to its own rate tables', () => {
    expect(TAX_YEAR_INFO[2026].rates).toBe(DEFAULT_RATES_2026)
    expect(TAX_YEAR_INFO[2027].rates).toBe(DEFAULT_RATES_2027)
    for (const year of TAX_YEARS) expect(TAX_YEAR_INFO[year].year).toBe(year)
  })

  it('defaultRatesFor returns an equal but independent copy', () => {
    for (const year of TAX_YEARS) {
      const copy = defaultRatesFor(year)
      expect(copy).toEqual(TAX_YEAR_INFO[year].rates)
      expect(copy).not.toBe(TAX_YEAR_INFO[year].rates)
      expect(copy.federal).not.toBe(TAX_YEAR_INFO[year].rates.federal)
      expect(copy.params).not.toBe(TAX_YEAR_INFO[year].rates.params)
      copy.params.ssRate = 0.5
      copy.federal[0].rate = 0.5
      expect(TAX_YEAR_INFO[year].rates.params.ssRate).toBe(0.062)
      expect(TAX_YEAR_INFO[year].rates.federal[0].rate).toBe(0.1)
    }
  })

  it('carries the published 2027 contribution limits', () => {
    expect(TAX_YEAR_INFO[2027].limits).toEqual({
      contrib401k: 25500,
      catchUp401k: 8500,
      compLimit401k: 375000,
      hsaSelf: 4500,
      hsaFamily: 9000,
      healthFsa: 3500,
      dependentCareFsa: 7500,
      dependentCareFsaMfs: 3750,
      ira: 7500,
      transitMonthly: 350,
      iraPhaseOutSingle: [83000, 93000],
    })
  })

  it('no limit goes down from 2026 to 2027', () => {
    const a = TAX_YEAR_INFO[2026].limits
    const b = TAX_YEAR_INFO[2027].limits
    for (const key of Object.keys(a) as (keyof typeof a)[]) {
      const before = [a[key]].flat()
      const after = [b[key]].flat()
      before.forEach((v, i) => expect(after[i], key).toBeGreaterThanOrEqual(v))
    }
  })

  it('has a source line and a California note for every year', () => {
    for (const year of TAX_YEARS) {
      expect(TAX_YEAR_INFO[year].sources).toMatch(/^Sources: /)
      expect(TAX_YEAR_INFO[year].caBracketNote.length).toBeGreaterThan(20)
    }
  })
})
