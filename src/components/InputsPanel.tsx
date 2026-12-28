import { Fragment } from 'react'
import type { Inputs, FilingStatus } from '../engine/types'
import { TAX_YEAR_INFO, type TaxYear } from '../engine/taxYears'
import { sanitizeAmount, usd } from '../lib/format'
import { Match401kBlock } from './Match401kBlock'
import { PremiumsBlock } from './PremiumsBlock'
import { RsuScheduleBlock } from './RsuScheduleBlock'

interface Props {
  inputs: Inputs
  onChange: (next: Inputs) => void
  taxYear: TaxYear
}

interface ContribField {
  key: keyof Inputs
  label: string
  hint: string
}

/** The contribution fields, with hints quoting the selected year's limits. */
function contribFields(taxYear: TaxYear): ContribField[] {
  const l = TAX_YEAR_INFO[taxYear].limits
  return [
    {
      key: 'contrib401k',
      label: '401(k) / 403(b)',
      hint: `${taxYear} max ${usd(l.contrib401k)} (+${usd(l.catchUp401k)} if 50+)`,
    },
    {
      key: 'hsa',
      label: 'HSA contribution',
      hint: `${taxYear} max ${usd(l.hsaSelf)} self / ${usd(l.hsaFamily)} family`,
    },
    { key: 'healthFsa', label: 'Health FSA', hint: `${taxYear} max ${usd(l.healthFsa)}` },
    {
      key: 'dependentCareFsa',
      label: 'Dependent Care FSA',
      hint: `${taxYear} max ${usd(l.dependentCareFsa)} (${usd(l.dependentCareFsaMfs)} if MFS)`,
    },
    {
      key: 'traditionalIra',
      label: 'Traditional IRA (deductible)',
      hint: `Max ${usd(l.ira)} — only if eligible*`,
    },
    {
      key: 'otherPreTax',
      label: 'Other pre-tax (commuter, other)',
      hint: `e.g. transit up to ${usd(l.transitMonthly)}/mo`,
    },
  ]
}

/** A labeled currency input with a $ adornment and helper hint. */
function CurrencyField({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string
  label: string
  hint: string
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
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </div>
  )
}

export function InputsPanel({ inputs, onChange, taxYear }: Props) {
  const set = <K extends keyof Inputs>(key: K, value: Inputs[K]) =>
    onChange({ ...inputs, [key]: value })
  const saltCap = TAX_YEAR_INFO[taxYear].rates.params.saltCap

  return (
    <section
      aria-label="Inputs"
      className="rounded-xl border border-slate-200 bg-surface p-5 shadow-sm"
    >
      <h2 className="text-xs font-semibold uppercase tracking-widest text-sky-600 dark:text-sky-400">
        Inputs
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        Edit any field — every number recalculates instantly.
      </p>

      <div className="mt-5 space-y-5">
        <CurrencyField
          id="grossSalary"
          label="Annual gross salary"
          hint="Base pay, before any bonus or stock"
          value={inputs.grossSalary}
          onChange={(n) => set('grossSalary', n)}
        />

        <div>
          <label htmlFor="filingStatus" className="block text-sm font-medium text-slate-700">
            Filing status
          </label>
          <select
            id="filingStatus"
            value={inputs.filingStatus}
            onChange={(e) => set('filingStatus', e.target.value as FilingStatus)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-surface py-2 px-3 text-slate-900 shadow-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
          >
            <option value="Single">Single</option>
            <option value="Married Filing Jointly">Married Filing Jointly</option>
          </select>
          <p className="mt-1 text-xs text-slate-500">Single or Married Filing Jointly</p>
        </div>

        <div className="border-t border-slate-100 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Bonus &amp; stock
          </h3>
          <div className="mt-4 space-y-5">
            <CurrencyField
              id="bonus"
              label="Annual cash bonus"
              hint="Paid on top of salary; taxed as ordinary wages"
              value={inputs.bonus}
              onChange={(n) => set('bonus', n)}
            />
            {!inputs.rsuUseSchedule && (
              <CurrencyField
                id="rsuVest"
                label="RSUs vesting this year"
                hint="Value of the shares on the day they vest"
                value={inputs.rsuVest}
                onChange={(n) => set('rsuVest', n)}
              />
            )}
            <RsuScheduleBlock inputs={inputs} onChange={onChange} />
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Pre-tax contributions
          </h3>
          <div className="mt-4 space-y-5">
            {contribFields(taxYear).map((f) => (
              <Fragment key={f.key}>
                <CurrencyField
                  id={f.key}
                  label={f.label}
                  hint={f.hint}
                  value={inputs[f.key] as number}
                  onChange={(n) => set(f.key, n as Inputs[typeof f.key])}
                />
                {f.key === 'contrib401k' && (
                  <Match401kBlock inputs={inputs} onChange={onChange} taxYear={taxYear} />
                )}
              </Fragment>
            ))}
          </div>
        </div>

        <PremiumsBlock inputs={inputs} onChange={onChange} />

        <div className="border-t border-slate-100 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Deductions
          </h3>
          <div className="mt-3 flex items-start gap-2">
            <input
              id="itemize"
              type="checkbox"
              checked={inputs.itemize}
              aria-describedby="itemize-hint"
              onChange={(e) => set('itemize', e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-sky-600 outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
            />
            <div>
              <label htmlFor="itemize" className="text-sm font-medium text-slate-700">
                Itemize deductions
              </label>
              <p id="itemize-hint" className="mt-0.5 text-xs text-slate-500">
                Off: the standard deduction on every return. On: each return takes the larger
                of standard or itemized.
              </p>
            </div>
          </div>

          {inputs.itemize && (
            <div className="mt-4 space-y-5">
              <CurrencyField
                id="mortgageInterest"
                label="Mortgage interest"
                hint="Deductible home-loan interest paid in the year"
                value={inputs.mortgageInterest}
                onChange={(n) => set('mortgageInterest', n)}
              />
              <CurrencyField
                id="propertyTax"
                label="Property tax"
                hint={`Federal: shares the ${usd(saltCap)} state-and-local cap`}
                value={inputs.propertyTax}
                onChange={(n) => set('propertyTax', n)}
              />
              <CurrencyField
                id="charitable"
                label="Charitable gifts"
                hint="Federal: only the part above 0.5% of income counts"
                value={inputs.charitable}
                onChange={(n) => set('charitable', n)}
              />
              <CurrencyField
                id="otherItemized"
                label="Other itemized deductions"
                hint="e.g. medical costs above 7.5% of income"
                value={inputs.otherItemized}
                onChange={(n) => set('otherItemized', n)}
              />
              <p className="text-xs text-slate-500">
                State and local income taxes are added for you, for each location.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
