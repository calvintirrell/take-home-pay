import type {
  Bracket,
  CalcResults,
  Contributions,
  FilingPair,
  FilingStatus,
  IncomeBreakdown,
  Inputs,
  LocationKey,
  LocationResult,
  RateParams,
  RateTables,
  SupplementalResult,
} from './types'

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

/**
 * Every tax in every location for a given amount of W-2 wages and a given set of
 * contributions. `calculate` runs this three times: for the real scenario, for
 * the same wages with $0 contributions (the "tax saved" memo), and for the salary
 * without bonus/RSUs (to isolate what the supplemental pay costs).
 */
function taxesByLocation(
  wages: number,
  c: ContribAmounts,
  rates: RateTables,
  fs: FilingStatus,
): Record<LocationKey, LocationTaxes> {
  const p = rates.params
  const { contrib401k, hsa, healthFsa, dependentCareFsa, traditionalIra, otherPreTax } = c

  // --- Three distinct pre-tax bases (see header comment) ---
  const incomeBaseReduction =
    contrib401k + hsa + healthFsa + dependentCareFsa + traditionalIra + otherPreTax
  const caBaseReduction =
    contrib401k + healthFsa + dependentCareFsa + traditionalIra + otherPreTax // excl HSA
  const ficaBaseReduction = hsa + healthFsa + dependentCareFsa + otherPreTax // excl 401k & IRA

  // --- Taxable bases ---
  const fedTaxable = Math.max(0, wages - incomeBaseReduction - pick(p.fedStdDeduction, fs))
  const nyTaxable = Math.max(0, wages - incomeBaseReduction - pick(p.nyStdDeduction, fs))
  const caTaxable = Math.max(0, wages - caBaseReduction - pick(p.caStdDeduction, fs))
  const ficaWage = Math.max(0, wages - ficaBaseReduction)

  // --- Taxes ---
  const fedTax = bracketTax(fedTaxable, rates.federal, fs)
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

  const none = { stateIncome: 0, cityLocal: 0, caSdi: 0, waCares: 0, waPfml: 0, nyPfl: 0 }
  return {
    nyc: {
      ...none,
      federalIncome: fedTax,
      fica,
      stateIncome: nyTax,
      cityLocal: nycTax,
      nyPfl,
    },
    seattle: { ...none, federalIncome: fedTax, fica, waCares, waPfml },
    sfBay: { ...none, federalIncome: fedTax, fica, stateIncome: caTax, caSdi },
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
  const supplementalPay = inputs.bonus + inputs.rsuVest
  const gross = salary + supplementalPay
  const income: IncomeBreakdown = {
    salary,
    bonus: inputs.bonus,
    rsuVest: inputs.rsuVest,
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

  const actual = taxesByLocation(gross, amounts, rates, fs)
  // Baseline ($0 contributions) — powers the "tax saved" memo.
  const zeroContrib = taxesByLocation(gross, NO_CONTRIBUTIONS, rates, fs)
  // Salary alone — what the regular paychecks would be taxed without bonus/RSUs.
  const salaryOnly =
    supplementalPay === 0 ? actual : taxesByLocation(salary, amounts, rates, fs)
  const flatWithholding = flatSupplementalWithholding(supplementalPay, rates.params)

  const build = (key: LocationKey): LocationResult => {
    const taxes = actual[key]
    const subtotal = totalTax(taxes)
    const taxesIfZeroContrib = totalTax(zeroContrib[key])
    const cashTakeHome = gross - subtotal - contributions.subtotal

    const base = salaryOnly[key]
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
      taxes: { ...taxes, subtotal },
      cashTakeHome,
      regularCashTakeHome: cashTakeHome - supplemental.net,
      supplemental,
      totalValueRetained: cashTakeHome + contributions.subtotal,
      effectiveTaxRate: ratio(subtotal, gross),
      takeHomeRate: ratio(cashTakeHome, gross),
      taxesIfZeroContrib,
      taxSavedByContrib: taxesIfZeroContrib - subtotal,
    }
  }

  const [nyc, seattle, sfBay] = LOCATION_KEYS.map(build)
  return { nyc, seattle, sfBay }
}
