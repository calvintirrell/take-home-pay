import {
  buildBudget,
  HOUSING_TIERS,
  type BudgetInputs,
  type BudgetPeriod,
  type MonthlyExpenses,
  type MoveInCosts,
} from '../engine/budget'
import type { CalcResults, Inputs } from '../engine/types'
import type { TaxYear } from '../engine/taxYears'
import { pct, sanitizeAmount, usd } from '../lib/format'

interface Props {
  results: CalcResults
  inputs: Inputs
  taxYear: TaxYear
  budget: BudgetInputs
  onChange: (next: BudgetInputs) => void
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

const card = 'rounded-xl border border-slate-200 bg-white p-5 shadow-sm'
const eyebrow = 'text-xs font-semibold uppercase tracking-widest text-sky-600'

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
          className="w-full rounded-md border border-slate-300 bg-white py-2 pl-7 pr-3 text-right font-mono text-slate-900 shadow-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
        />
      </div>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

/** Negative amounts read as "−$1,234", and tiny ones never as "-$0". */
function signed(value: number): string {
  if (Math.abs(value) < 0.5) return usd(0)
  return value < 0 ? `−${usd(-value)}` : usd(value)
}

export function BudgetView({ results, inputs, taxYear, budget, onChange }: Props) {
  const b = buildBudget(results, budget)
  const hasSupplemental = results.nyc.income.supplemental > 0
  const set = <K extends keyof BudgetInputs>(key: K, value: BudgetInputs[K]) =>
    onChange({ ...budget, [key]: value })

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
                <span className="mt-1 block font-mono text-lg font-semibold tabular-nums text-slate-900">
                  {usd(c.monthlyIncome)}
                  <span className="ml-1 text-xs font-normal text-slate-500">
                    / month take-home
                  </span>
                </span>
                <span className="mt-1 block text-xs text-slate-600">
                  Housing at {pct(b.housing.pct, 0)}:{' '}
                  <span className="font-mono tabular-nums">{usd(c.housing)}</span>
                </span>
              </button>
            )
          })}
        </div>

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

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        {/* Housing target */}
        <section aria-label="Housing budget" className={card}>
          <h2 className={eyebrow}>Housing budget · {b.label}</h2>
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
              value={Math.round(b.housing.pct * 100)}
              onChange={(e) => set('housingPct', Number(e.target.value) / 100)}
              className="w-full accent-sky-600"
            />
            <span className="w-12 text-right font-mono text-sm tabular-nums text-slate-900">
              {pct(b.housing.pct, 0)}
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
      </div>

      {/* Budget table */}
      <section aria-label="Budget by period" className={`${card} overflow-x-auto p-0`}>
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">
            Budget for {b.label}: monthly, first six months, and full year.
          </caption>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              <th scope="col" className="px-4 py-3 text-left font-semibold text-slate-600">
                Budget · {b.label}
              </th>
              {periods.map((x) => (
                <th
                  key={x.title}
                  scope="col"
                  className="px-4 py-3 text-right font-semibold text-slate-900"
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
                    'px-4 py-2 text-left font-normal text-slate-700',
                    row.emphasis ? 'font-semibold text-slate-900' : 'pl-8',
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
                        'px-4 py-2 text-right font-mono tabular-nums',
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
