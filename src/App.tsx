import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { calculate } from './engine/calc'
import { match401k } from './engine/match'
import { TAX_YEAR_INFO } from './engine/taxYears'
import type { Inputs } from './engine/types'
import type { BudgetInputs } from './engine/budget'
import type { TaxYear } from './engine/taxYears'
import { InputsPanel } from './components/InputsPanel'
import { ResultsTable } from './components/ResultsTable'
import { RatesEditor } from './components/RatesEditor'
import { PaycheckCard } from './components/PaycheckCard'
import { ShareBar } from './components/ShareBar'
import { NotesPanel } from './components/NotesPanel'
import { TaxYearToggle } from './components/TaxYearToggle'
import { ThemeToggle } from './components/ThemeToggle'
import { useRates } from './state/useRates'
import { useTaxYear } from './state/useTaxYear'
import { useBudget } from './state/useBudget'
import { useTheme } from './state/useTheme'
import { BudgetView } from './components/BudgetView'
import { decodeInputs } from './lib/shareUrl'
import { formatHash, page, parseHash, sharedQuery, type View } from './lib/address'
import { sameValue } from './lib/sameValue'
import { ResetButton } from './components/ResetButton'
import {
  STARTING_BUDGET,
  STARTING_INPUTS,
  STARTING_TAX_YEAR,
  startingBudget,
  startingInputs,
} from './state/startingScenario'

// Recharts is heavy; load it on demand so the initial bundle stays small.
const BreakdownChart = lazy(() =>
  import('./components/BreakdownChart').then((m) => ({ default: m.BreakdownChart })),
)

function ChartFallback() {
  return (
    <div className="flex h-80 items-center justify-center rounded-xl border border-slate-200 bg-surface text-sm text-slate-400 shadow-sm">
      Loading chart…
    </div>
  )
}

/** Seed inputs from the URL (shared link) when present, else the starting scenario. */
function initialInputs(): Inputs {
  const fromUrl = decodeInputs(sharedQuery())
  return fromUrl ?? startingInputs()
}

/** What was on screen just before a reset, kept so the reset can be undone. */
interface BeforeReset {
  inputs: Inputs
  salaryAnchor: number
  budget: BudgetInputs
  taxYear: TaxYear
  /** The share link's numbers in the address bar, if the page was opened from one. */
  search: string
  /** The same, for a link that carries them after the "#". */
  hashQuery: string
}

const VIEWS: { key: View; label: string }[] = [
  { key: 'calculator', label: 'Calculator' },
  { key: 'budget', label: 'Budget' },
]

/** The Budget tab is addressed as #budget; anything else is the calculator. */
function viewFromHash(): View {
  return parseHash(window.location.hash).view
}

