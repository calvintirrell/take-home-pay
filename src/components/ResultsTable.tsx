import type { CalcResults, LocationResult } from '../engine/types'
import { usd, usdOrDash, pct } from '../lib/format'

interface Props {
  results: CalcResults
  /** The employer's 401(k) match for the year (0 when none is entered). */
  employerMatch?: number
}

type Accessor = (r: LocationResult) => number
type Variant = 'money' | 'moneyDash' | 'moneySigned' | 'pct'

interface RowSpec {
  label: string
  get: Accessor
  variant?: Variant
  indent?: boolean
  emphasis?: boolean
  muted?: boolean
  /** For rows that show words rather than an amount; overrides `get`. */
  text?: (r: LocationResult) => string
  /** Shown only when this returns true (default: always shown). */
  visible?: (r: LocationResult) => boolean
}

interface SectionSpec {
  heading: string
  subhead?: string
  rows: RowSpec[]
  /** Shown only when this returns true (default: always shown). */
  visible?: (r: LocationResult) => boolean
}

/** Deduction rows only appear when itemizing is turned on. */
const isItemizing = (r: LocationResult) => r.deductions.itemizing

const methodName = (used: 'standard' | 'itemized') =>
  used === 'itemized' ? 'Itemized' : 'Standard'

/** Premium rows only appear once the user enters some. */
const hasPremiums = (r: LocationResult) => r.premiums.subtotal > 0

/** Bonus/RSU rows only appear once the user enters some. */
const hasSupplemental = (r: LocationResult) => r.income.supplemental > 0

/**
 * Every section of the table. The employer match is the same in every location
 * and is not part of the tax results, so it is passed in on its own.
 */
