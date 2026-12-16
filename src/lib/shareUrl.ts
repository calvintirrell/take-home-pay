import type { Inputs } from '../engine/types'
import { DEFAULT_INPUTS } from '../engine/defaultRates'
import { DEFAULT_TAX_YEAR, isTaxYear, type TaxYear } from '../engine/taxYears'
import { isPayPeriods } from '../engine/payPeriods'

// Encodes/decodes the user inputs into short URL query params so a scenario can
// be shared by copying the link. Only inputs travel in the URL; edited rate
// tables stay in localStorage (they would bloat the link). The tax year rides
// along as `y` so the link reopens on the same year's rates.

const SHORT = {
  grossSalary: 'g',
  bonus: 'b',
  rsuVest: 'rsu',
  filingStatus: 'fs',
  contrib401k: 'k',
  hsa: 'hsa',
  healthFsa: 'fsa',
  dependentCareFsa: 'dc',
  traditionalIra: 'ira',
  otherPreTax: 'o',
  matchRatePct: 'mr',
  matchUpToPct: 'mu',
  payPeriods: 'pp',
  medicalPremium: 'med',
  dentalPremium: 'den',
  visionPremium: 'vis',
  itemize: 'it',
  mortgageInterest: 'mi',
  propertyTax: 'pt',
  charitable: 'ch',
  otherItemized: 'oi',
} as const

/** Query param carrying the tax year. */
const YEAR_PARAM = 'y'

const NUMERIC_KEYS: (keyof typeof SHORT)[] = [
  'grossSalary',
  'bonus',
  'rsuVest',
  'contrib401k',
  'hsa',
  'healthFsa',
  'dependentCareFsa',
  'traditionalIra',
  'otherPreTax',
  'matchRatePct',
  'matchUpToPct',
  'payPeriods',
  'medicalPremium',
  'dentalPremium',
  'visionPremium',
  'mortgageInterest',
  'propertyTax',
  'charitable',
  'otherItemized',
]

/** Serialize inputs into a query string (no leading "?"). */
export function encodeInputs(inputs: Inputs, taxYear: TaxYear = DEFAULT_TAX_YEAR): string {
  const p = new URLSearchParams()
  p.set(YEAR_PARAM, String(taxYear))
  for (const key of NUMERIC_KEYS) {
    p.set(SHORT[key], String(inputs[key]))
  }
  p.set(SHORT.filingStatus, inputs.filingStatus === 'Married Filing Jointly' ? 'm' : 's')
  p.set(SHORT.itemize, inputs.itemize ? '1' : '0')
  return p.toString()
}

/**
 * Parse inputs from a query string. Returns null when none of our params are
 * present (so the app falls back to defaults). Missing individual fields fall
 * back to the default value; invalid numbers are ignored.
 */
export function decodeInputs(search: string): Inputs | null {
  const p = new URLSearchParams(search)
  const hasAny = Object.values(SHORT).some((short) => p.has(short))
  if (!hasAny) return null

  const num = (key: keyof typeof SHORT, fallback: number): number => {
    const raw = p.get(SHORT[key])
    if (raw === null) return fallback
    const n = Number(raw)
    return Number.isFinite(n) && n >= 0 ? n : fallback
  }

  // Only the four real pay schedules are accepted; anything else means the default.
  const payPeriods = num('payPeriods', DEFAULT_INPUTS.payPeriods)

  return {
    grossSalary: num('grossSalary', DEFAULT_INPUTS.grossSalary),
    bonus: num('bonus', DEFAULT_INPUTS.bonus),
    rsuVest: num('rsuVest', DEFAULT_INPUTS.rsuVest),
    filingStatus: p.get(SHORT.filingStatus) === 'm' ? 'Married Filing Jointly' : 'Single',
    contrib401k: num('contrib401k', DEFAULT_INPUTS.contrib401k),
    hsa: num('hsa', DEFAULT_INPUTS.hsa),
    healthFsa: num('healthFsa', DEFAULT_INPUTS.healthFsa),
    dependentCareFsa: num('dependentCareFsa', DEFAULT_INPUTS.dependentCareFsa),
    traditionalIra: num('traditionalIra', DEFAULT_INPUTS.traditionalIra),
    otherPreTax: num('otherPreTax', DEFAULT_INPUTS.otherPreTax),
    matchRatePct: num('matchRatePct', DEFAULT_INPUTS.matchRatePct),
    matchUpToPct: num('matchUpToPct', DEFAULT_INPUTS.matchUpToPct),
    payPeriods: isPayPeriods(payPeriods) ? payPeriods : DEFAULT_INPUTS.payPeriods,
    medicalPremium: num('medicalPremium', DEFAULT_INPUTS.medicalPremium),
    dentalPremium: num('dentalPremium', DEFAULT_INPUTS.dentalPremium),
    visionPremium: num('visionPremium', DEFAULT_INPUTS.visionPremium),
    itemize: p.get(SHORT.itemize) === '1',
    mortgageInterest: num('mortgageInterest', DEFAULT_INPUTS.mortgageInterest),
    propertyTax: num('propertyTax', DEFAULT_INPUTS.propertyTax),
    charitable: num('charitable', DEFAULT_INPUTS.charitable),
    otherItemized: num('otherItemized', DEFAULT_INPUTS.otherItemized),
  }
}

/**
 * Read the tax year from a query string. Returns null when the link carries
 * nothing of ours. A link that has inputs but no (valid) `y` predates the year
 * switch, so it means the default year.
 */
export function decodeTaxYear(search: string): TaxYear | null {
  const p = new URLSearchParams(search)
  const year = Number(p.get(YEAR_PARAM))
  if (p.has(YEAR_PARAM) && isTaxYear(year)) return year
  const hasInputs = Object.values(SHORT).some((short) => p.has(short))
  return hasInputs || p.has(YEAR_PARAM) ? DEFAULT_TAX_YEAR : null
}

/** Build an absolute shareable URL for the given inputs, based on the current page. */
export function buildShareUrl(inputs: Inputs, taxYear: TaxYear = DEFAULT_TAX_YEAR): string {
  const { origin, pathname } = window.location
  return `${origin}${pathname}?${encodeInputs(inputs, taxYear)}`
}
