import type {
  Bracket,
  CalcResults,
  Contributions,
  DeductionDetail,
  FederalDeductionDetail,
  FilingPair,
  FilingStatus,
  IncomeBreakdown,
  Inputs,
  LocationDeductions,
  LocationKey,
  LocationResult,
  Premiums,
  RateParams,
  RateTables,
  SupplementalResult,
} from './types'
import { rsuVestForYear } from './rsuSchedule'
import {
  caItemizedDeduction,
  federalDeduction,
  nyItemizedDeduction,
  type ItemizedAmounts,
} from './itemized'

// ---------------------------------------------------------------------------
// Pure calculation engine — a faithful port of the "Calculator" sheet logic.
// Validated to the cent against the source workbook (see calc.test.ts).
//
// Three subtle rules carried over from the spreadsheet:
//   1. Income-tax base (federal & NY) is reduced by ALL pre-tax contributions.
//   2. CA income-tax base is reduced by all contributions EXCEPT the HSA
//      (California does not recognize the HSA deduction).
//   3. The FICA base is reduced ONLY by HSA / FSA / Dependent-Care FSA / Other —
//      NOT by 401(k) or Traditional IRA (those lower income tax but not FICA).
//
// Beyond the spreadsheet: a cash bonus and vesting RSUs ("supplemental pay") are
// added to salary to make total W-2 wages, and every tax is figured on that
// total. The engine also reports what the supplemental pay costs on its own (the
// tax with it minus the tax on salary alone) and how that compares with the flat
// rates employers usually withhold on it.
//
// Also beyond the spreadsheet: insurance premiums (medical, dental, vision). The
// employee's share is entered per paycheck and taken out before tax under the
// employer's cafeteria plan, so for tax purposes it behaves exactly like the
// "other pre-tax" amount: it lowers the income-tax bases (federal, NY and CA)
// and the FICA base, and leaves the gross-wage surcharges alone. Unlike a
// contribution it is money spent, not money moved into an account, so it is
// reported on its own and comes out of take-home in full.
//
// Also beyond the spreadsheet: itemized deductions (see itemized.ts). They are
// off unless the user turns them on, so the default model is still the
// workbook's standard-deduction-everywhere model.
// ---------------------------------------------------------------------------

const isMfj = (fs: FilingStatus): boolean => fs === 'Married Filing Jointly'

/** Pick the value for the active filing status. */
function pick(pair: FilingPair, fs: FilingStatus): number {
  return isMfj(fs) ? pair.married : pair.single
}

/**
 * Progressive tax via the marginal incremental-rate method — equivalent to the
 * Excel `SUMPRODUCT((income>threshold)*(income-threshold)*incrementalRate)`.
 * Brackets must be ordered by ascending threshold with non-decreasing rates.
 */
export function bracketTax(taxable: number, brackets: Bracket[], fs: FilingStatus): number {
  let tax = 0
  let prevRate = 0
  for (const b of brackets) {
    const threshold = isMfj(fs) ? b.marriedThreshold : b.singleThreshold
    const incrementalRate = b.rate - prevRate
    if (taxable > threshold) {
      tax += (taxable - threshold) * incrementalRate
    }
    prevRate = b.rate
  }
  return tax
}

/**
 * FICA = Social Security (capped at the wage base) + Medicare (uncapped)
 * + Additional Medicare above the filing-status threshold. `wage` is the
 * FICA-taxable wage (gross minus the FICA-reducing contributions).
 */
export function ficaTax(wage: number, p: RateParams, fs: FilingStatus): number {
  const socialSecurity = p.ssRate * Math.min(wage, p.ssWageBase)
  const medicare = p.medicareRate * wage
  const additionalMedicare =
    p.addlMedicareRate * Math.max(0, wage - pick(p.addlMedicareThreshold, fs))
  return socialSecurity + medicare + additionalMedicare
}

/** Safe division that returns 0 instead of NaN/Infinity (mirrors IFERROR). */
function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator
}

const LOCATION_LABELS: Record<LocationKey, string> = {
  nyc: 'New York City',
  seattle: 'Seattle (WA)',
  sfBay: 'SF Bay Area (CA)',
}

/** One location's taxes before the subtotal is added. */
interface LocationTaxes {
  federalIncome: number
  fica: number
  stateIncome: number
  cityLocal: number
  caSdi: number
  waCares: number
  waPfml: number
  nyPfl: number
}