const buildSections = (employerMatch: number): SectionSpec[] => [
  {
    heading: 'Gross',
    rows: [
      { label: 'Gross salary (pre-tax)', get: (r) => r.income.salary, emphasis: true },
      {
        label: 'Cash bonus',
        get: (r) => r.income.bonus,
        variant: 'moneyDash',
        indent: true,
        visible: hasSupplemental,
      },
      {
        label: 'RSUs vesting (value at vest)',
        get: (r) => r.income.rsuVest,
        variant: 'moneyDash',
        indent: true,
        visible: hasSupplemental,
      },
      {
        label: 'Total gross pay (pre-tax)',
        get: (r) => r.gross,
        emphasis: true,
        visible: hasSupplemental,
      },
    ],
  },
  {
    heading: 'Pre-tax contributions',
    subhead: 'money you keep — moves into your own accounts',
    rows: [
      {
        label: '401(k) / 403(b)',
        get: (r) => r.contributions.contrib401k,
        variant: 'moneyDash',
        indent: true,
      },
      { label: 'HSA', get: (r) => r.contributions.hsa, variant: 'moneyDash', indent: true },
      {
        label: 'Health FSA',
        get: (r) => r.contributions.healthFsa,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'Dependent Care FSA',
        get: (r) => r.contributions.dependentCareFsa,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'Traditional IRA',
        get: (r) => r.contributions.traditionalIra,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'Other pre-tax',
        get: (r) => r.contributions.otherPreTax,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'Subtotal → into your accounts',
        get: (r) => r.contributions.subtotal,
        emphasis: true,
      },
    ],
  },
  {
    heading: 'Insurance premiums',
    subhead: 'your share for the year, taken out before tax',
    visible: hasPremiums,
    rows: [
      {
        label: 'Medical premiums',
        get: (r) => r.premiums.medical,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'Dental premiums',
        get: (r) => r.premiums.dental,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'Vision premiums',
        get: (r) => r.premiums.vision,
        variant: 'moneyDash',
        indent: true,
      },
      { label: 'Subtotal premiums', get: (r) => r.premiums.subtotal, emphasis: true },
    ],
  },
  {
    heading: 'Deductions',
    subhead: 'each return takes the larger of standard or itemized',
    visible: isItemizing,
    rows: [
      {
        label: 'State & local taxes paid (with property tax)',
        get: (r) => r.deductions.federal.saltPaid,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'Deductible after the federal cap',
        get: (r) => r.deductions.federal.saltAllowed,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'Federal itemized total',
        get: (r) => r.deductions.federal.itemized,
        indent: true,
      },
      {
        label: 'Federal standard deduction',
        get: (r) => r.deductions.federal.standard,
        indent: true,
      },
      {
        label: 'Federal deduction used',
        get: (r) => r.deductions.federal.amount,
        emphasis: true,
      },
      {
        label: 'Federal method',
        get: () => 0,
        text: (r) => methodName(r.deductions.federal.used),
        indent: true,
      },
      {
        label: 'State itemized total',
        get: (r) => r.deductions.state?.itemized ?? 0,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'State standard deduction',
        get: (r) => r.deductions.state?.standard ?? 0,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'State deduction used',
        get: (r) => r.deductions.state?.amount ?? 0,
        variant: 'moneyDash',
        emphasis: true,
      },
      {
        label: 'State method',
        get: () => 0,
        text: (r) => (r.deductions.state ? methodName(r.deductions.state.used) : '—'),
        indent: true,
      },
    ],
  },
  {
    heading: 'Taxes',
    subhead: 'money gone',
    rows: [
      {
        label: 'Federal income tax',
        get: (r) => r.taxes.federalIncome,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'FICA (Soc. Sec. + Medicare)',
        get: (r) => r.taxes.fica,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'State income tax',
        get: (r) => r.taxes.stateIncome,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'City / local income tax',
        get: (r) => r.taxes.cityLocal,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'State disability (CA SDI)',
        get: (r) => r.taxes.caSdi,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'WA Cares (long-term care)',
        get: (r) => r.taxes.waCares,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'WA Paid Family & Medical Leave',
        get: (r) => r.taxes.waPfml,
        variant: 'moneyDash',
        indent: true,
      },
      {
        label: 'NY Paid Family Leave',
        get: (r) => r.taxes.nyPfl,
        variant: 'moneyDash',
        indent: true,
      },
      { label: 'Subtotal taxes', get: (r) => r.taxes.subtotal, emphasis: true },
    ],
  },
  {
    heading: 'Bottom line',
    rows: [
      { label: 'Cash take-home (spendable now)', get: (r) => r.cashTakeHome, emphasis: true },
      {
        label: 'From regular paychecks',
        get: (r) => r.regularCashTakeHome,
        indent: true,
        visible: hasSupplemental,
      },
      {
        label: 'From bonus & RSUs (after tax)',
        get: (r) => r.supplemental.net,
        indent: true,
        visible: hasSupplemental,
      },
      { label: 'Total value retained (cash + accounts)', get: (r) => r.totalValueRetained },
      {
        label: 'Employer 401(k) match (on top of your pay)',
        get: () => employerMatch,
        indent: true,
        visible: () => employerMatch > 0,
      },
      {
        label: 'Total value with the employer match',
        get: (r) => r.totalValueRetained + employerMatch,
        visible: () => employerMatch > 0,
      },
      {
        label: 'Effective tax rate (taxes ÷ gross)',
        get: (r) => r.effectiveTaxRate,
        variant: 'pct',
      },
      { label: 'Take-home rate (cash ÷ gross)', get: (r) => r.takeHomeRate, variant: 'pct' },
    ],
  },
  {
    heading: 'Bonus & RSUs',
    subhead: 'taxed on top of your salary, at your highest rates',
    visible: hasSupplemental,
    rows: [
      { label: 'Bonus + RSUs before tax', get: (r) => r.supplemental.gross },
      { label: 'Tax they add', get: (r) => r.supplemental.tax, indent: true },
      { label: 'Kept after tax', get: (r) => r.supplemental.net, emphasis: true },
      {
        label: 'Tax rate on this pay',
        get: (r) => r.supplemental.effectiveRate,
        variant: 'pct',
      },
      {
        label: 'Typical withholding (flat rates)',
        get: (r) => r.supplemental.withheld,
        muted: true,
      },
      {
        label: 'Owed at filing (− means refund)',
        get: (r) => r.supplemental.withholdingGap,
        variant: 'moneySigned',
        muted: true,
      },
    ],
  },
  {
    heading: 'Memo',
    rows: [
      {
        label: 'Taxes if $0 contributions',
        get: (r) => r.taxesIfZeroContrib,
        variant: 'money',
        muted: true,
      },
      {
        label: 'Tax saved by your contributions',
        get: (r) => r.taxSavedByContrib,
        variant: 'money',
        muted: true,
      },
      {
        label: 'Tax saved by paying premiums before tax',
        get: (r) => r.taxSavedByPremiums,
        variant: 'money',
        muted: true,
        visible: hasPremiums,
      },
      {
        label: 'Tax saved by itemizing',
        get: (r) => r.taxSavedByItemizing,
        variant: 'money',
        muted: true,
        visible: isItemizing,
      },
    ],
  },
]

