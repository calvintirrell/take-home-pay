import {
  buildBudget,
  monthlySplit,
  HOUSING_TIERS,
  type BudgetInputs,
  type BudgetPeriod,
  type MonthlyExpenses,
  type MoveInCosts,
} from '../engine/budget'
import type { MortgageInputs } from '../engine/mortgage'
import { cashPerPaycheck, payCadence } from '../engine/payPeriods'
import { salaryAtOffset, salaryRange, SALARY_SLIDER_SPAN } from '../engine/salaryRange'
import type { CalcResults, Inputs } from '../engine/types'
import type { TaxYear } from '../engine/taxYears'
import { pct, sanitizeAmount, usd } from '../lib/format'

interface Props {
  results: CalcResults
  inputs: Inputs
  /** The salary typed on the Calculator tab; the slider's fixed centre. */
  salaryAnchor: number
  /** Move the calculator's gross salary (the slider and its reset button). */
  onSalaryChange: (grossSalary: number) => void
  taxYear: TaxYear
  budget: BudgetInputs
  onChange: (next: BudgetInputs) => void
  /** Send a home's first-year interest and property tax to the calculator's itemized deductions. */
  onApplyItemized: (mortgageInterest: number, propertyTax: number) => void
}

const EXPENSE_FIELDS: { key: keyof MonthlyExpenses; label: string; hint: string }[] = [
  {
    key: 'utilities',
    label: 'Utilities & internet',
    hint: 'Power, gas, water, phone, internet',
  },
  { key: 'groceries', label: 'Groceries & dining', hint: 'Food at home and out' },
  {
    key: 'transport',
    label: 'Transport',
    hint: 'Transit pass, or car payment, gas and parking',
  },
  {
    key: 'insurance',
    label: 'Insurance',
    hint: 'Renters, car, and anything not taken from pay',
  },
  { key: 'debt', label: 'Debt payments', hint: 'Student loans, cards, other loans' },
  {
    key: 'savings',
    label: 'Savings & investing',
    hint: 'Beyond the pre-tax accounts already counted',
  },
  { key: 'other', label: 'Everything else', hint: 'Subscriptions, fun, travel, gifts' },
]

const MOVE_IN_FIELDS: { key: keyof MoveInCosts; label: string }[] = [
  { key: 'deposit', label: 'Security deposit' },
  { key: 'movers', label: 'Movers & travel' },
  { key: 'brokerFee', label: 'Broker or application fees' },
  { key: 'other', label: 'Furniture & other one-time costs' },
]

const card = 'rounded-xl border border-slate-200 bg-surface p-5 shadow-sm'
const eyebrow =
  'text-xs font-semibold uppercase tracking-widest text-sky-600 dark:text-sky-400'