/** The six pre-tax contribution amounts. */
type ContribAmounts = Omit<Contributions, 'subtotal'>

const NO_CONTRIBUTIONS: ContribAmounts = {
  contrib401k: 0,
  hsa: 0,
  healthFsa: 0,
  dependentCareFsa: 0,
  traditionalIra: 0,
  otherPreTax: 0,
}

const LOCATION_KEYS: LocationKey[] = ['nyc', 'seattle', 'sfBay']

/**
 * The amounts the taxes are figured on: contributions plus pre-tax insurance
 * premiums. Premiums get the same tax treatment as "other pre-tax", so they are
 * added there — for the tax arithmetic only, never for what is reported.
 */
function withPremiums(c: ContribAmounts, premiums: number): ContribAmounts {
  return premiums === 0 ? c : { ...c, otherPreTax: c.otherPreTax + premiums }
}

/** Per-paycheck premiums turned into yearly amounts. */
export function annualPremiums(
  inputs: Pick<Inputs, 'payPeriods' | 'medicalPremium' | 'dentalPremium' | 'visionPremium'>,
): Premiums {
  const { payPeriods } = inputs
  const medical = inputs.medicalPremium * payPeriods
  const dental = inputs.dentalPremium * payPeriods
  const vision = inputs.visionPremium * payPeriods
  return {
    medical,
    dental,
    vision,
    subtotal: medical + dental + vision,
    perPaycheck: inputs.medicalPremium + inputs.dentalPremium + inputs.visionPremium,
    payPeriods,
  }
}

function totalTax(t: LocationTaxes): number {
  return (
    t.federalIncome +
    t.fica +
    t.stateIncome +
    t.cityLocal +
    t.caSdi +
    t.waCares +
    t.waPfml +
    t.nyPfl
  )
}

function incomeTax(t: LocationTaxes): number {
  return t.federalIncome + t.stateIncome + t.cityLocal
}

/** A location's taxes together with the deductions that produced them. */
interface LocationComputation {
  taxes: LocationTaxes
  deductions: LocationDeductions
}

const standardOnly = (standard: number): DeductionDetail => ({
  standard,
  itemized: 0,
  used: 'standard',
  amount: standard,
})

/** Pick the larger of a state's standard deduction and its itemized total. */
function stateChoice(standard: number, itemized: number): DeductionDetail {
  const used = itemized > standard ? 'itemized' : 'standard'
  return { standard, itemized, used, amount: used === 'itemized' ? itemized : standard }
}

/**
 * Every tax in every location for a given amount of W-2 wages, a given set of
 * contributions and (optionally) itemized deductions. `calculate` runs this for
 * the real scenario and for each baseline it reports against: $0 contributions
 * (the "tax saved" memo), salary without bonus/RSUs (what the supplemental pay
 * costs), and the standard deduction everywhere (what itemizing saves).
 *
 * `itemized` is null when itemizing is off. In that case the arithmetic is the
 * workbook's, unchanged.
 */
