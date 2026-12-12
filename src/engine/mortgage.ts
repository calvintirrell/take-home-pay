// ---------------------------------------------------------------------------
// Mortgage arithmetic for the Budget tab's "buy" mode. Pure functions:
// a fixed-rate payment, the full monthly housing cost around it, the home price
// a given monthly budget supports, and the lender's two debt-to-income ratios.
// ---------------------------------------------------------------------------

export interface MortgageInputs {
  /** Purchase price. 0 means "not entered yet". */
  homePrice: number
  /** Down payment as a fraction of the price (0.2 = 20%). */
  downPaymentPct: number
  /** Annual interest rate in percent (6.5 = 6.5%). */
  ratePct: number
  termYears: number
  /** Annual property tax as a percent of the price (1.1 = 1.1%). */
  propertyTaxRatePct: number
  /** Homeowner's insurance per year. */
  insuranceAnnual: number
  /** HOA dues or co-op maintenance per month. */
  hoaMonthly: number
  /** Annual mortgage-insurance rate in percent of the loan, charged while the down payment is under 20%. */
  pmiRatePct: number
}

export const DEFAULT_MORTGAGE: MortgageInputs = {
  homePrice: 0,
  downPaymentPct: 0.2,
  ratePct: 0,
  termYears: 30,
  propertyTaxRatePct: 0,
  insuranceAnnual: 0,
  hoaMonthly: 0,
  pmiRatePct: 0,
}

/** Below this down payment lenders add mortgage insurance. */
export const PMI_DOWN_PAYMENT_THRESHOLD = 0.2
/** Conventional guideline: housing up to 28% of gross income, all debt up to 36%. */
export const LENDER_FRONT_RATIO = 0.28
export const LENDER_BACK_RATIO = 0.36

export interface MortgagePayment {
  downPayment: number
  loan: number
  principalAndInterest: number
  propertyTax: number
  insurance: number
  hoa: number
  pmi: number
  /** Everything above added up — the monthly cost of the home. */
  total: number
  /** Interest paid in the first twelve months (what an itemizer would deduct). */
  firstYearInterest: number
  /** Property tax for a full year. */
  propertyTaxAnnual: number
}

const clamp01 = (x: number): number => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0)
const nonNegative = (x: number): number => (Number.isFinite(x) && x > 0 ? x : 0)

/** Level monthly payment on a fixed-rate loan. A 0% rate is simply the loan spread over the term. */
export function monthlyPrincipalAndInterest(
  loan: number,
  ratePct: number,
  termYears: number,
): number {
  const n = Math.round(nonNegative(termYears) * 12)
  if (loan <= 0 || n === 0) return 0
  const r = nonNegative(ratePct) / 100 / 12
  if (r === 0) return loan / n
  return (loan * r) / (1 - Math.pow(1 + r, -n))
}

/** Interest paid over the first twelve payments. */
export function firstYearInterest(loan: number, ratePct: number, termYears: number): number {
  const payment = monthlyPrincipalAndInterest(loan, ratePct, termYears)
  const r = nonNegative(ratePct) / 100 / 12
  const months = Math.min(12, Math.round(nonNegative(termYears) * 12))
  let balance = loan
  let interest = 0
  for (let i = 0; i < months; i++) {
    const thisMonth = balance * r
    interest += thisMonth
    balance -= payment - thisMonth
  }
  return interest
}

/** Monthly cost per dollar of price that scales with the price (loan payment, tax, mortgage insurance). */
function costPerPriceDollar(m: MortgageInputs): number {
  const down = clamp01(m.downPaymentPct)
  const loanShare = 1 - down
  const pi = monthlyPrincipalAndInterest(loanShare, m.ratePct, m.termYears)
  const tax = nonNegative(m.propertyTaxRatePct) / 100 / 12
  const pmi =
    down < PMI_DOWN_PAYMENT_THRESHOLD ? (loanShare * nonNegative(m.pmiRatePct)) / 100 / 12 : 0
  return pi + tax + pmi
}

/** The full monthly cost of owning the home described by the inputs. */
export function mortgagePayment(m: MortgageInputs): MortgagePayment {
  const price = nonNegative(m.homePrice)
  const down = clamp01(m.downPaymentPct)
  const downPayment = price * down
  const loan = price - downPayment
  const principalAndInterest = monthlyPrincipalAndInterest(loan, m.ratePct, m.termYears)
  const propertyTaxAnnual = (price * nonNegative(m.propertyTaxRatePct)) / 100
  const propertyTax = propertyTaxAnnual / 12
  const insurance = nonNegative(m.insuranceAnnual) / 12
  const hoa = nonNegative(m.hoaMonthly)
  const pmi =
    down < PMI_DOWN_PAYMENT_THRESHOLD ? (loan * nonNegative(m.pmiRatePct)) / 100 / 12 : 0
  return {
    downPayment,
    loan,
    principalAndInterest,
    propertyTax,
    insurance,
    hoa,
    pmi,
    total: principalAndInterest + propertyTax + insurance + hoa + pmi,
    firstYearInterest: firstYearInterest(loan, m.ratePct, m.termYears),
    propertyTaxAnnual,
  }
}

/**
 * The highest price whose total monthly cost fits `monthlyBudget`, with the same
 * down-payment share, rate, term, tax rate, insurance and dues. Zero when the
 * fixed costs alone already use the budget up.
 */
export function maxHomePrice(monthlyBudget: number, m: MortgageInputs): number {
  const fixed = nonNegative(m.insuranceAnnual) / 12 + nonNegative(m.hoaMonthly)
  const available = monthlyBudget - fixed
  const perDollar = costPerPriceDollar(m)
  if (available <= 0 || perDollar <= 0) return 0
  return available / perDollar
}

export interface LenderCheck {
  /** Housing cost ÷ gross monthly income. */
  frontRatio: number
  /** (Housing cost + other debt payments) ÷ gross monthly income. */
  backRatio: number
  passesFront: boolean
  passesBack: boolean
  /** The most housing cost both limits allow at this income and debt. */
  maxHousing: number
}

/** The conventional 28/36 test. */
export function lenderCheck(
  housingMonthly: number,
  otherDebtMonthly: number,
  grossAnnual: number,
): LenderCheck {
  const grossMonthly = grossAnnual / 12
  const frontRatio = grossMonthly === 0 ? 0 : housingMonthly / grossMonthly
  const backRatio = grossMonthly === 0 ? 0 : (housingMonthly + otherDebtMonthly) / grossMonthly
  return {
    frontRatio,
    backRatio,
    passesFront: grossMonthly > 0 && frontRatio <= LENDER_FRONT_RATIO,
    passesBack: grossMonthly > 0 && backRatio <= LENDER_BACK_RATIO,
    maxHousing: Math.max(
      0,
      Math.min(
        LENDER_FRONT_RATIO * grossMonthly,
        LENDER_BACK_RATIO * grossMonthly - otherDebtMonthly,
      ),
    ),
  }
}