function fmt(value: number, variant: Variant | undefined): string {
  switch (variant) {
    case 'pct':
      return pct(value)
    case 'moneyDash':
      return usdOrDash(value)
    case 'moneySigned':
      // Amounts under 50¢ either way read as zero, never "-$0".
      if (Math.abs(value) < 0.5) return usd(0)
      return value < 0 ? `−${usd(-value)}` : usd(value)
    default:
      return usd(value)
  }
}

/** The sections and rows that apply to these results (inputs are shared by all locations). */
function visibleSections(r: LocationResult, employerMatch: number): SectionSpec[] {
  return buildSections(employerMatch)
    .filter((s) => !s.visible || s.visible(r))
    .map((s) => ({
      ...s,
      rows: s.rows.filter((row) => !row.visible || row.visible(r)),
    }))
}

export function ResultsTable({ results, employerMatch = 0 }: Props) {
  const cols: LocationResult[] = [results.nyc, results.seattle, results.sfBay]
  const sections = visibleSections(results.nyc, employerMatch)

  return (
    <section
      aria-label="Results by location"
      className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-sm"
    >
      {/* Desktop / tablet: comparison table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">
            Take-home pay and taxes by location: New York City, Seattle, and the SF Bay Area.
          </caption>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              <th scope="col" className="px-4 py-3 text-left font-semibold text-slate-600">
                Results by location
              </th>
              {cols.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  // City names stay on one line; when the table is tight it is
                  // the long row labels on the left that wrap, not the header.
                  className="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900"
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sections.map((section) => (
              <SectionRows key={section.heading} section={section} cols={cols} />
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile: one stacked card per location */}
      <div className="divide-y divide-slate-200 md:hidden">
        {cols.map((c) => (
          <LocationCard key={c.key} location={c} sections={sections} />
        ))}
      </div>
    </section>
  )
}

function SectionRows({ section, cols }: { section: SectionSpec; cols: LocationResult[] }) {
  return (
    <>
      <tr className="bg-slate-50/70">
        <td colSpan={1 + cols.length} className="px-4 pb-1 pt-4">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {section.heading}
          </span>
          {section.subhead && (
            <span className="ml-2 text-xs font-normal normal-case text-slate-500">
              {section.subhead}
            </span>
          )}
        </td>
      </tr>
      {section.rows.map((row) => (
        <tr key={row.label} className="border-b border-slate-100 last:border-0">
          <th
            scope="row"
            className={[
              'px-4 py-2 text-left font-normal text-slate-700',
              row.indent ? 'pl-8' : '',
              row.emphasis ? 'font-semibold text-slate-900' : '',
              row.muted ? 'italic text-slate-500' : '',
            ].join(' ')}
          >
            {row.label}
          </th>
          {cols.map((c) => (
            <td
              key={c.key}
              className={[
                'px-4 py-2 text-right font-mono tabular-nums',
                row.emphasis ? 'font-semibold text-slate-900' : 'text-slate-700',
                row.muted ? 'text-slate-500' : '',
              ].join(' ')}
            >
              {row.text ? row.text(c) : fmt(row.get(c), row.variant)}
            </td>
          ))}
        </tr>
      ))}
    </>
  )
}

function LocationCard({
  location,
  sections,
}: {
  location: LocationResult
  sections: SectionSpec[]
}) {
  return (
    <div className="p-4">
      <div className="flex items-baseline justify-between">
        <h3 className="text-base font-semibold text-slate-900">{location.label}</h3>
        <span className="font-mono text-sm font-semibold tabular-nums text-sky-700 dark:text-sky-400">
          {usd(location.cashTakeHome)}{' '}
          <span className="text-xs font-normal text-slate-500">take-home</span>
        </span>
      </div>
      <dl className="mt-3 space-y-3">
        {sections.map((section) => (
          <div key={section.heading}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {section.heading}
            </p>
            <div className="mt-1 divide-y divide-slate-50">
              {section.rows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-baseline justify-between gap-4 py-1"
                >
                  <dt
                    className={[
                      'text-sm text-slate-700',
                      row.emphasis ? 'font-semibold text-slate-900' : '',
                      row.muted ? 'italic text-slate-500' : '',
                    ].join(' ')}
                  >
                    {row.label}
                  </dt>
                  <dd
                    className={[
                      'shrink-0 font-mono text-sm tabular-nums',
                      row.emphasis ? 'font-semibold text-slate-900' : 'text-slate-700',
                      row.muted ? 'text-slate-500' : '',
                    ].join(' ')}
                  >
                    {row.text ? row.text(location) : fmt(row.get(location), row.variant)}
                  </dd>
                </div>
              ))}
            </div>
          </div>
        ))}
      </dl>
    </div>
  )
}