export default function App() {
  const [inputs, setInputs] = useState<Inputs>(initialInputs)
  // The salary typed on the Calculator tab. The Budget tab's slider moves the
  // salary around this figure without moving the figure itself.
  const [salaryAnchor, setSalaryAnchor] = useState(() => inputs.grossSalary)

  const setCalculatorInputs = (next: Inputs) => {
    if (next.grossSalary !== inputs.grossSalary) setSalaryAnchor(next.grossSalary)
    setInputs(next)
  }
  const [taxYear, setTaxYear] = useTaxYear()
  const [budget, setBudget] = useBudget()
  const [theme, setTheme] = useTheme()
  const [view, setViewState] = useState<View>(viewFromHash)

  const setView = (next: View) => {
    setViewState(next)
    // Keep the tab in the address bar so a reload or a shared link lands on it;
    // a shared scenario's numbers stay where they are.
    const { pathname, search, hash } = window.location
    window.history.replaceState(
      null,
      '',
      `${pathname}${search}${formatHash(next, parseHash(hash).query)}`,
    )
  }

  // The address can change under the page without a reload: a share link pasted
  // over this one, or back / forward. A link with numbers is opened afresh, so
  // it means exactly what it means on a first visit; a bare tab just switches.
  useEffect(() => {
    const onHashChange = () => {
      const next = parseHash(window.location.hash)
      if (next.query) page.reload()
      else setViewState(next.view)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  const { rates, setRates, reset, isModified } = useRates(taxYear)

  // "Reset to defaults": both tabs and the tax year go back to the starting
  // scenario. The theme and any edited rate tables are not part of it.
  const atDefaults =
    taxYear === STARTING_TAX_YEAR &&
    sameValue(inputs, STARTING_INPUTS) &&
    sameValue(budget, STARTING_BUDGET)

  const [beforeReset, setBeforeReset] = useState<BeforeReset | null>(null)

  const resetToDefaults = () => {
    setBeforeReset({
      inputs,
      salaryAnchor,
      budget,
      taxYear,
      search: window.location.search,
      hashQuery: parseHash(window.location.hash).query,
    })
    const fresh = startingInputs()
    setInputs(fresh)
    setSalaryAnchor(fresh.grossSalary)
    setBudget(startingBudget())
    setTaxYear(STARTING_TAX_YEAR)
    // A share link's numbers are no longer what is on screen, so take them out
    // of the address bar; a reload then opens on the defaults too. The tab stays.
    const { pathname, hash } = window.location
    window.history.replaceState(null, '', `${pathname}${formatHash(parseHash(hash).view)}`)
  }

  // Undo is on offer from the reset until the next change to any number or
  // choice. After that the earlier scenario is gone for good.
  useEffect(() => {
    if (!atDefaults) setBeforeReset(null)
  }, [atDefaults])

  const undoReset = () => {
    if (!beforeReset) return
    setInputs(beforeReset.inputs)
    setSalaryAnchor(beforeReset.salaryAnchor)
    setBudget(beforeReset.budget)
    setTaxYear(beforeReset.taxYear)
    const { pathname, hash } = window.location
    window.history.replaceState(
      null,
      '',
      `${pathname}${beforeReset.search}${formatHash(parseHash(hash).view, beforeReset.hashQuery)}`,
    )
    setBeforeReset(null)
  }

  const results = useMemo(() => calculate(inputs, rates), [inputs, rates])
  const employerMatch = useMemo(
    () => match401k(inputs, TAX_YEAR_INFO[taxYear].limits).employer,
    [inputs, taxYear],
  )

  return (
    <div className="min-h-full bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
        {/* Page title on the left; on the right the four controls, two by two:
              which tab, the theme, the tax year, and reset. The two columns are
              a fixed, equal width, so the grid does not move when the Undo link
              comes and goes beside the reset button. */}
        <header className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between md:gap-8">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-widest text-sky-600 dark:text-sky-400">
              {taxYear} Tax Model
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              Take-Home Pay Calculator
            </h1>
            <p className="mt-3 max-w-2xl text-slate-600">
              Compare {taxYear} federal, state, local, and payroll deductions across{' '}
              <span className="font-medium text-slate-900">New York City</span>,{' '}
              <span className="font-medium text-slate-900">Seattle</span>, and the{' '}
              <span className="font-medium text-slate-900">SF Bay Area</span>. Pre-tax
              contributions aren&rsquo;t lost — they move into your own accounts and lower your
              taxable income.
            </p>
          </div>

          <div
            role="group"
            aria-label="Page controls"
            className="grid flex-none grid-cols-[12rem_12rem] items-center gap-x-3 gap-y-2 md:justify-end"
          >
            <div
              role="tablist"
              aria-label="View"
              className="flex rounded-lg border border-slate-300 bg-surface p-0.5 shadow-sm"
            >
              {VIEWS.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  role="tab"
                  aria-selected={view === v.key}
                  onClick={() => setView(v.key)}
                  className={[
                    'flex-1 rounded-md px-4 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-sky-300',
                    view === v.key
                      ? 'bg-sky-600 font-semibold text-white'
                      : 'text-slate-600 hover:bg-slate-100',
                  ].join(' ')}
                >
                  {v.label}
                </button>
              ))}
            </div>
            <ThemeToggle value={theme} onChange={setTheme} />
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Tax year</span>
              <div className="flex-1">
                <TaxYearToggle value={taxYear} onChange={setTaxYear} />
              </div>
            </div>
            <ResetButton
              atDefaults={atDefaults}
              onReset={resetToDefaults}
              onUndo={beforeReset && atDefaults ? undoReset : null}
            />
          </div>
        </header>

        {view === 'budget' && (
          <BudgetView
            results={results}
            inputs={inputs}
            salaryAnchor={salaryAnchor}
            onSalaryChange={(grossSalary) => setInputs({ ...inputs, grossSalary })}
            taxYear={taxYear}
            budget={budget}
            onChange={setBudget}
            onApplyItemized={(mortgageInterest, propertyTax) =>
              setInputs({ ...inputs, itemize: true, mortgageInterest, propertyTax })
            }
          />
        )}

        {view === 'calculator' && (
          <>
            {/* The per-paycheck bar runs across both columns, above them. */}
            <div className="mt-6">
              <PaycheckCard
                results={results}
                payPeriods={inputs.payPeriods}
                onPayPeriodsChange={(payPeriods) => setInputs({ ...inputs, payPeriods })}
              />
            </div>
            <main className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[360px_1fr]">
              {/* Not sticky: this column is taller than a screen, and beside a
                  longer right column a pinned copy would keep its lower fields
                  out of reach. */}
              <div className="space-y-6">
                <InputsPanel
                  inputs={inputs}
                  onChange={setCalculatorInputs}
                  taxYear={taxYear}
                />
              </div>
              <div className="space-y-6">
                <ResultsTable results={results} employerMatch={employerMatch} />
                <Suspense fallback={<ChartFallback />}>
                  <BreakdownChart results={results} />
                </Suspense>
                {/* Share link, rate tables and notes sit under the chart, in the
                    right column only. */}
                <ShareBar inputs={inputs} taxYear={taxYear} />
                <RatesEditor
                  taxYear={taxYear}
                  rates={rates}
                  onChange={setRates}
                  onReset={reset}
                  isModified={isModified}
                />
                <NotesPanel taxYear={taxYear} />
              </div>
            </main>
          </>
        )}

        <footer className="mt-10 border-t border-slate-200 pt-6 text-xs text-slate-500">
          <p>
            Estimates for planning only — <span className="font-medium">not tax advice</span>.
            Confirm with a CPA before relying on these figures.
          </p>
        </footer>
      </div>
    </div>
  )
}
