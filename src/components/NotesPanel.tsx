import { TAX_YEAR_INFO, type TaxYear } from '../engine/taxYears'
import { usd } from '../lib/format'

// Assumptions, caveats, and sources — ported from the "Notes & assumptions"
// sheet of the source workbook. Figures that change by year (rates quoted in the
// text, the IRA phase-out, the source line) are read from the selected year.

interface NoteGroup {
  heading: string
  items: string[]
}

/** A stored fraction as a percentage without float noise: 0.00807 → "0.807%". */
function pctText(fraction: number): string {
  return `${Number((fraction * 100).toFixed(4))}%`
}

/** Dollars as a rounded "$81k". */
function kText(amount: number): string {
  return `$${Math.round(amount / 1000)}k`
}

function buildGroups(taxYear: TaxYear): NoteGroup[] {
  const info = TAX_YEAR_INFO[taxYear]
  const p = info.rates.params
  const [iraLow, iraHigh] = info.limits.iraPhaseOutSingle
  return [
    {
      heading: 'What this model does',
      items: [
        `Computes ${taxYear} federal, state, local, and payroll deductions for one wage-earner in three locations: New York City (NY state + NYC tax), Seattle (Washington — no income tax), and the SF Bay Area (California).`,
        'Change any input and every number updates.',
      ],
    },
    {
      heading: 'How to read it',
      items: [
        'Pre-tax contributions are NOT lost — they move into your own 401(k)/HSA/etc. and lower your taxable income.',
        '“Cash take-home” is what hits your bank now. “Total value retained” = cash + the money in your accounts.',
        'The gap between those two is exactly the tax your contributions saved (see the memo line).',
      ],
    },
    {
      heading: 'Key assumptions',
      items: [
        'Standard deduction (federal, NY, and CA) unless you turn on “Itemize deductions”. With it on, each return takes the larger of its standard deduction and its itemized total, so the federal, New York and California answers can differ.',
        `Federal itemizing: state and local taxes (the income tax the model computes for the location, plus CA SDI, NY Paid Family Leave or WA Paid Leave premiums, plus your property tax) are capped at ${usd(p.saltCap)}, shrinking above ${usd(p.saltPhaseOutThreshold)} of income to a $10,000 floor. Charitable gifts count only above 0.5% of income, and in the top bracket the total is trimmed by 2/37. If the standard deduction wins, up to ${usd(p.nonItemizerCharitableCap.single)} (${usd(p.nonItemizerCharitableCap.married)} joint) of charitable gifts is still deducted on top of it.`,
        `New York itemizing follows the older federal rules: property tax in full, nothing for state or city income tax, and the total is cut by 25% once income passes ${usd(p.nyItemizedAdjustmentStart.single)} (${usd(p.nyItemizedAdjustmentStart.married)} joint) and by 50% past $525,000; above $1M only half of charitable gifts remains. California allows property tax in full but no state income tax or SDI, and above ${usd(p.caItemizedLimitThreshold.single)} (${usd(p.caItemizedLimitThreshold.married)} joint) of income trims the total by the smaller of 6% of the excess or 80% of the deductions.`,
        'Not modeled when itemizing: the optional sales-tax deduction (relevant in Washington), the loan-size limit on mortgage interest, the percentage limits on charitable gifts, and the alternative minimum tax. Enter amounts that are already within those limits.',
        'Single-wage-earner household. For Married Filing Jointly the model switches to the joint brackets, standard deductions, and the $250k Additional-Medicare threshold, but still treats the salary as ONE earner’s wage for the Social Security cap. Two earners splitting the income would pay slightly less Social Security.',
        '401(k) and deductible IRA lower income tax but NOT FICA. HSA / FSA / Dependent-Care FSA / other pre-tax lower income tax AND FICA (assumed run through payroll).',
        'California does NOT allow the HSA deduction, so the CA column shields the HSA from federal tax and FICA only.',
        'Insurance premiums (medical, dental, vision) are entered as your share per paycheck and multiplied by the paychecks in a year for the pay schedule you pick in the “Cash per paycheck” bar at the top of the page. They are assumed to come out before tax under an employer plan, so they lower federal, New York and California income tax and FICA, and they come out of cash take-home in full. Premiums you pay after tax, for example on a plan you buy yourself, should be left out and counted as spending. The part of the premium your employer pays is not shown.',
        `An employer 401(k) match is the employer’s money: it is not in your paycheck, it is not taxed now, and it does not count toward your own ${usd(info.limits.contrib401k)} limit, so it changes no tax or take-home figure here. It is figured on base salary (not bonus or RSUs) up to the IRS pay limit of ${usd(info.limits.compLimit401k)}, as if you contribute evenly all year. Plans that match each paycheck separately can pay less if you reach your limit early, and the match may not be yours until you have worked there long enough to vest.`,
        'A cash bonus and vesting RSUs are ordinary W-2 wages: they are added to salary and taxed on top of it, in the highest brackets the salary reaches. RSUs count at their value on the vest date; what the share price does afterwards is a separate capital gain or loss and is not modeled.',
        'RSUs can be worked out from a grant instead of typed: enter the grant’s value, the years it vests over and the split across them (equal, front-loaded, back-loaded or your own percentages), then pick which year to show. The front- and back-loaded splits are round-number starting points, not any one employer’s schedule. A vesting year runs from one grant anniversary to the next, so a calendar tax year usually holds parts of two, and with a one-year cliff nothing vests in the calendar year you start. The grant is valued at one share price throughout.',
        `Withholding on a bonus and RSUs is estimated with the flat supplemental rates most employers use: federal ${pctText(p.fedSupplementalRate)} (${pctText(p.fedSupplementalHighRate)} above $1M of such pay), NY State ${pctText(p.nySupplementalRate)} plus NYC ${pctText(p.nycSupplementalRate)}, California ${pctText(p.caSupplementalRate)}, none in Washington. Flat rates rarely match the real tax, so the model shows the difference you would settle at filing. An employer using the aggregate method instead will withhold differently.`,
        'Pre-tax contributions are assumed to come out of salary, not the bonus. Cash take-home counts RSUs at their full after-tax value, as if the shares were sold the day they vest.',
        `CA SDI (${pctText(p.caSdiRate)}), WA Cares (${pctText(p.waCaresRate)}), and WA PFML (${pctText(p.waPfmlRate)}) are charged on GROSS wages and are not reduced by pre-tax contributions.`,
      ],
    },
    {
      heading: 'Precision caveats',
      items: [
        'New York applies a “tax-benefit recapture” above ~$107,650 of income that gradually claws back the value of its lower brackets. This model uses the straight bracket method, so the real NY state figure can run a few hundred dollars higher at these income levels.',
        `NY Paid Family Leave is approximated (${pctText(p.nyPflRate)} of wages, capped). Bracket thresholds are ${taxYear} figures; ${info.caBracketNote}`,
        'Estimates for planning only — not tax advice. Confirm with a CPA before relying on these for filing.',
        `Traditional IRA: the deduction phases out for a single filer covered by a workplace plan between ${kText(iraLow)}–${kText(iraHigh)} of income (and is unavailable above), so most people at these salaries should leave it at $0 and use a backdoor Roth.`,
      ],
    },
  ]
}

