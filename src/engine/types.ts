// Core domain types for the take-home pay calculation engine.
// The engine is a pure function: (Inputs, RateTables) -> CalcResults.

import type { PayPeriods } from './payPeriods'
import type { RsuPattern } from './rsuSchedule'

export type FilingStatus = 'Single' | 'Married Filing Jointly'

/** One progressive tax bracket. `rate` is the marginal rate at/above the threshold. */
export interface Bracket {
  /** Lower bound of this bracket for a Single filer. */
  singleThreshold: number
  /** Lower bound of this bracket for Married Filing Jointly. */
  marriedThreshold: number
  /** Marginal tax rate applied within this bracket (e.g. 0.22 for 22%). */
  rate: number
}

/** A value that differs by filing status. */
export interface FilingPair {
  single: number
  married: number
}

/** Scalar parameters and rates feeding the engine (the "Rates 2026 · Parameters" block). */
export interface RateParams {
  fedStdDeduction: FilingPair
  nyStdDeduction: FilingPair
  caStdDeduction: FilingPair
  caExemptionCredit: FilingPair
  /** Income above which the Additional Medicare rate applies. */
  addlMedicareThreshold: FilingPair
  /** Social Security wage base (cap on SS-taxable wages). */
  ssWageBase: number
  ssRate: number
  medicareRate: number
  addlMedicareRate: number
  /** CA State Disability Insurance rate (uncapped, on gross). */
  caSdiRate: number
  /** WA Cares long-term-care rate (uncapped, on gross). */
  waCaresRate: number
  /** WA Paid Family & Medical Leave employee rate. */
  waPfmlRate: number
  /** Wage cap for WA PFML. */
  waPfmlWageCap: number
  /** NY Paid Family Leave rate (on gross). */
  nyPflRate: number
  /** Annual dollar cap for NY PFL. */
  nyPflAnnualCap: number
  /** Federal flat withholding rate on supplemental pay (bonus, RSUs). */
  fedSupplementalRate: number
  /** Federal flat rate on supplemental pay above the high threshold. */
  fedSupplementalHighRate: number
  /** Supplemental pay in a year above which the high federal rate applies. */
  fedSupplementalHighThreshold: number
  /** NY State flat withholding rate on supplemental pay. */
  nySupplementalRate: number
  /** NYC flat withholding rate on supplemental pay. */
  nycSupplementalRate: number
  /** CA flat withholding rate on bonuses and stock compensation. */
  caSupplementalRate: number
  /** Federal cap on the state-and-local-tax (SALT) itemized deduction. */
  saltCap: number
  /** Income above which the SALT cap phases down toward its $10,000 floor. */
  saltPhaseOutThreshold: number
  /** Cash gifts a non-itemizer may deduct on top of the standard deduction. */
  nonItemizerCharitableCap: FilingPair
  /** NY income above which itemized deductions start to be cut back. */
  nyItemizedAdjustmentStart: FilingPair
  /** Federal AGI above which California limits itemized deductions. */
  caItemizedLimitThreshold: FilingPair
}

/** The full editable rate-table set. */
export interface RateTables {
  federal: Bracket[]
  nyState: Bracket[]
  nycResident: Bracket[]
  caState: Bracket[]
  params: RateParams
}

/** User-editable inputs (the Excel's yellow cells). */
export interface Inputs {
  /** Base salary — the regular-paycheck part of W-2 wages. */
  grossSalary: number
  /** Cash bonus paid during the year (supplemental pay). */
  bonus: number
  /** Value at vest of RSUs vesting during the year (supplemental pay). */
  rsuVest: number
  /**
   * Off (the default): `rsuVest` is used as typed. On: the RSU value for the
   * year is worked out from the grant and its vesting schedule below.
   */
  rsuUseSchedule: boolean
  /** Total value of the RSU grant. */
  rsuGrant: number
  /** Length of the vesting period, in years (1–5). */
  rsuVestYears: number
  /** How the grant is split across those years. */
  rsuPattern: RsuPattern
  /** Percent vesting in each year when the pattern is 'custom' (five slots, unused ones 0). */
  rsuCustomPcts: number[]
  /** Which year of the schedule is being shown (1 = the first). */
  rsuYear: number
  filingStatus: FilingStatus
  contrib401k: number
  hsa: number
  healthFsa: number
  dependentCareFsa: number
  traditionalIra: number
  otherPreTax: number
  /**
   * Employer 401(k) match: the percent of each dollar you contribute that the
   * employer adds (50 = 50 cents on the dollar). 0 = no match entered.
   */
  matchRatePct: number
  /** The match stops once your own contributions reach this percent of salary (6 = 6%). */
  matchUpToPct: number
  /** Paychecks in a year: 12 monthly, 24 twice a month, 26 every two weeks, 52 weekly. */
  payPeriods: PayPeriods
  /**
   * Your share of the medical insurance premium, PER PAYCHECK. Like the dental
   * and vision premiums it is taken out of pay before tax.
   */
  medicalPremium: number
  /** Your share of the dental premium, per paycheck. */
  dentalPremium: number
  /** Your share of the vision premium, per paycheck. */
  visionPremium: number
  /**
   * Off (the default): the standard deduction is used on every return, as in the
   * source workbook. On: each return takes the larger of standard and itemized.
   */
  itemize: boolean
  /** Deductible home mortgage interest. */
  mortgageInterest: number
  /** Real-estate (and other deductible property) tax paid. */
  propertyTax: number
  /** Charitable gifts. */
  charitable: number
  /** Any other itemized deductions, already net of their own limits (e.g. medical above 7.5%). */
  otherItemized: number
}

