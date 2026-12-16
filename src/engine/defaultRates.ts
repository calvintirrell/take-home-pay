import type { RateTables } from './types'
import { DEFAULT_PAY_PERIODS } from './payPeriods'
import { DEFAULT_RSU_YEARS, type RsuPattern } from './rsuSchedule'

// 2026 rate tables, ported verbatim from the "Rates 2026" sheet of the source
// workbook. Sources: IRS Rev. Proc. 2025-32 & IR-2025-111; NY Dept. of Taxation
// & Finance (2026 budget rate cuts); NYC Dept. of Finance; California FTB & EDD
// (2026 SDI 1.3%); WA ESD (2026 PFML 1.13% / WA Cares 0.58%). Compiled June 2026.
//
// The supplemental-pay withholding rates at the foot of `params` are not from the
// workbook: federal 22% (37% above $1M) per IRS Pub. 15; NY State 11.70% and NYC
// 4.25% per the NY withholding tables; California 10.23% on bonuses and stock
// compensation per the EDD.
//
// The itemized-deduction figures are not from the workbook either: the SALT cap
// ($40,400 in 2026, rising 1% a year) and its phase-down threshold come from the
// 2025 federal budget act; the $1,000 / $2,000 charitable deduction for
// non-itemizers from the same act; New York's adjustment starting points from
// Form IT-196; and California's limitation threshold from Schedule CA (540). As
// with the California brackets, each year carries the FTB's latest published
// threshold (2026: the tax-year-2025 figure; 2027: that figure indexed by the
// 3.4% the FTB announced for 2026).
//
// These are the *defaults*. The UI lets the user override any value (persisted
// locally); see Phase 3. Treat this object as the single source of truth for the
// "factory reset" state.

export const DEFAULT_RATES_2026: RateTables = {
  // Federal income tax (2026, Rev. Proc. 2025-32)
  federal: [
    { singleThreshold: 0, marriedThreshold: 0, rate: 0.1 },
    { singleThreshold: 12400, marriedThreshold: 24800, rate: 0.12 },
    { singleThreshold: 50400, marriedThreshold: 100800, rate: 0.22 },
    { singleThreshold: 105700, marriedThreshold: 211400, rate: 0.24 },
    { singleThreshold: 201775, marriedThreshold: 403550, rate: 0.32 },
    { singleThreshold: 256225, marriedThreshold: 512450, rate: 0.35 },
    { singleThreshold: 640600, marriedThreshold: 768700, rate: 0.37 },
  ],

  // New York State income tax (2026)
  nyState: [
    { singleThreshold: 0, marriedThreshold: 0, rate: 0.039 },
    { singleThreshold: 8500, marriedThreshold: 17150, rate: 0.044 },
    { singleThreshold: 11700, marriedThreshold: 23600, rate: 0.0515 },
    { singleThreshold: 13900, marriedThreshold: 27900, rate: 0.054 },
    { singleThreshold: 80650, marriedThreshold: 161550, rate: 0.059 },
    { singleThreshold: 215400, marriedThreshold: 323200, rate: 0.0685 },
    { singleThreshold: 1077550, marriedThreshold: 2155350, rate: 0.0965 },
    { singleThreshold: 5000000, marriedThreshold: 5000000, rate: 0.103 },
    { singleThreshold: 25000000, marriedThreshold: 25000000, rate: 0.109 },
  ],

  // New York City resident income tax (2026)
  nycResident: [
    { singleThreshold: 0, marriedThreshold: 0, rate: 0.03078 },
    { singleThreshold: 12000, marriedThreshold: 21600, rate: 0.03762 },
    { singleThreshold: 25000, marriedThreshold: 45000, rate: 0.03819 },
    { singleThreshold: 50000, marriedThreshold: 90000, rate: 0.03876 },
  ],

  // California State income tax (2026)
  caState: [
    { singleThreshold: 0, marriedThreshold: 0, rate: 0.01 },
    { singleThreshold: 10756, marriedThreshold: 21512, rate: 0.02 },
    { singleThreshold: 25499, marriedThreshold: 50998, rate: 0.04 },
    { singleThreshold: 40245, marriedThreshold: 80490, rate: 0.06 },
    { singleThreshold: 55866, marriedThreshold: 111732, rate: 0.08 },
    { singleThreshold: 70606, marriedThreshold: 141212, rate: 0.093 },
    { singleThreshold: 360659, marriedThreshold: 721318, rate: 0.103 },
    { singleThreshold: 432787, marriedThreshold: 865574, rate: 0.113 },
    { singleThreshold: 721314, marriedThreshold: 1442628, rate: 0.123 },
  ],

  params: {
    fedStdDeduction: { single: 16100, married: 32200 },
    nyStdDeduction: { single: 8000, married: 16050 },
    caStdDeduction: { single: 5706, married: 11412 },
    caExemptionCredit: { single: 158, married: 316 },
    addlMedicareThreshold: { single: 200000, married: 250000 },
    ssWageBase: 184500,
    ssRate: 0.062,
    medicareRate: 0.0145,
    addlMedicareRate: 0.009,
    caSdiRate: 0.013,
    waCaresRate: 0.0058,
    waPfmlRate: 0.00807,
    waPfmlWageCap: 184500,
    nyPflRate: 0.00388,
    nyPflAnnualCap: 400,
    fedSupplementalRate: 0.22,
    fedSupplementalHighRate: 0.37,
    fedSupplementalHighThreshold: 1000000,
    nySupplementalRate: 0.117,
    nycSupplementalRate: 0.0425,
    caSupplementalRate: 0.1023,
    saltCap: 40400,
    saltPhaseOutThreshold: 505000,
    nonItemizerCharitableCap: { single: 1000, married: 2000 },
    nyItemizedAdjustmentStart: { single: 100000, married: 200000 },
    caItemizedLimitThreshold: { single: 252203, married: 504411 },
  },
}

