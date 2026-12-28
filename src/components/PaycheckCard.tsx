import type { CalcResults, LocationResult } from '../engine/types'
import {
  PAY_FREQUENCIES,
  cashPerPaycheck,
  isPayPeriods,
  type PayPeriods,
} from '../engine/payPeriods'
import { usd } from '../lib/format'

interface Props {
  results: CalcResults
  /** Paychecks in a year — the same setting the insurance premiums use. */
  payPeriods: PayPeriods
  onPayPeriodsChange: (next: PayPeriods) => void
}

export function PaycheckCard({ results, payPeriods: periods, onPayPeriodsChange }: Props) {
  const cols: LocationResult[] = [results.nyc, results.seattle, results.sfBay]

  // A bar across the top of the Calculator tab: the title and the pay schedule
  // on the left, the three cities side by side, the small print on one line
  // under them. On a phone it stacks into the card it used to be.
  return (
    <section
      aria-label="Take-home per paycheck"
      className="rounded-xl border border-slate-200 bg-surface p-5 shadow-sm"
    >
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:gap-8">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 md:flex-col md:items-start md:justify-start">
          <h2 className="whitespace-nowrap text-xs font-semibold uppercase tracking-widest text-sky-600 dark:text-sky-400">
            Cash per paycheck
          </h2>
          <select
            aria-label="Pay frequency"
            value={periods}
            onChange={(e) => {
              const n = Number(e.target.value)
              if (isPayPeriods(n)) onPayPeriodsChange(n)
            }}
            className="rounded-md border border-slate-300 bg-surface py-1 px-2 text-xs text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
          >
            {PAY_FREQUENCIES.map((f) => (
              <option key={f.periods} value={f.periods}>
                {f.label}
              </option>
            ))}
          </select>
        </div>

        <dl className="grid flex-1 grid-cols-1 gap-y-2 sm:grid-cols-3 sm:gap-x-4">
          {cols.map((c) => (
            <div
              key={c.key}
              className="flex items-baseline justify-between sm:block sm:border-l sm:border-slate-200 sm:pl-4 sm:first:border-l-0 sm:first:pl-0 md:first:border-l md:first:pl-4"
            >
              <dt className="text-sm text-slate-600">{c.label}</dt>
              <dd className="font-mono text-sm font-semibold tabular-nums text-slate-900 sm:mt-1 sm:text-xl">
                {usd(cashPerPaycheck(c, periods))}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <p>
          Cash take-home ÷ pay periods. A rough per-check estimate — real checks vary with
          withholding elections.
        </p>
        {results.nyc.premiums.perPaycheck > 0 && (
          <p>
            After {usd(results.nyc.premiums.perPaycheck, 2)} of insurance premiums from each
            check.
          </p>
        )}
        {results.nyc.income.supplemental > 0 && (
          <p>
            Salary only — your bonus and RSUs arrive separately and are left out of these
            checks.
          </p>
        )}
      </div>
    </section>
  )
}