function taxesByLocation(
  wages: number,
  c: ContribAmounts,
  itemized: ItemizedAmounts | null,
  rates: RateTables,
  fs: FilingStatus,
): Record<LocationKey, LocationComputation> {
  const p = rates.params
  const { contrib401k, hsa, healthFsa, dependentCareFsa, traditionalIra, otherPreTax } = c

  // --- Three distinct pre-tax bases (see header comment) ---
  const incomeBaseReduction =
    contrib401k + hsa + healthFsa + dependentCareFsa + traditionalIra + otherPreTax
  const caBaseReduction =
    contrib401k + healthFsa + dependentCareFsa + traditionalIra + otherPreTax // excl HSA
  const ficaBaseReduction = hsa + healthFsa + dependentCareFsa + otherPreTax // excl 401k & IRA

  // Adjusted gross income, as the federal and New York returns see it.
  const agi = Math.max(0, wages - incomeBaseReduction)

  // --- State deductions: standard, or the larger of standard and itemized ---
  const nyDeduction = itemized
    ? stateChoice(pick(p.nyStdDeduction, fs), nyItemizedDeduction(agi, itemized, fs, p))
    : standardOnly(pick(p.nyStdDeduction, fs))
  const caDeduction = itemized
    ? stateChoice(pick(p.caStdDeduction, fs), caItemizedDeduction(agi, itemized, fs, p))
    : standardOnly(pick(p.caStdDeduction, fs))

  // --- State taxable bases and taxes ---
  const nyTaxable = Math.max(0, wages - incomeBaseReduction - nyDeduction.amount)
  const caTaxable = Math.max(0, wages - caBaseReduction - caDeduction.amount)
  const ficaWage = Math.max(0, wages - ficaBaseReduction)

  const fica = ficaTax(ficaWage, p, fs)
  const nyTax = bracketTax(nyTaxable, rates.nyState, fs)
  const nycTax = bracketTax(nyTaxable, rates.nycResident, fs)
  const caTax = Math.max(
    0,
    bracketTax(caTaxable, rates.caState, fs) - pick(p.caExemptionCredit, fs),
  )

  // Location surcharges — charged on GROSS wages, unaffected by contributions.
  const caSdi = p.caSdiRate * wages
  const waCares = p.waCaresRate * wages
  const waPfml = p.waPfmlRate * Math.min(wages, p.waPfmlWageCap)
  const nyPfl = Math.min(p.nyPflRate * wages, p.nyPflAnnualCap)

  // --- Federal: the deduction depends on the location, because the state and
  // local taxes paid there are themselves an itemized deduction (SALT). Income
  // taxes count, and so do mandatory contributions to state disability and paid
  // leave funds; WA Cares is left out.
  const fedStandard = pick(p.fedStdDeduction, fs)
  const topBracketStart = rates.federal.length
    ? isMfj(fs)
      ? rates.federal[rates.federal.length - 1].marriedThreshold
      : rates.federal[rates.federal.length - 1].singleThreshold
    : Infinity
  const federalFor = (stateLocalTaxes: number): FederalDeductionDetail =>
    itemized
      ? federalDeduction(agi, stateLocalTaxes, itemized, fs, p, topBracketStart)
      : {
          ...standardOnly(fedStandard),
          saltPaid: 0,
          saltCap: 0,
          saltAllowed: 0,
          charitableAllowed: 0,
          highIncomeReduction: 0,
        }
  const fedTaxWith = (d: FederalDeductionDetail): number =>
    bracketTax(Math.max(0, wages - incomeBaseReduction - d.amount), rates.federal, fs)

  const fedNyc = federalFor(nyTax + nycTax + nyPfl)
  const fedSeattle = federalFor(waPfml)
  const fedSf = federalFor(caTax + caSdi)

  const itemizing = itemized !== null
  const none = { stateIncome: 0, cityLocal: 0, caSdi: 0, waCares: 0, waPfml: 0, nyPfl: 0 }
  return {
    nyc: {
      taxes: {
        ...none,
        federalIncome: fedTaxWith(fedNyc),
        fica,
        stateIncome: nyTax,
        cityLocal: nycTax,
        nyPfl,
      },
      deductions: { itemizing, federal: fedNyc, state: nyDeduction },
    },
    seattle: {
      taxes: { ...none, federalIncome: fedTaxWith(fedSeattle), fica, waCares, waPfml },
      deductions: { itemizing, federal: fedSeattle, state: null },
    },
    sfBay: {
      taxes: { ...none, federalIncome: fedTaxWith(fedSf), fica, stateIncome: caTax, caSdi },
      deductions: { itemizing, federal: fedSf, state: caDeduction },
    },
  }
}

/**
 * Income tax an employer would typically withhold on supplemental pay using the
 * flat-rate method: one federal rate (a higher one past the threshold) plus each
 * location's own flat rate. Washington has no income tax, so nothing there.
 */
function flatSupplementalWithholding(
  supplemental: number,
  p: RateParams,
): Record<LocationKey, number> {
  const federal =
    p.fedSupplementalRate * Math.min(supplemental, p.fedSupplementalHighThreshold) +
    p.fedSupplementalHighRate * Math.max(0, supplemental - p.fedSupplementalHighThreshold)
  return {
    nyc: federal + (p.nySupplementalRate + p.nycSupplementalRate) * supplemental,
    seattle: federal,
    sfBay: federal + p.caSupplementalRate * supplemental,
  }
}

