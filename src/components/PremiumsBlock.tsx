import type { Inputs } from '../engine/types'
import { annualPremiums } from '../engine/calc'
import { PAY_FREQUENCIES, isPayPeriods } from '../engine/payPeriods'
import { usd } from '../lib/format'
import { DecimalInput } from './DecimalInput'

// Pay schedule and the three insurance premiums. Premiums are typed the way a
// benefits sheet states them — per paycheck — so the pay schedule sits with
// them: it is what turns them into a yearly cost.

interface Props {
  inputs: Inputs
  onChange: (next: Inputs) => void
}

type PremiumKey = 'medicalPremium' | 'dentalPremium' | 'visionPremium'

const FIELDS: { key: PremiumKey; label: string; annual: 'medical' | 'dental' | 'vision' }[] = [
  { key: 'medicalPremium', label: 'Medical premium', annual: 'medical' },
  { key: 'dentalPremium', label: 'Dental premium', annual: 'dental' },
  { key: 'visionPremium', label: 'Vision premium', annual: 'vision' },
]

const control =
  'w-full rounded-md border border-slate-300 bg-surface py-2 text-slate-900 shadow-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200'

export function PremiumsBlock({ inputs, onChange }: Props) {
  const p = annualPremiums(inputs)

  return (
    <div className="border-t border-slate-100 pt-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Insurance premiums
      </h3>
      <p className="mt-1 text-xs text-slate-500">
        Your share of each plan, per paycheck. Taken out before tax.
      </p>

      <div className="mt-4 space-y-5">
        <div>
          <label htmlFor="payPeriods" className="block text-sm font-medium text-slate-700">
            How often you are paid
          </label>
          <select
            id="payPeriods"
            value={inputs.payPeriods}
            onChange={(e) => {
              const n = Number(e.target.value)
              if (isPayPeriods(n)) onChange({ ...inputs, payPeriods: n })
            }}
            className={`mt-1 px-3 ${control}`}
          >
            {PAY_FREQUENCIES.map((f) => (
              <option key={f.periods} value={f.periods}>
                {f.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-slate-500">
            Also sets the &ldquo;cash per paycheck&rdquo; figures below.
          </p>
        </div>

        {FIELDS.map((f) => (
          <div key={f.key}>
            <label htmlFor={f.key} className="block text-sm font-medium text-slate-700">
              {f.label}
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                $
              </span>
              <DecimalInput
                id={f.key}
                value={inputs[f.key]}
                onChange={(n) => onChange({ ...inputs, [f.key]: n })}
                ariaDescribedBy={`${f.key}-hint`}
                className={`pl-7 pr-3 text-right font-mono ${control}`}
              />
            </div>
            <p id={`${f.key}-hint`} className="mt-1 text-xs text-slate-500">
              {p[f.annual] > 0
                ? `Per paycheck · ${usd(p[f.annual], 2)} a year`
                : 'Per paycheck'}
            </p>
          </div>
        ))}

        {p.subtotal > 0 && (
          <dl
            aria-label="Premium totals"
            className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
          >
            {(
              [
                ['Per paycheck', p.perPaycheck],
                ['Per month', p.subtotal / 12],
                ['Per year', p.subtotal],
              ] as const
            ).map(([label, amount]) => (
              <div key={label} className="flex items-baseline justify-between gap-3">
                <dt
                  className={
                    label === 'Per year' ? 'font-semibold text-slate-900' : 'text-slate-600'
                  }
                >
                  {label}
                </dt>
                <dd
                  className={`font-mono tabular-nums text-slate-900 ${label === 'Per year' ? 'font-semibold' : ''}`}
                >
                  {usd(amount, 2)}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  )
}
