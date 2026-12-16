import type { RateTables } from './types'
import { DEFAULT_RATES_2026, DEFAULT_RATES_2027 } from './defaultRates'

// Everything that changes from one tax year to the next lives here: which years
// exist, each year's default rate tables, the contribution limits shown as hints
// beside the inputs, and the source line for the notes panel. The engine itself
// is year-agnostic — it just takes whichever RateTables it is handed.

export const TAX_YEARS = [2026, 2027] as const
export type TaxYear = (typeof TAX_YEARS)[number]

/**
 * The year used when nothing says otherwise. It stays 2026 so that share links
 * made before the year switch existed (which carry no year) keep their meaning.
 */
export const DEFAULT_TAX_YEAR: TaxYear = 2026

export function isTaxYear(value: unknown): value is TaxYear {
  return (TAX_YEARS as readonly unknown[]).includes(value)
}

/** Annual contribution limits, used only for the helper hints (never enforced). */
export interface ContributionLimits {
  contrib401k: number
  catchUp401k: number
  /** Most pay a plan may count when figuring contributions and the match (§401(a)(17)). */
  compLimit401k: number
  hsaSelf: number
  hsaFamily: number
  healthFsa: number
  dependentCareFsa: number
  dependentCareFsaMfs: number
  ira: number
  /** Monthly transit / parking exclusion. */
  transitMonthly: number
  /** Traditional IRA deduction phase-out, single filer covered by a workplace plan. */
  iraPhaseOutSingle: [number, number]
}

export interface TaxYearInfo {
  year: TaxYear
  /** Factory-default rate tables for the year. Never mutate — clone first. */
  rates: RateTables
  limits: ContributionLimits
  /** Source line shown at the foot of the notes panel. */
  sources: string
  /** Where the California bracket figures for this year come from. */
  caBracketNote: string
}

export const TAX_YEAR_INFO: Record<TaxYear, TaxYearInfo> = {
  2026: {
    year: 2026,
    rates: DEFAULT_RATES_2026,
    limits: {
      contrib401k: 24500,
      catchUp401k: 8000,
      compLimit401k: 360000,
      hsaSelf: 4400,
      hsaFamily: 8750,
      healthFsa: 3400,
      dependentCareFsa: 7500,
      dependentCareFsaMfs: 3750,
      ira: 7500,
      transitMonthly: 340,
      iraPhaseOutSingle: [81000, 91000],
    },
    sources:
      'Sources: IRS Rev. Proc. 2025-32 & IR-2025-111; NY Dept. of Taxation & Finance (2026 budget rate cuts); NYC Dept. of Finance; California FTB & EDD (2026 SDI 1.3%); WA ESD (2026 PFML 1.13% / WA Cares 0.58%). Compiled June 2026.',
    caBracketNote:
      'CA brackets/standard deduction use the latest published inflation-indexed values.',
  },
  2027: {
    year: 2027,
    rates: DEFAULT_RATES_2027,
    limits: {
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
    },
    sources:
      'Sources: IRS Rev. Proc. 2026-35 (brackets, standard deduction), IR-2026-136 (401(k)/IRA limits) & Rev. Proc. 2026-24 (HSA); SSA (2027 wage base $192,300); NY Tax Law §601 (2027 step of the FY2026 budget rate cut); NYC Dept. of Finance; California EDD 2027 withholding schedules & FTB indexing (SDI 1.4%); WA ESD (2027 PFML 1.2% total, 70.7% employee share / WA Cares 0.58%); NY DFS (2027 PFL 0.452%, max $451.81). Compiled December 2026.',
    caBracketNote:
      'CA brackets, standard deduction and exemption credit are the FTB’s latest indexed values (the ones California’s 2027 withholding schedules use); the FTB does not publish tax-year-2027 values until autumn 2027, so the final CA figure will differ slightly.',
  },
}

/** A fresh, independent copy of a year's default rate tables. */
export function defaultRatesFor(year: TaxYear): RateTables {
  return structuredClone(TAX_YEAR_INFO[year].rates)
}
