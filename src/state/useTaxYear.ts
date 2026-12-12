import { useCallback, useState } from 'react'
import { DEFAULT_TAX_YEAR, isTaxYear, type TaxYear } from '../engine/taxYears'
import { decodeTaxYear } from '../lib/shareUrl'

// Which tax year the app is showing. Order of precedence on load:
//   1. a shared link (its `y` param, or 2026 for links made before `y` existed),
//   2. the year picked last time on this device,
//   3. the default year.
const STORAGE_KEY = 'thp.taxYear'

function initialTaxYear(): TaxYear {
  const fromUrl = decodeTaxYear(window.location.search)
  if (fromUrl !== null) return fromUrl
  try {
    const stored = Number(localStorage.getItem(STORAGE_KEY))
    if (isTaxYear(stored)) return stored
  } catch {
    // ignore unavailable localStorage
  }
  return DEFAULT_TAX_YEAR
}

export function useTaxYear(): [TaxYear, (year: TaxYear) => void] {
  const [taxYear, setState] = useState<TaxYear>(initialTaxYear)

  const setTaxYear = useCallback((year: TaxYear) => {
    setState(year)
    try {
      localStorage.setItem(STORAGE_KEY, String(year))
    } catch {
      // ignore quota / unavailable localStorage
    }
  }, [])

  return [taxYear, setTaxYear]
}
