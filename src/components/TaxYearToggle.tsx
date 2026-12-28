import { TAX_YEARS, type TaxYear } from '../engine/taxYears'

interface Props {
  value: TaxYear
  onChange: (year: TaxYear) => void
}

/** Segmented control for picking the tax year the whole page is calculated for. */
export function TaxYearToggle({ value, onChange }: Props) {
  return (
    <div
      role="radiogroup"
      aria-label="Tax year"
      className="flex w-full rounded-lg border border-slate-300 bg-surface p-0.5 shadow-sm"
    >
      {TAX_YEARS.map((year) => {
        const selected = year === value
        return (
          <button
            key={year}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(year)}
            className={[
              'flex-1 rounded-md px-3 py-1 font-mono text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-sky-300',
              selected
                ? 'bg-sky-600 font-semibold text-white'
                : 'text-slate-600 hover:bg-slate-100',
            ].join(' ')}
          >
            {year}
          </button>
        )
      })}
    </div>
  )
}
