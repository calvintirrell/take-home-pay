import type { FederalDeductionDetail, FilingStatus, RateParams } from './types'

// ---------------------------------------------------------------------------
// Itemized deductions — federal, New York and California.
//
// Off by default: the source workbook assumes the standard deduction everywhere,
// and that is what the model does until the user turns itemizing on. When it is
// on, each return (federal, NY, CA) independently takes the larger of its
// standard deduction and its itemized total, as a real filer may.
//
// Yearly dollar amounts (SALT cap, California's limitation threshold) live in
// RateParams. The figures below are written into the statutes and do not index.
// ---------------------------------------------------------------------------

/** The four amounts the user enters. State and local income taxes are added by the model. */
export interface ItemizedAmounts {
  mortgageInterest: number
  propertyTax: number
  charitable: number
  otherItemized: number
}

// --- Federal (as amended by the 2025 budget act, effective 2026) ---
/** The SALT cap never phases down below this. */
export const SALT_FLOOR = 10000
/** The SALT cap shrinks by this share of income above the phase-down threshold. */
export const SALT_PHASE_DOWN_RATE = 0.3
/** Only charitable gifts above this share of AGI are deductible by itemizers. */
export const CHARITABLE_FLOOR_RATE = 0.005
/**
 * Itemized deductions are cut by 2/37 of the lesser of the deductions or the
 * income in the top bracket, which caps their value at 35 cents on the dollar.
 */
export const TOP_BRACKET_HAIRCUT = 2 / 37

// --- New York (Form IT-196, line 46/47) ---
const NY_PHASE_WIDTH = 50000
const NY_SECOND_TIER_START = 475000
const NY_HALF_START = 525000
const NY_CHARITABLE_ONLY_START = 1_000_000
const NY_QUARTER_CHARITABLE_START = 10_000_000

// --- California (Schedule CA (540), line 29 worksheet) ---
const CA_LIMIT_AGI_RATE = 0.06
const CA_LIMIT_DEDUCTION_RATE = 0.8

const isMfj = (fs: FilingStatus): boolean => fs === 'Married Filing Jointly'

/** The forms round the phase-in fraction to four decimal places. */
const round4 = (x: number): number => Math.round(x * 10000) / 10000

/** The SALT cap for a given income: the year's cap, phased down above the threshold, never below the floor. */
export function saltCapFor(agi: number, p: RateParams): number {
  const reduction = SALT_PHASE_DOWN_RATE * Math.max(0, agi - p.saltPhaseOutThreshold)
  return Math.max(SALT_FLOOR, p.saltCap - reduction)
}

/**
 * The federal choice between standard and itemized for one location.
 * @param agi federal adjusted gross income (wages minus pre-tax contributions)
 * @param stateLocalTaxes deductible state/local taxes the model computed for the location
 * @param topBracketStart where the highest federal bracket begins for this filing status
 */
export function federalDeduction(
  agi: number,
  stateLocalTaxes: number,
  amounts: ItemizedAmounts,
  fs: FilingStatus,
  p: RateParams,
  topBracketStart: number,
): FederalDeductionDetail {
  const saltPaid = stateLocalTaxes + amounts.propertyTax
  const saltCap = saltCapFor(agi, p)
  const saltAllowed = Math.min(saltPaid, saltCap)
  const charitableAllowed = Math.max(0, amounts.charitable - CHARITABLE_FLOOR_RATE * agi)

  const beforeHaircut =
    saltAllowed + amounts.mortgageInterest + charitableAllowed + amounts.otherItemized
  const highIncomeReduction =
    TOP_BRACKET_HAIRCUT * Math.min(beforeHaircut, Math.max(0, agi - topBracketStart))
  const itemized = beforeHaircut - highIncomeReduction

  // Non-itemizers may still deduct a capped amount of cash gifts on top of the
  // standard deduction.
  const charitableCap = isMfj(fs)
    ? p.nonItemizerCharitableCap.married
    : p.nonItemizerCharitableCap.single
  const standard =
    (isMfj(fs) ? p.fedStdDeduction.married : p.fedStdDeduction.single) +
    Math.min(amounts.charitable, charitableCap)

  const used = itemized > standard ? 'itemized' : 'standard'
  return {
    standard,
    itemized,
    used,
    amount: used === 'itemized' ? itemized : standard,
    saltPaid,
    saltCap,
    saltAllowed,
    charitableAllowed,
    highIncomeReduction,
  }
}

/**
 * New York itemized deductions after the high-income adjustment. New York
 * follows the pre-2018 federal rules: property tax is deductible in full, state
 * and local income taxes are not deductible at all, and there is no charitable
 * floor. Above set income levels the total is cut by 25%, then 50%, and past $1M
 * only half (past $10M a quarter) of charitable gifts remains.
 */
export function nyItemizedDeduction(
  nyAgi: number,
  amounts: ItemizedAmounts,
  fs: FilingStatus,
  p: RateParams,
): number {
  const total =
    amounts.propertyTax + amounts.mortgageInterest + amounts.charitable + amounts.otherItemized
  const start = isMfj(fs)
    ? p.nyItemizedAdjustmentStart.married
    : p.nyItemizedAdjustmentStart.single

  if (nyAgi > NY_QUARTER_CHARITABLE_START) return 0.25 * amounts.charitable
  if (nyAgi > NY_CHARITABLE_ONLY_START) return 0.5 * amounts.charitable
  if (nyAgi > NY_HALF_START) return 0.5 * total
  if (nyAgi > NY_SECOND_TIER_START) {
    // Worksheet 4: 25%, plus a second 25% phased in over the next $50,000.
    const fraction = round4(
      Math.min(nyAgi - NY_SECOND_TIER_START, NY_PHASE_WIDTH) / NY_PHASE_WIDTH,
    )
    return total - 0.25 * total * (1 + fraction)
  }
  if (nyAgi > start) {
    // Worksheet 3: 25%, phased in over the first $50,000 above the starting point.
    const fraction = round4(Math.min(nyAgi - start, NY_PHASE_WIDTH) / NY_PHASE_WIDTH)
    return total - 0.25 * total * fraction
  }
  return total
}

/**
 * California itemized deductions after the high-income limitation. California
 * does not allow state income tax or SDI, has no SALT cap on property tax, and
 * above the threshold reduces the total by the smaller of 6% of the excess
 * income or 80% of the deductions. The test uses federal AGI.
 */
export function caItemizedDeduction(
  federalAgi: number,
  amounts: ItemizedAmounts,
  fs: FilingStatus,
  p: RateParams,
): number {
  const total =
    amounts.propertyTax + amounts.mortgageInterest + amounts.charitable + amounts.otherItemized
  const threshold = isMfj(fs)
    ? p.caItemizedLimitThreshold.married
    : p.caItemizedLimitThreshold.single
  if (federalAgi <= threshold) return total
  const reduction = Math.min(
    CA_LIMIT_AGI_RATE * (federalAgi - threshold),
    CA_LIMIT_DEDUCTION_RATE * total,
  )
  return total - reduction
}
