import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Bracket, FilingPair, RateParams, RateTables } from '../engine/types'
import { MAX_AMOUNT, MAX_BRACKETS, boundedNumber } from '../lib/limits'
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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A saved bracket table, or null if any part of it is not what a table holds. */
function readBrackets(value: unknown): Bracket[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_BRACKETS) return null
  const out: Bracket[] = []
  for (const row of value) {
    if (!isRecord(row)) return null
    const single = boundedNumber(row.singleThreshold, -1)
    const married = boundedNumber(row.marriedThreshold, -1)
    const rate = boundedNumber(row.rate, -1, 1)
    if (single < 0 || married < 0 || rate < 0) return null
    out.push({ singleThreshold: single, marriedThreshold: married, rate })
  }
  return out
}

/** A saved parameter, checked against the shape and size of its default. */
function readParam<T extends number | FilingPair>(value: unknown, fallback: T): T {
  if (typeof fallback === 'number') {
    // Rates are fractions (0.062); everything else is dollars.
    return boundedNumber(value, fallback, fallback <= 1 ? 1 : MAX_AMOUNT) as T
  }
  if (!isRecord(value)) return fallback
  const single = boundedNumber(value.single, -1)
  const married = boundedNumber(value.married, -1)
  return single < 0 || married < 0 ? fallback : ({ single, married } as T)
}

/**
 * Rebuild a full, valid set of rate tables from whatever was stored. Storage is
 * shared with every other page on this host and outlives app versions, so it is
 * read as untrusted text: a table or parameter that is not exactly the expected
 * shape (finite, non-negative, bounded numbers) is replaced by its default, and
 * anything unexpected is dropped. Nothing that comes back can crash a
 * calculation or put NaN on screen.
 */
export function sanitizeRates(raw: unknown, defaults: RateTables): RateTables {
  if (!isRecord(raw)) return defaults
  const savedParams = isRecord(raw.params) ? raw.params : {}
  const params = { ...defaults.params }
  for (const key of Object.keys(defaults.params) as (keyof RateParams)[]) {
    if (Object.prototype.hasOwnProperty.call(savedParams, key)) {
      ;(params[key] as number | FilingPair) = readParam(savedParams[key], defaults.params[key])
    }
  }
  return {
    federal: readBrackets(raw.federal) ?? defaults.federal,
    nyState: readBrackets(raw.nyState) ?? defaults.nyState,
    nycResident: readBrackets(raw.nycResident) ?? defaults.nycResident,
    caState: readBrackets(raw.caState) ?? defaults.caState,
    params,
  }
}

function loadRates(year: TaxYear): RateTables {
  const defaults = defaultRatesFor(year)
  try {
    const raw = localStorage.getItem(STORAGE_KEYS[year])
    if (!raw) return defaults
    return sanitizeRates(JSON.parse(raw), defaults)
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