// 2027 rate tables. Unlike 2026 these do not come from the source workbook —
// they were compiled December 2026 from the published figures:
//   • Federal brackets + standard deduction: IRS Rev. Proc. 2026-35.
//   • Social Security wage base $192,300: SSA announcement, October 2026.
//   • New York State: the second step of the FY2026 budget's rate cut (the five
//     lowest rates each drop another 0.1 point); thresholds and the standard
//     deduction are unchanged, and the FY2027 budget changed no rates.
//   • New York City: unchanged.
//   • California: brackets, standard deduction and exemption credit are the
//     FTB's latest indexed values (3.4% indexing), as used in the EDD's 2027
//     withholding schedules. The FTB does not publish tax-year-2027 indexed
//     values until autumn 2027, so these are the latest that exist.
//   • CA SDI 1.4% (EDD); WA PFML 1.2% total premium × 70.7% employee share =
//     0.8484%, capped at the Social Security wage base (WA ESD); WA Cares 0.58%;
//     NY Paid Family Leave 0.452% up to $451.81 (NY DFS / WCB).
export const DEFAULT_RATES_2027: RateTables = {
  // Federal income tax (2027, Rev. Proc. 2026-35)
  federal: [
    { singleThreshold: 0, marriedThreshold: 0, rate: 0.1 },
    { singleThreshold: 12800, marriedThreshold: 25600, rate: 0.12 },
    { singleThreshold: 52025, marriedThreshold: 104050, rate: 0.22 },
    { singleThreshold: 109125, marriedThreshold: 218250, rate: 0.24 },
    { singleThreshold: 208325, marriedThreshold: 416650, rate: 0.32 },
    { singleThreshold: 264550, marriedThreshold: 529100, rate: 0.35 },
    { singleThreshold: 661375, marriedThreshold: 793650, rate: 0.37 },
  ],

  // New York State income tax (2027)
  nyState: [
    { singleThreshold: 0, marriedThreshold: 0, rate: 0.038 },
    { singleThreshold: 8500, marriedThreshold: 17150, rate: 0.043 },
    { singleThreshold: 11700, marriedThreshold: 23600, rate: 0.0505 },
    { singleThreshold: 13900, marriedThreshold: 27900, rate: 0.053 },
    { singleThreshold: 80650, marriedThreshold: 161550, rate: 0.058 },
    { singleThreshold: 215400, marriedThreshold: 323200, rate: 0.0685 },
    { singleThreshold: 1077550, marriedThreshold: 2155350, rate: 0.0965 },
    { singleThreshold: 5000000, marriedThreshold: 5000000, rate: 0.103 },
    { singleThreshold: 25000000, marriedThreshold: 25000000, rate: 0.109 },
  ],

  // New York City resident income tax (2027 — unchanged from 2026)
  nycResident: [
    { singleThreshold: 0, marriedThreshold: 0, rate: 0.03078 },
    { singleThreshold: 12000, marriedThreshold: 21600, rate: 0.03762 },
    { singleThreshold: 25000, marriedThreshold: 45000, rate: 0.03819 },
    { singleThreshold: 50000, marriedThreshold: 90000, rate: 0.03876 },
  ],

  // California State income tax (latest FTB-indexed values; see header note)
  caState: [
    { singleThreshold: 0, marriedThreshold: 0, rate: 0.01 },
    { singleThreshold: 11456, marriedThreshold: 22912, rate: 0.02 },
    { singleThreshold: 27157, marriedThreshold: 54314, rate: 0.04 },
    { singleThreshold: 42861, marriedThreshold: 85722, rate: 0.06 },
    { singleThreshold: 59498, marriedThreshold: 118996, rate: 0.08 },
    { singleThreshold: 75197, marriedThreshold: 150394, rate: 0.093 },
    { singleThreshold: 384109, marriedThreshold: 768218, rate: 0.103 },
    { singleThreshold: 460927, marriedThreshold: 921854, rate: 0.113 },
    { singleThreshold: 768213, marriedThreshold: 1536426, rate: 0.123 },
  ],

  params: {
    fedStdDeduction: { single: 16600, married: 33200 },
    nyStdDeduction: { single: 8000, married: 16050 },
    caStdDeduction: { single: 5900, married: 11800 },
    caExemptionCredit: { single: 158, married: 316 },
    addlMedicareThreshold: { single: 200000, married: 250000 },
    ssWageBase: 192300,
    ssRate: 0.062,
    medicareRate: 0.0145,
    addlMedicareRate: 0.009,
    caSdiRate: 0.014,
    waCaresRate: 0.0058,
    waPfmlRate: 0.008484,
    waPfmlWageCap: 192300,
    nyPflRate: 0.00452,
    nyPflAnnualCap: 451.81,
    fedSupplementalRate: 0.22,
    fedSupplementalHighRate: 0.37,
    fedSupplementalHighThreshold: 1000000,
    nySupplementalRate: 0.117,
    nycSupplementalRate: 0.0425,
    caSupplementalRate: 0.1023,
    saltCap: 40804,
    saltPhaseOutThreshold: 510050,
    nonItemizerCharitableCap: { single: 1000, married: 2000 },
    nyItemizedAdjustmentStart: { single: 100000, married: 200000 },
    caItemizedLimitThreshold: { single: 260778, married: 521561 },
  },
}