/** Itemized pre-tax contributions plus their subtotal. */
export interface Contributions {
  contrib401k: number
  hsa: number
  healthFsa: number
  dependentCareFsa: number
  traditionalIra: number
  otherPreTax: number
  subtotal: number
}

/** What you pay toward employer insurance, as yearly amounts. */
export interface Premiums {
  medical: number
  dental: number
  vision: number
  /** medical + dental + vision, for the year. */
  subtotal: number
  /** The three premiums added up for one paycheck. */
  perPaycheck: number
  /** Paychecks in the year — the multiplier between the two. */
  payPeriods: PayPeriods
}

/** Where the year's W-2 wages come from. */
export interface IncomeBreakdown {
  salary: number
  bonus: number
  rsuVest: number
  /** bonus + rsuVest. */
  supplemental: number
  /** salary + supplemental — the total W-2 wages every tax is figured on. */
  total: number
}

/**
 * What the bonus and RSUs cost and leave behind in one location. They are
 * ordinary wages, so at filing they are taxed exactly like salary — but they sit
 * on top of it, in the highest brackets the salary reaches. Employers usually
 * withhold on them at flat rates instead, which is where the gap comes from.
 */
export interface SupplementalResult {
  /** Bonus + RSU value before tax. */
  gross: number
  /** Extra tax caused by this pay: taxes with it minus taxes on salary alone. */
  tax: number
  /** gross − tax. */
  net: number
  /** tax ÷ gross (0 when there is no supplemental pay). */
  effectiveRate: number
  /** Estimated withholding at the flat supplemental rates, plus payroll taxes. */
  withheld: number
  /** tax − withheld. Positive: still owed at filing. Negative: refunded. */
  withholdingGap: number
}

/** One return's choice between the standard deduction and itemizing. */
export interface DeductionDetail {
  standard: number
  /** Itemized total after that return's own limits (0 when itemizing is off). */
  itemized: number
  used: 'standard' | 'itemized'
  /** The deduction actually taken — the larger of the two. */
  amount: number
}

/** The federal choice, with the pieces that explain the itemized total. */
export interface FederalDeductionDetail extends DeductionDetail {
  /** State/local income-type taxes plus property tax, before the cap. */
  saltPaid: number
  /** The SALT cap at this income. */
  saltCap: number
  /** min(saltPaid, saltCap). */
  saltAllowed: number
  /** Charitable gifts above the 0.5%-of-AGI floor. */
  charitableAllowed: number
  /** The 2/37 cut that applies to income in the top bracket. */
  highIncomeReduction: number
}

/** Deductions taken in one location. */
export interface LocationDeductions {
  /** Whether the user turned itemizing on. */
  itemizing: boolean
  federal: FederalDeductionDetail
  /** null where there is no state income tax (Washington). */
  state: DeductionDetail | null
}

/** Itemized taxes for one location plus their subtotal. */
export interface TaxBreakdown {
  federalIncome: number
  fica: number
  stateIncome: number
  cityLocal: number
  caSdi: number
  waCares: number
  waPfml: number
  nyPfl: number
  subtotal: number
}

/** Full result set for a single location column. */
export interface LocationResult {
  /** Stable key: 'nyc' | 'seattle' | 'sfBay'. */
  key: LocationKey
  /** Human-readable label, e.g. "New York City". */
  label: string
  /** Total W-2 wages (salary + bonus + RSUs). Same as `income.total`. */
  gross: number
  income: IncomeBreakdown
  contributions: Contributions
  /** Insurance premiums for the year (the same in every location). */
  premiums: Premiums
  deductions: LocationDeductions
  taxes: TaxBreakdown
  /** Gross minus taxes, contributions and insurance premiums — what hits your bank. */
  cashTakeHome: number
  /**
   * The part of cash take-home that arrives in regular paychecks: what the
   * salary alone would leave. cashTakeHome = regularCashTakeHome + supplemental.net.
   */
  regularCashTakeHome: number
  supplemental: SupplementalResult
  /** Cash take-home plus contributions (money still yours, in accounts). */
  totalValueRetained: number
  /** Taxes / gross. */
  effectiveTaxRate: number
  /** Cash take-home / gross. */
  takeHomeRate: number
  /** Total taxes if contributions had been $0 (baseline). */
  taxesIfZeroContrib: number
  /** Tax saved by the contributions (baseline minus actual). */
  taxSavedByContrib: number
  /** Tax saved by itemizing: taxes with the standard deduction everywhere, minus actual. */
  taxSavedByItemizing: number
  /** Tax saved because the premiums come out before tax: taxes without them, minus actual. */
  taxSavedByPremiums: number
}

export type LocationKey = 'nyc' | 'seattle' | 'sfBay'

/** Engine output: one result per location. */
export interface CalcResults {
  nyc: LocationResult
  seattle: LocationResult
  sfBay: LocationResult
}