/** Run the full model. Pure: no side effects, no I/O. */
export function calculate(inputs: Inputs, rates: RateTables): CalcResults {
  const fs = inputs.filingStatus
  const { contrib401k, hsa, healthFsa, dependentCareFsa, traditionalIra, otherPreTax } = inputs

  const salary = inputs.grossSalary
  // Typed directly, or worked out from the grant's vesting schedule.
  const rsuVest = rsuVestForYear(inputs)
  const supplementalPay = inputs.bonus + rsuVest
  const gross = salary + supplementalPay
  const income: IncomeBreakdown = {
    salary,
    bonus: inputs.bonus,
    rsuVest,
    supplemental: supplementalPay,
    total: gross,
  }

  const amounts: ContribAmounts = {
    contrib401k,
    hsa,
    healthFsa,
    dependentCareFsa,
    traditionalIra,
    otherPreTax,
  }
  const contributions: Contributions = {
    ...amounts,
    subtotal: contrib401k + hsa + healthFsa + dependentCareFsa + traditionalIra + otherPreTax,
  }

  const itemized: ItemizedAmounts | null = inputs.itemize
    ? {
        mortgageInterest: inputs.mortgageInterest,
        propertyTax: inputs.propertyTax,
        charitable: inputs.charitable,
        otherItemized: inputs.otherItemized,
      }
    : null

  const premiums = annualPremiums(inputs)
  // What the taxes see: contributions plus the pre-tax premiums.
  const taxed = withPremiums(amounts, premiums.subtotal)

  const actual = taxesByLocation(gross, taxed, itemized, rates, fs)
  // Baseline ($0 contributions, premiums still paid) — powers the "tax saved" memo.
  const zeroContrib = taxesByLocation(
    gross,
    withPremiums(NO_CONTRIBUTIONS, premiums.subtotal),
    itemized,
    rates,
    fs,
  )
  // No premiums — what paying them before tax is measured against.
  const noPremiums =
    premiums.subtotal === 0 ? actual : taxesByLocation(gross, amounts, itemized, rates, fs)
  // Salary alone — what the regular paychecks would be taxed without bonus/RSUs.
  const salaryOnly =
    supplementalPay === 0 ? actual : taxesByLocation(salary, taxed, itemized, rates, fs)
  // Standard deduction everywhere — what itemizing is measured against.
  const standardEverywhere =
    itemized === null ? actual : taxesByLocation(gross, taxed, null, rates, fs)
  const flatWithholding = flatSupplementalWithholding(supplementalPay, rates.params)

  const build = (key: LocationKey): LocationResult => {
    const taxes = actual[key].taxes
    const subtotal = totalTax(taxes)
    const taxesIfZeroContrib = totalTax(zeroContrib[key].taxes)
    const cashTakeHome = gross - subtotal - contributions.subtotal - premiums.subtotal

    const base = salaryOnly[key].taxes
    const supplementalTax = subtotal - totalTax(base)
    // Payroll taxes (FICA and the state surcharges) are withheld at their real
    // amount; only the income-tax part uses the flat rates.
    const payrollPart = supplementalTax - (incomeTax(taxes) - incomeTax(base))
    const withheld = flatWithholding[key] + payrollPart
    const supplemental: SupplementalResult = {
      gross: supplementalPay,
      tax: supplementalTax,
      net: supplementalPay - supplementalTax,
      effectiveRate: ratio(supplementalTax, supplementalPay),
      withheld,
      withholdingGap: supplementalTax - withheld,
    }

    return {
      key,
      label: LOCATION_LABELS[key],
      gross,
      income,
      contributions,
      premiums,
      deductions: actual[key].deductions,
      taxes: { ...taxes, subtotal },
      cashTakeHome,
      regularCashTakeHome: cashTakeHome - supplemental.net,
      supplemental,
      totalValueRetained: cashTakeHome + contributions.subtotal,
      effectiveTaxRate: ratio(subtotal, gross),
      takeHomeRate: ratio(cashTakeHome, gross),
      taxesIfZeroContrib,
      taxSavedByContrib: taxesIfZeroContrib - subtotal,
      taxSavedByItemizing: totalTax(standardEverywhere[key].taxes) - subtotal,
      taxSavedByPremiums: totalTax(noPremiums[key].taxes) - subtotal,
    }
  }

  const [nyc, seattle, sfBay] = LOCATION_KEYS.map(build)
  return { nyc, seattle, sfBay }
}
