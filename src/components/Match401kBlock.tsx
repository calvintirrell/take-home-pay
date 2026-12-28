import type { Inputs } from '../engine/types'
import { match401k } from '../engine/match'
import { TAX_YEAR_INFO, type TaxYear } from '../engine/taxYears'
import { pct, usd } from '../lib/format'
import { DecimalInput } from './DecimalInput'

// The employer-match inputs and the "who puts in what" summary that sits under
// the 401(k) field. The match never changes a tax or take-home figure; this
// block is where it is explained.

interface Props {
  inputs: Inputs
  onChange: (next: Inputs) => void
  taxYear: TaxYear
}

const percentInput =
  'w-full rounded-md border border-slate-300 bg-surface py-2 pl-3 pr-7 text-right font-mono text-slate-900 shadow-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200'

function PercentField({
  id,
  label,
  hint,
  value,
  max,
  onChange,
}: {
  id: string
  label: string
  hint: string
  value: number
  max: number
  onChange: (n: number) => void
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="relative mt-1">
        <DecimalInput
          id={id}
          value={value}
          max={max}
          onChange={onChange}
          ariaDescribedBy={`${id}-hint`}
          className={percentInput}
        />
        <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400">
          %
        </span>
      </div>
      <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">
        {hint}
      </p>
    </div>
  )
}

/** A share as a bar width, never wider than the track. */
const width = (share: number) => `${Math.min(1, Math.max(0, share)) * 100}%`

export function Match401kBlock({ inputs, onChange, taxYear }: Props) {
  const m = match401k(inputs, TAX_YEAR_INFO[taxYear].limits)
  const over = m.overLimit > 0
  const showSummary = m.employee > 0 || m.configured

  return (
    <div className="space-y-4">
      <div>
        <div className="grid grid-cols-2 gap-3">
          <PercentField
            id="matchRatePct"
            label="Employer match"
            hint="Added per dollar you put in"
            value={inputs.matchRatePct}
            max={1000}
            onChange={(n) => onChange({ ...inputs, matchRatePct: n })}
          />
          <PercentField
            id="matchUpToPct"
            label="Up to (of salary)"
            hint="Where the match stops"
            value={inputs.matchUpToPct}
            max={100}
            onChange={(n) => onChange({ ...inputs, matchUpToPct: n })}
          />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          A plan that matches &ldquo;50% of the first 6%&rdquo; is 50 and 6. Leave both blank
          if there is no match.
        </p>
      </div>

      {showSummary && (
        <div
          role="group"
          aria-label="401(k) summary"
          className="rounded-lg border border-slate-200 bg-slate-50 p-3"
        >
          {/* Your contribution against the year's employee limit */}
          <div className="flex items-baseline justify-between gap-3 text-xs">
            <span className="font-medium text-slate-700">
              Your share of the {taxYear} limit
            </span>
            <span className="font-mono font-semibold tabular-nums text-slate-900">
              {pct(m.shareOfLimit, 0)}
            </span>
          </div>
          <div
            role="img"
            aria-label={`You contribute ${usd(m.employee)} of the ${usd(m.employeeLimit)} limit, ${pct(m.shareOfLimit, 0)}`}
            className={`mt-1.5 h-2 w-full overflow-hidden rounded-full ${over ? 'bg-amber-100' : 'bg-sky-100'}`}
          >
            <div
              className={`h-full rounded-full ${over ? 'bg-amber-500' : 'bg-sky-600'}`}
              style={{ width: width(m.shareOfLimit) }}
            />
          </div>
          <p className="mt-1.5 text-xs text-slate-600">
            <span className="font-mono tabular-nums">{usd(m.employee)}</span> of{' '}
            <span className="font-mono tabular-nums">{usd(m.employeeLimit)}</span>
            {m.shareOfSalary > 0 && <> · {pct(m.shareOfSalary)} of salary</>}
          </p>
          {over ? (
            <p role="alert" className="mt-1 text-xs font-medium text-amber-800">
              Over the limit by {usd(m.overLimit)} (unless you are 50 or older).
            </p>
          ) : (
            <p className="mt-1 text-xs text-slate-500">
              {m.roomLeft > 0
                ? `Room for ${usd(m.roomLeft)} more this year.`
                : 'You are at the limit.'}
            </p>
          )}

          {/* Who puts the money in */}
          {m.configured && (
            <div className="mt-3 border-t border-slate-200 pt-3">
              <p className="text-xs font-medium text-slate-700">Who pays into your 401(k)</p>
              {m.total > 0 && (
                <div
                  role="img"
                  aria-label={`Of ${usd(m.total)} going in: you ${pct(m.employeeShare, 0)}, employer ${pct(m.employerShare, 0)}`}
                  className="mt-1.5 flex h-2 w-full gap-0.5 overflow-hidden rounded-full"
                >
                  {m.employee > 0 && (
                    <div className="bg-sky-600" style={{ width: width(m.employeeShare) }} />
                  )}
                  {m.employer > 0 && (
                    <div className="bg-green-700" style={{ width: width(m.employerShare) }} />
                  )}
                </div>
              )}
              <dl className="mt-2 space-y-1 text-xs">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="flex items-center gap-2 text-slate-600">
                    <span
                      className="h-2.5 w-2.5 flex-none rounded-sm bg-sky-600"
                      aria-hidden
                    />
                    You
                  </dt>
                  <dd className="font-mono tabular-nums text-slate-900">
                    {usd(m.employee)}
                    <span className="ml-2 text-slate-500">{pct(m.employeeShare, 0)}</span>
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="flex items-center gap-2 text-slate-600">
                    <span
                      className="h-2.5 w-2.5 flex-none rounded-sm bg-green-700"
                      aria-hidden
                    />
                    Employer match
                  </dt>
                  <dd className="font-mono tabular-nums text-slate-900">
                    {usd(m.employer)}
                    <span className="ml-2 text-slate-500">{pct(m.employerShare, 0)}</span>
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 border-t border-slate-200 pt-1">
                  <dt className="font-semibold text-slate-900">Total going in</dt>
                  <dd className="font-mono font-semibold tabular-nums text-slate-900">
                    {usd(m.total)}
                  </dd>
                </div>
              </dl>

              <p className="mt-2 text-xs text-slate-600" data-testid="match-status">
                {m.maxEmployer === 0
                  ? 'Enter a salary to see the match.'
                  : m.unclaimed > 0.005
                    ? `Put in ${usd(m.toFullMatch)} more a year to collect the full match: ${usd(m.unclaimed)} of employer money is going unclaimed.`
                    : `You collect the full ${usd(m.maxEmployer)} match. Contributions above ${usd(m.fullMatchContribution)} a year are not matched.`}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                The match is extra money: it is not in your paycheck and does not count toward
                your {usd(m.employeeLimit)} limit.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