/** The RSU schedule switched off, with its fields at their starting values. */
export const NO_RSU_SCHEDULE = {
  rsuUseSchedule: false,
  rsuGrant: 0,
  rsuVestYears: DEFAULT_RSU_YEARS,
  rsuPattern: 'equal' as RsuPattern,
  rsuCustomPcts: [25, 25, 25, 25, 0],
  rsuYear: 1,
}

/** Default inputs mirroring the source workbook's sample (Single, $180k). */
export const DEFAULT_INPUTS = {
  grossSalary: 180000,
  bonus: 0,
  rsuVest: 0,
  ...NO_RSU_SCHEDULE,
  filingStatus: 'Single' as const,
  contrib401k: 24500,
  hsa: 4400,
  healthFsa: 0,
  dependentCareFsa: 0,
  traditionalIra: 0,
  otherPreTax: 0,
  matchRatePct: 0,
  matchUpToPct: 0,
  payPeriods: DEFAULT_PAY_PERIODS,
  medicalPremium: 0,
  dentalPremium: 0,
  visionPremium: 0,
  itemize: false,
  mortgageInterest: 0,
  propertyTax: 0,
  charitable: 0,
  otherItemized: 0,
}

/** No employer 401(k) match — handy for building scenarios. */
export const NO_MATCH = {
  matchRatePct: 0,
  matchUpToPct: 0,
}

/** No insurance premiums, paid every two weeks — handy for building scenarios. */
export const NO_PREMIUMS = {
  payPeriods: DEFAULT_PAY_PERIODS,
  medicalPremium: 0,
  dentalPremium: 0,
  visionPremium: 0,
}

/** The itemized-deduction inputs in their "off" state — handy for building scenarios. */
export const NO_ITEMIZED = {
  itemize: false,
  mortgageInterest: 0,
  propertyTax: 0,
  charitable: 0,
  otherItemized: 0,
}