/** A compact labeled dollar input. */
function MoneyField({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string
  label: string
  hint?: string
  value: number
  onChange: (n: number) => void
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="relative mt-1">
        <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
          $
        </span>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          value={value === 0 ? '' : value.toLocaleString('en-US')}
          placeholder="0"
          onChange={(e) => onChange(sanitizeAmount(e.target.value))}
          className="w-full rounded-md border border-slate-300 bg-surface py-2 pl-7 pr-3 text-right font-mono text-slate-900 shadow-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
        />
      </div>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

/** A labeled decimal input with a unit, committed when the field is left. */
function DecimalField({
  id,
  label,
  hint,
  value,
  suffix,
  onCommit,
}: {
  id: string
  label: string
  hint?: string
  value: number
  suffix: string
  onCommit: (n: number) => void
}) {
  const shown = value === 0 ? '' : String(Number(value.toFixed(4)))
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="relative mt-1">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          defaultValue={shown}
          key={shown}
          placeholder="0"
          onBlur={(e) => onCommit(sanitizeAmount(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
          className="w-full rounded-md border border-slate-300 bg-surface py-2 pl-3 pr-8 text-right font-mono text-slate-900 shadow-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
        />
        <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400">
          {suffix}
        </span>
      </div>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

const TERMS = [30, 20, 15, 10]

const SPLIT_COLORS = {
  housing: 'bg-sky-600',
  spending: 'bg-orange-500',
  savings: 'bg-green-500',
  leftover: 'bg-slate-300',
} as const

/** Negative amounts read as "−$1,234", and tiny ones never as "-$0". */
function signed(value: number): string {
  if (Math.abs(value) < 0.5) return usd(0)
  return value < 0 ? `−${usd(-value)}` : usd(value)
}

export function BudgetView({
  results,
  inputs,
  salaryAnchor,
  onSalaryChange,
  taxYear,
  budget,
  onChange,
  onApplyItemized,
}: Props) {
  const b = buildBudget(results, budget)
  const hasSupplemental = results.nyc.income.supplemental > 0
  const set = <K extends keyof BudgetInputs>(key: K, value: BudgetInputs[K]) =>
    onChange({ ...budget, [key]: value })

  const m = budget.mortgage
  const setMortgage = (patch: Partial<MortgageInputs>) => set('mortgage', { ...m, ...patch })
  const buying = budget.mode === 'buy'
  const split = monthlySplit(b)
  const range = salaryRange(salaryAnchor, inputs.grossSalary)
  const salaryChange =
    range.offset === 0
      ? 'as entered'
      : `${range.offset > 0 ? '+' : '−'}${usd(Math.abs(range.offset))}`
  // The slider and the city cards always show the target share; in buy mode the
  // headline can differ, because it shows what the entered home actually costs.
  const targetPct = Math.min(1, Math.max(0, budget.housingPct))

  const periods: { title: string; p: BudgetPeriod }[] = [
    { title: 'Monthly', p: b.periods.monthly },
    { title: 'First 6 months', p: b.periods.sixMonth },
    { title: 'Full year', p: b.periods.yearly },
  ]
  const rows: {
    label: string
    get: (p: BudgetPeriod) => number
    emphasis?: boolean
    signed?: boolean
  }[] = [
    { label: 'Take-home pay', get: (p) => p.income, emphasis: true },
    { label: 'Housing (rent or payment)', get: (p) => p.housing },
    { label: 'Other spending', get: (p) => p.spending },
    { label: 'Savings & investing', get: (p) => p.savings },
    { label: 'One-time move-in costs', get: (p) => p.oneTime },
    { label: 'Left over', get: (p) => p.leftover, emphasis: true, signed: true },
  ]

  return (
    <div className="mt-8 space-y-6">
      <p className="text-sm text-slate-600">
        Based on a {usd(inputs.grossSalary)} salary, {inputs.filingStatus}, {taxYear} — change
        these on the Calculator tab.
      </p>

      {/* Salary slider */}
      <section aria-label="Salary" className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className={eyebrow}>Try a different salary</h2>
          <p className="font-mono text-lg font-semibold tabular-nums text-slate-900">
            {usd(range.salary)}
            <span className="ml-2 text-sm font-normal text-slate-500">({salaryChange})</span>
          </p>
        </div>
        <label htmlFor="salarySlider" className="sr-only">
          Gross salary
        </label>
        <input
          id="salarySlider"
          type="range"
          min={range.minOffset}
          max={range.maxOffset}
          step={range.step}
          value={range.offset}
          aria-valuetext={`${usd(range.salary)} (${salaryChange})`}
          aria-describedby="salarySlider-hint"
          onChange={(e) =>
            onSalaryChange(salaryAtOffset(range.anchor, Number(e.target.value)))
          }
          className="mt-4 w-full accent-sky-600"
        />
        <div className="mt-1 flex items-center justify-between font-mono text-xs tabular-nums text-slate-500">
          <span>{usd(range.min)}</span>
          <span>{usd(range.max)}</span>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p id="salarySlider-hint" className="max-w-2xl text-xs text-slate-500">
            Gross salary, in {usd(range.step)} steps up to {usd(SALARY_SLIDER_SPAN)} either
            side of the {usd(range.anchor)} typed on the Calculator tab. It changes the salary
            there too. Bonus, RSUs and contributions stay as entered.
          </p>
          {range.offset !== 0 && (
            <button
              type="button"
              onClick={() => onSalaryChange(range.anchor)}
              className="rounded-md border border-slate-300 bg-surface px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-sky-300"
            >
              Back to {usd(range.anchor)}
            </button>
          )}
        </div>
      </section>

      {/* City picker */}
      <section aria-label="City" className={card}>
        <h2 className={eyebrow}>Where are you moving?</h2>
        <div
          role="radiogroup"
          aria-label="City to budget for"
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          {b.cities.map((c) => {
            const selected = c.key === budget.city
            return (
              <button
                key={c.key}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => set('city', c.key)}
                className={[
                  'rounded-lg border p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-sky-300',
                  selected
                    ? 'border-sky-600 bg-sky-50 ring-1 ring-sky-600'
                    : 'border-slate-200 hover:bg-slate-50',
                ].join(' ')}
              >
                <span className="block text-sm font-semibold text-slate-900">{c.label}</span>
                {/* The month leads because it is what the budget uses. The paycheck under
                    it is the same figure as the Calculator's "Cash per paycheck" card, on
                    the pay schedule chosen there. */}
                <span className="mt-1 block font-mono text-lg font-semibold tabular-nums text-slate-900">
                  {usd(c.monthlyIncome)}
                  <span className="ml-1 text-xs font-normal text-slate-500">
                    {hasSupplemental && budget.includeSupplemental
                      ? '/ month with bonus and RSUs'
                      : '/ month take-home'}
                  </span>
                </span>
                <span className="mt-1 block text-xs text-slate-600">
                  {payCadence(inputs.payPeriods)} ·{' '}
                  <span className="font-mono tabular-nums">
                    {usd(cashPerPaycheck(results[c.key], inputs.payPeriods))}
                  </span>{' '}
                  a paycheck
                </span>
                <span className="mt-1 block text-xs text-slate-600">
                  Housing at {pct(targetPct, 0)}:{' '}
                  <span className="font-mono tabular-nums">{usd(c.housing)}</span>
                </span>
              </button>
            )
          })}
        </div>

        <p className="mt-3 text-xs text-slate-500">
          The budget works by the month: a year of paychecks ÷ 12. The paycheck shown under
          each month follows the pay schedule chosen under &ldquo;Cash per paycheck&rdquo; on
          the Calculator tab.
        </p>

        {hasSupplemental && (
          <div className="mt-4 flex items-start gap-2">
            <input
              id="includeSupplemental"
              type="checkbox"
              checked={budget.includeSupplemental}
              aria-describedby="includeSupplemental-hint"
              onChange={(e) => set('includeSupplemental', e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-sky-600"
            />
            <div>
              <label
                htmlFor="includeSupplemental"
                className="text-sm font-medium text-slate-700"
              >
                Count bonus and RSUs in the monthly budget
              </label>
              <p id="includeSupplemental-hint" className="mt-0.5 text-xs text-slate-500">
                Off: the budget uses regular paychecks only, and the{' '}
                {usd(results[budget.city].supplemental.net)} a year kept from bonus and RSUs is
                extra.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* items-stretch: the income-check box is as tall as the housing box beside it. */}
      <div
        data-testid="housing-row"
        className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2"
      >
        {/* Housing target */}
        <section aria-label="Housing budget" className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className={eyebrow}>Housing budget · {b.label}</h2>
            <div
              role="radiogroup"
              aria-label="Rent or buy"
              className="inline-flex rounded-lg border border-slate-300 bg-surface p-0.5"
            >
              {(['rent', 'buy'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={budget.mode === mode}
                  onClick={() => set('mode', mode)}
                  className={[
                    'rounded-md px-3 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-sky-300',
                    budget.mode === mode
                      ? 'bg-sky-600 font-semibold text-white'
                      : 'text-slate-600 hover:bg-slate-100',
                  ].join(' ')}
                >
                  {mode === 'rent' ? 'Rent' : 'Buy'}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-3 font-mono text-4xl font-bold tabular-nums text-slate-900">
            {usd(b.housing.monthly)}
            <span className="ml-2 text-sm font-normal text-slate-500">per month</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {pct(b.housing.pct, 0)} of take-home · {pct(b.housing.shareOfGross, 0)} of gross
            pay
          </p>

          <label
            htmlFor="housingPct"
            className="mt-5 block text-sm font-medium text-slate-700"
          >
            Share of take-home for housing
          </label>
          <div className="mt-1 flex items-center gap-3">
            <input
              id="housingPct"
              type="range"
              min={10}
              max={60}
              step={1}
              value={Math.round(targetPct * 100)}
              onChange={(e) => set('housingPct', Number(e.target.value) / 100)}
              className="w-full accent-sky-600"
            />
            <span className="w-12 text-right font-mono text-sm tabular-nums text-slate-900">
              {pct(targetPct, 0)}
            </span>
          </div>

          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            {(Object.keys(HOUSING_TIERS) as (keyof typeof HOUSING_TIERS)[]).map((tier) => (
              <div key={tier} className="rounded-md bg-slate-50 p-2">
                <dt className="text-xs capitalize text-slate-600">
                  {tier} · {pct(HOUSING_TIERS[tier], 0)}
                </dt>
                <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                  {usd(b.housing.tiers[tier])}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Approval check */}
        {!buying && (
          <section aria-label="Landlord income check" className={card}>
            <h2 className={eyebrow}>Would a landlord approve it?</h2>
            <p className="mt-3 text-sm text-slate-700">
              Landlords in {b.label} commonly ask for {b.approval.label}. On{' '}
              {usd(b.income.grossAnnual)} of gross pay, the most that rule allows is:
            </p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {usd(b.approval.maxRent)}
              <span className="ml-2 text-sm font-normal text-slate-500">per month</span>
            </p>
            <p
              role="status"
              className={[
                'mt-3 rounded-md px-3 py-2 text-sm font-medium',
                b.approval.passes
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'bg-amber-50 text-amber-800',
              ].join(' ')}
            >
              {b.approval.passes
                ? `Your ${usd(b.housing.monthly)} target fits, with ${usd(b.approval.maxRent - b.housing.monthly)} to spare.`
                : `Your ${usd(b.housing.monthly)} target is ${usd(b.housing.monthly - b.approval.maxRent)} over; expect to need a guarantor or a larger deposit.`}
            </p>
            <p className="mt-3 text-xs text-slate-500">
              A common screening rule, not a guarantee. Individual landlords vary.
            </p>
          </section>
        )}
        {buying && b.purchase && (
          <section aria-label="Lender income check" className={card}>
            <h2 className={eyebrow}>Would a lender approve it?</h2>
            <p className="mt-3 text-sm text-slate-700">
              Lenders commonly want housing costs within 28% of gross income and all debt
              payments within 36%. On {usd(b.income.grossAnnual)} of gross pay and{' '}
              {usd(budget.expenses.debt)} a month of other debt, the most housing cost that
              allows is:
            </p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {usd(b.purchase.lender.maxHousing)}
              <span className="ml-2 text-sm font-normal text-slate-500">per month</span>
            </p>
            <p
              role="status"
              className={[
                'mt-3 rounded-md px-3 py-2 text-sm font-medium',
                b.purchase.lender.passesFront && b.purchase.lender.passesBack
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'bg-amber-50 text-amber-800',
              ].join(' ')}
            >
              Your {usd(b.housing.monthly)} housing cost is{' '}
              {pct(b.purchase.lender.frontRatio, 0)} of gross income,{' '}
              {pct(b.purchase.lender.backRatio, 0)} with other debt:{' '}
              {b.purchase.lender.passesFront && b.purchase.lender.passesBack
                ? 'inside both limits.'
                : `over the ${b.purchase.lender.passesFront ? '36%' : '28%'} limit.`}
            </p>
            <p className="mt-3 text-xs text-slate-500">
              The conventional 28/36 guideline, not a guarantee. Other debt is the “Debt
              payments” line below.
            </p>
          </section>
        )}
      </div>

      {/* Buying a home */}
      {buying && b.purchase && (
        <section aria-label="Buying a home" className={card}>
          <h2 className={eyebrow}>Buying a home</h2>
          <p className="mt-1 text-xs text-slate-500">
            Enter the loan terms to see what your housing budget buys, then a price to see what
            that home costs each month.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MoneyField
              id="mortgage-homePrice"
              label="Home price"
              value={m.homePrice}
              onChange={(n) => setMortgage({ homePrice: n })}
            />
            <DecimalField
              id="mortgage-down"
              label="Down payment"
              suffix="%"
              value={m.downPaymentPct * 100}
              onCommit={(n) => setMortgage({ downPaymentPct: Math.min(100, n) / 100 })}
            />
            <DecimalField
              id="mortgage-rate"
              label="Interest rate"
              suffix="%"
              value={m.ratePct}
              onCommit={(n) => setMortgage({ ratePct: n })}
            />
            <div>
              <label
                htmlFor="mortgage-term"
                className="block text-sm font-medium text-slate-700"
              >
                Loan term
              </label>
              <select
                id="mortgage-term"
                value={m.termYears}
                onChange={(e) => setMortgage({ termYears: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 bg-surface px-3 py-2 text-slate-900 shadow-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
              >
                {TERMS.map((years) => (
                  <option key={years} value={years}>
                    {years} years
                  </option>
                ))}
              </select>
            </div>
            <DecimalField
              id="mortgage-tax"
              label="Property tax rate"
              suffix="%"
              hint="Yearly tax as a share of the price"
              value={m.propertyTaxRatePct}
              onCommit={(n) => setMortgage({ propertyTaxRatePct: n })}
            />
            <MoneyField
              id="mortgage-insurance"
              label="Home insurance per year"
              value={m.insuranceAnnual}
              onChange={(n) => setMortgage({ insuranceAnnual: n })}
            />
            <MoneyField
              id="mortgage-hoa"
              label="HOA or maintenance per month"
              value={m.hoaMonthly}
              onChange={(n) => setMortgage({ hoaMonthly: n })}
            />
            <DecimalField
              id="mortgage-pmi"
              label="Mortgage insurance rate"
              suffix="%"
              hint="Charged while the down payment is under 20%"
              value={m.pmiRatePct}
              onCommit={(n) => setMortgage({ pmiRatePct: n })}
            />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div aria-label="What your budget buys" role="group">
              <h3 className="text-sm font-semibold text-slate-800">What your budget buys</h3>
              {m.ratePct > 0 ? (
                <>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
                    {usd(b.purchase.affordablePrice)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    The price at which the monthly cost equals your{' '}
                    {usd(b.housing.targetMonthly)} target ({pct(budget.housingPct, 0)} of
                    take-home), with {usd(b.purchase.affordablePrice * m.downPaymentPct)} down.
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-slate-600">
                  Enter an interest rate to see the price your budget supports.
                </p>
              )}
            </div>

            <div aria-label="This home each month" role="group">
              <h3 className="text-sm font-semibold text-slate-800">This home each month</h3>
              {b.purchase.payment ? (
                <>
                  <dl className="mt-2 space-y-1 text-sm">
                    {(
                      [
                        [
                          'Loan payment (principal + interest)',
                          b.purchase.payment.principalAndInterest,
                        ],
                        ['Property tax', b.purchase.payment.propertyTax],
                        ['Home insurance', b.purchase.payment.insurance],
                        ['HOA or maintenance', b.purchase.payment.hoa],
                        ['Mortgage insurance', b.purchase.payment.pmi],
                      ] as const
                    ).map(([label, value]) => (
                      <div key={label} className="flex items-baseline justify-between gap-4">
                        <dt className="text-slate-600">{label}</dt>
                        <dd className="font-mono tabular-nums text-slate-900">{usd(value)}</dd>
                      </div>
                    ))}
                    <div className="flex items-baseline justify-between gap-4 border-t border-slate-200 pt-1">
                      <dt className="font-semibold text-slate-900">Total monthly cost</dt>
                      <dd className="font-mono font-semibold tabular-nums text-slate-900">
                        {usd(b.purchase.payment.total)}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-4">
                      <dt className="text-slate-600">Down payment (cash up front)</dt>
                      <dd className="font-mono tabular-nums text-slate-900">
                        {usd(b.purchase.payment.downPayment)}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-2 text-xs text-slate-500">
                    {b.purchase.payment.total > b.housing.targetMonthly
                      ? `${usd(b.purchase.payment.total - b.housing.targetMonthly)} a month over your ${usd(b.housing.targetMonthly)} target.`
                      : `${usd(b.housing.targetMonthly - b.purchase.payment.total)} a month under your ${usd(b.housing.targetMonthly)} target.`}{' '}
                    The budget below uses this home’s cost.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onApplyItemized(
                        Math.round(b.purchase!.payment!.firstYearInterest),
                        Math.round(b.purchase!.payment!.propertyTaxAnnual),
                      )
                    }
                    className="mt-3 rounded-md border border-sky-600 px-3 py-1.5 text-sm font-medium text-sky-700 dark:text-sky-400 hover:bg-sky-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                  >
                    Use this home in itemized deductions
                  </button>
                  <p className="mt-1 text-xs text-slate-500">
                    Turns itemizing on in the calculator with{' '}
                    {usd(b.purchase.payment.firstYearInterest)} of first-year mortgage interest
                    and {usd(b.purchase.payment.propertyTaxAnnual)} of property tax, which
                    changes your take-home.
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-slate-600">
                  Enter a home price to see what it costs each month.
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Budget table */}
      <section aria-label="Budget by period" className={`${card} overflow-x-auto p-0`}>
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">
            Budget for {b.label}: monthly, first six months, and full year.
          </caption>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              <th
                scope="col"
                className="px-2 py-3 text-left font-semibold text-slate-600 sm:px-4"
              >
                Budget · {b.label}
              </th>
              {periods.map((x) => (
                <th
                  key={x.title}
                  scope="col"
                  className="px-2 py-3 text-right font-semibold text-slate-900 sm:px-4"
                >
                  {x.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-b border-slate-100 last:border-0">
                <th
                  scope="row"
                  className={[
                    'px-2 py-2 text-left font-normal text-slate-700 sm:px-4',
                    row.emphasis ? 'font-semibold text-slate-900' : 'pl-4 sm:pl-8',
                  ].join(' ')}
                >
                  {row.label}
                </th>
                {periods.map((x) => {
                  const value = row.get(x.p)
                  return (
                    <td
                      key={x.title}
                      className={[
                        'px-2 py-2 text-right font-mono tabular-nums sm:px-4',
                        row.emphasis ? 'font-semibold text-slate-900' : 'text-slate-700',
                        row.signed && value < -0.5 ? 'text-red-700' : '',
                      ].join(' ')}
                    >
                      {row.signed ? signed(value) : usd(value)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Where a month goes */}
      <section aria-label="Where a month goes" className={card}>
        <h2 className={eyebrow}>Where a month goes</h2>
        <div
          role="img"
          aria-label={`A month of take-home: ${split.parts
            .map((part) => `${part.label} ${pct(part.share, 0)}`)
            .join(', ')}`}
          className="mt-4 flex h-6 w-full overflow-hidden rounded-md bg-slate-100"
        >
          {split.parts.map((part) => (
            <div
              key={part.key}
              className={SPLIT_COLORS[part.key]}
              style={{ width: `${part.share * 100}%` }}
            />
          ))}
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm lg:grid-cols-4">
          {split.parts.map((part) => (
            <div key={part.key}>
              <dt className="flex items-center gap-2 text-slate-600">
                <span
                  className={`h-2.5 w-2.5 flex-none rounded-sm ${SPLIT_COLORS[part.key]}`}
                  aria-hidden
                />
                {part.label}
              </dt>
              <dd className="mt-0.5 font-mono tabular-nums text-slate-900">
                <span className="font-semibold">{usd(part.amount)}</span>
                <span className="ml-2 text-xs text-slate-500">{pct(part.share, 0)}</span>
              </dd>
            </div>
          ))}
        </dl>
        {split.overBy > 0 && (
          <p
            role="alert"
            className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm font-medium text-red-800"
          >
            This plan spends {usd(split.overBy)} a month more than comes in.
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        {/* Monthly spending */}
        <section aria-label="Monthly spending" className={card}>
          <h2 className={eyebrow}>Other monthly spending</h2>
          <p className="mt-1 text-xs text-slate-500">
            Optional. Fill in what you expect to spend each month besides housing.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {EXPENSE_FIELDS.map((f) => (
              <MoneyField
                key={f.key}
                id={`expense-${f.key}`}
                label={f.label}
                hint={f.hint}
                value={budget.expenses[f.key]}
                onChange={(n) => set('expenses', { ...budget.expenses, [f.key]: n })}
              />
            ))}
          </div>
        </section>

        <div className="space-y-6">
          {/* Move-in costs */}
          <section aria-label="Move-in costs" className={card}>
            <h2 className={eyebrow}>One-time move-in costs</h2>
            <p className="mt-1 text-xs text-slate-500">
              Counted once, in the six-month and full-year columns.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {MOVE_IN_FIELDS.map((f) => (
                <MoneyField
                  key={f.key}
                  id={`movein-${f.key}`}
                  label={f.label}
                  value={budget.moveIn[f.key]}
                  onChange={(n) => set('moveIn', { ...budget.moveIn, [f.key]: n })}
                />
              ))}
            </div>
          </section>

          {/* Cushion */}
          <section aria-label="Savings and emergency fund" className={card}>
            <h2 className={eyebrow}>Savings &amp; safety net</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-slate-600">Savings rate (of take-home)</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-900">
                  {pct(b.savingsRate)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-slate-600">A month of essentials (housing + spending)</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-900">
                  {usd(b.emergencyFund.monthlyEssentials)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-slate-600">Emergency fund, 3 months</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-900">
                  {usd(b.emergencyFund.threeMonths)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-slate-600">Emergency fund, 6 months</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-900">
                  {usd(b.emergencyFund.sixMonths)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-slate-600">Months to build the 3-month fund</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-900">
                  {b.emergencyFund.monthsToThree === null
                    ? '—'
                    : b.emergencyFund.monthsToThree.toFixed(1)}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-slate-500">
              Uses your savings line plus whatever is left over each month.
            </p>
          </section>
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Rules of thumb for planning, not financial advice. Rent or a mortgage payment plus
        property tax, insurance and HOA dues all belong in the housing figure.
      </p>
    </div>
  )
}