export function NotesPanel({ taxYear }: { taxYear: TaxYear }) {
  const groups = buildGroups(taxYear)
  return (
    <section
      aria-label="Notes and assumptions"
      className="rounded-xl border border-slate-200 bg-surface shadow-sm"
    >
      <details>
        <summary className="cursor-pointer list-none px-5 py-4">
          <span className="text-xs font-semibold uppercase tracking-widest text-sky-600 dark:text-sky-400">
            Notes &amp; assumptions
          </span>
          <span className="ml-2 text-xs text-slate-500">
            methodology, caveats, sources — click to expand
          </span>
        </summary>
        <div className="space-y-6 border-t border-slate-100 px-5 py-6">
          {groups.map((g) => (
            <div key={g.heading}>
              <h4 className="text-sm font-semibold text-slate-800">{g.heading}</h4>
              <ul className="mt-2 space-y-1.5">
                {g.items.map((item, i) => (
                  <li key={i} className="flex gap-2 text-sm text-slate-600">
                    <span
                      className="mt-1.5 h-1 w-1 flex-none rounded-full bg-slate-300"
                      aria-hidden
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="border-t border-slate-100 pt-4 text-xs text-slate-400">
            {TAX_YEAR_INFO[taxYear].sources}
          </p>
        </div>
      </details>
    </section>
  )
}
