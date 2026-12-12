import { useCallback, useEffect, useMemo, useState } from 'react'
import type { RateTables } from '../engine/types'
import {
  DEFAULT_TAX_YEAR,
  TAX_YEARS,
  TAX_YEAR_INFO,
  defaultRatesFor,
  type TaxYear,
} from '../engine/taxYears'

// Persists user-edited rate tables to localStorage so edits survive a refresh.
// Each tax year has its own table and its own storage key, so editing 2027 never
// touches 2026. The 2026 key is the original `thp.rates.v1` so edits saved before
// the year switch existed are still picked up.
const STORAGE_KEYS: Record<TaxYear, string> = {
  2026: 'thp.rates.v1',
  2027: 'thp.rates.2027.v1',
}

/** Minimal shape check so a corrupt/old payload falls back to defaults instead of crashing. */
function isRateTablesish(value: unknown): value is RateTables {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    Array.isArray(v.federal) &&
    Array.isArray(v.nyState) &&
    Array.isArray(v.nycResident) &&
    Array.isArray(v.caState) &&
    typeof v.params === 'object' &&
    v.params !== null
  )
}

function loadRates(year: TaxYear): RateTables {
  const defaults = defaultRatesFor(year)
  try {
    const raw = localStorage.getItem(STORAGE_KEYS[year])
    if (!raw) return defaults
    const parsed = JSON.parse(raw)
    if (isRateTablesish(parsed)) {
      // Lay the saved values over the defaults so a payload saved by an older
      // version (before a parameter existed) still has every parameter.
      return { ...defaults, ...parsed, params: { ...defaults.params, ...parsed.params } }
    }
  } catch {
    // ignore malformed storage / unavailable localStorage
  }
  return defaults
}

function loadAll(): Record<TaxYear, RateTables> {
  const all = {} as Record<TaxYear, RateTables>
  for (const year of TAX_YEARS) all[year] = loadRates(year)
  return all
}

export interface UseRates {
  rates: RateTables
  setRates: (next: RateTables) => void
  reset: () => void
  /** True when the current rates differ from the selected year's defaults. */
  isModified: boolean
}

export function useRates(year: TaxYear = DEFAULT_TAX_YEAR): UseRates {
  const [all, setAll] = useState<Record<TaxYear, RateTables>>(loadAll)

  useEffect(() => {
    try {
      for (const y of TAX_YEARS) {
        localStorage.setItem(STORAGE_KEYS[y], JSON.stringify(all[y]))
      }
    } catch {
      // ignore quota / unavailable localStorage
    }
  }, [all])

  const rates = all[year]

  const setRates = useCallback(
    (next: RateTables) => setAll((prev) => ({ ...prev, [year]: next })),
    [year],
  )

  const reset = useCallback(
    () => setAll((prev) => ({ ...prev, [year]: defaultRatesFor(year) })),
    [year],
  )

  const isModified = useMemo(
    () => JSON.stringify(rates) !== JSON.stringify(TAX_YEAR_INFO[year].rates),
    [rates, year],
  )

  return { rates, setRates, reset, isModified }
}
