import type { Inputs } from '../engine/types'
import {
  MAX_RSU_YEARS,
  RSU_PATTERNS,
  RSU_PATTERN_LABELS,
  isRsuPattern,
  normalizeRsuPercents,
  rsuSchedule,
  type RsuPattern,
} from '../engine/rsuSchedule'
import { pct, usd } from '../lib/format'
import { DecimalInput } from './DecimalInput'

// The switch between typing this year's RSU value and working it out from a
// grant, plus the grant's vesting schedule: how many years, how the grant is
// split across them, and which of those years the results show.

interface Props {
  inputs: Inputs
  onChange: (next: Inputs) => void
}

const control =
  'w-full rounded-md border border-slate-300 bg-surface py-2 text-slate-900 shadow-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200'

/** A percentage for display: whole numbers stay whole, thirds show two places. */
const pctText = (percent: number) => `${Number(percent.toFixed(2))}%`

export function RsuScheduleBlock({ inputs, onChange }: Props) {
  const set = (patch: Partial<Inputs>) => onChange({ ...inputs, ...patch })

  const toggle = (
    <div className="flex items-start gap-2">
      <input
        id="rsuUseSchedule"
        type="checkbox"
        checked={inputs.rsuUseSchedule}
        aria-describedby="rsuUseSchedule-hint"
        onChange={(e) => set({ rsuUseSchedule: e.target.checked })}
        className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-sky-600 outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
      />
      <div>
        <label htmlFor="rsuUseSchedule" className="text-sm font-medium text-slate-700">
          Work RSUs out from a grant
        </label>
        <p id="rsuUseSchedule-hint" className="mt-0.5 text-xs text-slate-500">
          Off: type the value vesting this year. On: enter the grant and how it vests.
        </p>
      </div>
    </div>
  )

  if (!inputs.rsuUseSchedule) return toggle

  const s = rsuSchedule(inputs)

  /** The split now on screen, as editable figures (four places keeps thirds honest). */
  const currentAsCustom = () =>
    normalizeRsuPercents(s.percents.map((p) => Math.round(p * 10000) / 10000))

  const setPattern = (pattern: RsuPattern) =>
    pattern === 'custom'
      ? set({ rsuPattern: 'custom', rsuCustomPcts: currentAsCustom() })
      : set({ rsuPattern: pattern })

  // Typing a percentage always means "my own split", starting from what is shown.
  const setPercent = (index: number, value: number) => {
    const next =
      inputs.rsuPattern === 'custom'
        ? normalizeRsuPercents(inputs.rsuCustomPcts)
        : currentAsCustom()
    next[index] = value
    set({ rsuPattern: 'custom', rsuCustomPcts: next })
  }

  return (
    <div className="space-y-5">
      {toggle}

      <div>
        <label htmlFor="rsuGrant" className="block text-sm font-medium text-slate-700">
          RSU grant value
        </label>
        <div className="relative mt-1">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
            $
          </span>
          <DecimalInput
            id="rsuGrant"
            value={inputs.rsuGrant}
            fractionDigits={0}
            onChange={(n) => set({ rsuGrant: n })}
            ariaDescribedBy="rsuGrant-hint"
            className={`pl-7 pr-3 text-right font-mono ${control}`}
          />
        </div>
        <p id="rsuGrant-hint" className="mt-1 text-xs text-slate-500">
          The whole award, at today&rsquo;s share price
        </p>
      </div>

      <div>
        <label htmlFor="rsuVestYears" className="block text-sm font-medium text-slate-700">
          Vests over
        </label>
        <select
          id="rsuVestYears"
          value={s.years}
          onChange={(e) => {
            const years = Number(e.target.value)
            set({ rsuVestYears: years, rsuYear: Math.min(s.year, years) })
          }}
          className={`mt-1 px-3 ${control}`}
        >
          {Array.from({ length: MAX_RSU_YEARS }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n === 1 ? '1 year' : `${n} years`}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="rsuPattern" className="block text-sm font-medium text-slate-700">
          Vesting pattern
        </label>
        <select
          id="rsuPattern"
          value={inputs.rsuPattern}
          onChange={(e) => {
            if (isRsuPattern(e.target.value)) setPattern(e.target.value)
          }}
          className={`mt-1 px-3 ${control}`}
        >
          {RSU_PATTERNS.map((pattern) => (
            <option key={pattern} value={pattern}>
              {RSU_PATTERN_LABELS[pattern]}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-slate-500">
          Or edit a percentage below to set your own split.
        </p>
      </div>

      <fieldset>
        <legend className="text-sm font-medium text-slate-700">Share vesting each year</legend>
        <p className="mt-0.5 text-xs text-slate-500">Pick the year the results should show.</p>
        <div className="mt-2 space-y-1">
          {s.percents.map((percent, i) => {
            const year = i + 1
            const selected = year === s.year
            return (
              <div
                key={year}
                className={`flex items-center gap-2 rounded-md px-2 py-1 ${selected ? 'bg-sky-50 ring-1 ring-sky-200' : ''}`}
              >
                <label className="flex w-[4.5rem] flex-none items-center gap-2 text-sm text-slate-700">
                  <input
                    type="radio"
                    name="rsuYear"
                    checked={selected}
                    onChange={() => set({ rsuYear: year })}
                    className="h-4 w-4 accent-sky-600 outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                  />
                  Year {year}
                </label>
                <div className="relative w-20 flex-none">
                  <DecimalInput
                    id={`rsuPct-${year}`}
                    ariaLabel={`Year ${year} percent`}
                    value={Math.round(percent * 100) / 100}
                    max={100}
                    onChange={(n) => setPercent(i, n)}
                    className="w-full rounded-md border border-slate-300 bg-surface py-1 pl-2 pr-6 text-right font-mono text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-sm text-slate-400">
                    %
                  </span>
                </div>
                <span
                  className={`flex-1 text-right font-mono text-sm tabular-nums ${selected ? 'font-semibold text-slate-900' : 'text-slate-600'}`}
                >
                  {usd(s.amounts[i])}
                </span>
              </div>
            )
          })}
          <div
            aria-label="Vesting total"
            className="flex items-baseline justify-between gap-2 border-t border-slate-200 px-2 pt-1.5 text-xs"
          >
            <span className="font-semibold text-slate-900">
              Total {pctText(s.addsUp ? 100 : s.totalPercent)}
            </span>
            <span className="font-mono font-semibold tabular-nums text-slate-900">
              {usd(s.totalAmount)}
            </span>
          </div>
        </div>
        {!s.addsUp && (
          <p role="alert" className="mt-2 text-xs font-medium text-amber-800">
            These add up to {pctText(s.totalPercent)}, not 100%. The results use them as
            entered.
          </p>
        )}
      </fieldset>

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
        <p className="text-slate-700" data-testid="rsu-vest-readout">
          RSUs vesting in year {s.year}:{' '}
          <span className="font-mono font-semibold tabular-nums text-slate-900">
            {usd(s.vestThisYear)}
          </span>{' '}
          ({pct(s.percentThisYear / 100, 1)} of the grant)
        </p>
        <p className="mt-1 text-slate-500">
          A vesting year runs from one grant anniversary to the next, not January to December,
          so a calendar year can hold parts of two. Shares that vest every month or quarter are
          added up into their year.
        </p>
      </div>
    </div>
  )
}
