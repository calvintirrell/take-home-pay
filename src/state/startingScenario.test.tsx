import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, within, renderHook } from '@testing-library/react'
import App from '../App'
import { calculate } from '../engine/calc'
import { DEFAULT_INPUTS, DEFAULT_RATES_2027 } from '../engine/defaultRates'
import { DEFAULT_BUDGET } from '../engine/budget'
import { rsuVestForYear } from '../engine/rsuSchedule'
import { decodeInputs, encodeInputs } from '../lib/shareUrl'
import { usd } from '../lib/format'
import { sanitizeBudget, useBudget } from './useBudget'
import { useTaxYear } from './useTaxYear'
import {
  STARTING_BUDGET,
  STARTING_INPUTS,
  STARTING_TAX_YEAR,
  startingBudget,
  startingInputs,
} from './startingScenario'

// Every other test file starts the app from the workbook's sample (see
// src/test/setup.ts). This one switches that replacement off and checks the
// real thing: what a new visitor sees on both tabs.
vi.unmock('./startingScenario')

const setUrl = (rest: string) => window.history.replaceState({}, '', `/take-home-pay/${rest}`)

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement
const region = (name: string) => screen.getByRole('region', { name })
const openBudget = () => fireEvent.click(screen.getByRole('tab', { name: 'Budget' }))
const city = (name: RegExp) =>
  within(screen.getByRole('radiogroup', { name: 'City to budget for' })).getByRole('radio', {
    name,
  })

function rowCells(rowLabel: string): string[] {
  const table = within(region('Results by location')).getByRole('table')
  const row = within(table).getByText(rowLabel).closest('tr')!
  return within(row)
    .getAllByRole('cell')
    .map((c) => c.textContent ?? '')
}

function budgetCells(rowLabel: string): string[] {
  const table = within(region('Budget by period')).getByRole('table')
  const row = within(table).getByText(rowLabel).closest('tr')!
  return within(row)
    .getAllByRole('cell')
    .map((c) => c.textContent ?? '')
}

const expected = () => calculate(STARTING_INPUTS, DEFAULT_RATES_2027)

describe('the starting scenario itself', () => {
  it('is the real one in this file, not the workbook sample', () => {
    expect(STARTING_INPUTS).not.toEqual(DEFAULT_INPUTS)
    expect(STARTING_BUDGET).not.toEqual(DEFAULT_BUDGET)
  })

  it('opens on tax year 2027', () => {
    expect(STARTING_TAX_YEAR).toBe(2027)
  })

  it('Calculator: a single filer on $140,000 with a match and an RSU grant', () => {
    expect(STARTING_INPUTS).toEqual({
      ...DEFAULT_INPUTS,
      grossSalary: 140000,
      filingStatus: 'Single',
      contrib401k: 24500,
      hsa: 0,
      matchRatePct: 50,
      matchUpToPct: 6,
      rsuUseSchedule: true,
      rsuGrant: 10000,
      rsuVestYears: 3,
      rsuPattern: 'front',
      rsuYear: 1,
      payPeriods: 26,
    })
    // front-loaded over three years is 45 / 35 / 20, so year 1 is $4,500
    expect(rsuVestForYear(STARTING_INPUTS)).toBe(4500)
  })

  it('Budget: renting in Seattle, a quarter of take-home for housing', () => {
    expect(STARTING_BUDGET).toEqual({
      ...DEFAULT_BUDGET,
      city: 'seattle',
      mode: 'rent',
      includeSupplemental: false,
      housingPct: 0.25,
      expenses: {
        utilities: 200,
        groceries: 400,
        transport: 700,
        insurance: 200,
        debt: 2000,
        savings: 1600,
        other: 200,
      },
    })
  })

  it('uses round figures only', () => {
    expect(STARTING_INPUTS.grossSalary % 5000).toBe(0)
    expect(STARTING_INPUTS.rsuGrant % 5000).toBe(0)
    for (const amount of Object.values(STARTING_BUDGET.expenses)) expect(amount % 100).toBe(0)
  })

  it('is a state the app itself could have produced', () => {
    // a saved budget with these values loads back unchanged
    expect(sanitizeBudget(JSON.parse(JSON.stringify(STARTING_BUDGET)))).toEqual(
      STARTING_BUDGET,
    )
    // and a share link of these inputs opens on the same inputs
    expect(decodeInputs(`?${encodeInputs(STARTING_INPUTS, STARTING_TAX_YEAR)}`)).toEqual(
      STARTING_INPUTS,
    )
  })

  it('hands out fresh copies, so nothing a visitor changes can alter it', () => {
    const inputs = startingInputs()
    const budget = startingBudget()
    expect(inputs).toEqual(STARTING_INPUTS)
    expect(budget).toEqual(STARTING_BUDGET)
    expect(inputs).not.toBe(STARTING_INPUTS)
    expect(budget).not.toBe(STARTING_BUDGET)
    inputs.rsuCustomPcts[0] = 99
    budget.expenses.debt = 1
    budget.mortgage.homePrice = 1
    expect(STARTING_INPUTS.rsuCustomPcts[0]).toBe(25)
    expect(STARTING_BUDGET.expenses.debt).toBe(2000)
    expect(STARTING_BUDGET.mortgage.homePrice).toBe(0)
    expect(startingInputs()).toEqual(STARTING_INPUTS)
    expect(startingBudget()).toEqual(STARTING_BUDGET)
  })

  it('leaves the engine baselines where they were', () => {
    expect(DEFAULT_INPUTS.grossSalary).toBe(180000)
    expect(DEFAULT_INPUTS.hsa).toBe(4400)
    expect(DEFAULT_INPUTS.rsuUseSchedule).toBe(false)
    expect(DEFAULT_BUDGET.city).toBe('nyc')
    expect(DEFAULT_BUDGET.expenses.debt).toBe(0)
  })
})

describe('a first visit opens on the starting scenario (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('Calculator tab: year, inputs and options', () => {
    render(<App />)
    expect(screen.getByText('2027 Tax Model')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '2027' })).toBeChecked()
    expect(screen.getByRole('tab', { name: 'Calculator' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(field('Annual gross salary')).toHaveValue('140,000')
    expect(field('Filing status')).toHaveValue('Single')
    expect(field('Annual cash bonus')).toHaveValue('')
    expect(field('401(k) / 403(b)')).toHaveValue('24,500')
    expect(field('Employer match')).toHaveValue('50')
    expect(field('Up to (of salary)')).toHaveValue('6')
    expect(field('HSA contribution')).toHaveValue('')
    expect(field('Medical premium')).toHaveValue('')
    expect(field('Itemize deductions')).not.toBeChecked()
    expect(
      within(region('Take-home per paycheck')).getByLabelText('Pay frequency'),
    ).toHaveValue('26')
  })

  it('Calculator tab: the RSU grant is worked out from a schedule', () => {
    render(<App />)
    expect(field('Work RSUs out from a grant')).toBeChecked()
    expect(field('RSU grant value')).toHaveValue('10,000')
    expect(field('Vests over')).toHaveValue('3')
    expect(field('Vesting pattern')).toHaveValue('front')
    expect(screen.getByRole('radio', { name: 'Year 1' })).toBeChecked()
    expect(screen.queryByLabelText('RSUs vesting this year')).toBeNull()
    expect(rowCells('RSUs vesting (value at vest)')).toEqual(['$4,500', '$4,500', '$4,500'])
  })

  it('Calculator tab: the results are the engine’s for those inputs in 2027', () => {
    render(<App />)
    const r = expected()
    expect(rowCells('Gross salary (pre-tax)')).toEqual(['$140,000', '$140,000', '$140,000'])
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      usd(r.nyc.cashTakeHome),
      usd(r.seattle.cashTakeHome),
      usd(r.sfBay.cashTakeHome),
    ])
    expect(rowCells('Subtotal taxes')).toEqual([
      usd(r.nyc.taxes.subtotal),
      usd(r.seattle.taxes.subtotal),
      usd(r.sfBay.taxes.subtotal),
    ])
    // 50% of the first 6% of $140,000 is $4,200
    expect(rowCells('Employer 401(k) match (on top of your pay)')).toEqual([
      '$4,200',
      '$4,200',
      '$4,200',
    ])
    expect(
      within(region('Take-home per paycheck'))
        .getAllByRole('definition')
        .map((d) => d.textContent),
    ).toEqual([
      usd(r.nyc.regularCashTakeHome / 26),
      usd(r.seattle.regularCashTakeHome / 26),
      usd(r.sfBay.regularCashTakeHome / 26),
    ])
  })

  it('Budget tab: city, housing share and the monthly lines', () => {
    render(<App />)
    openBudget()
    expect(city(/Seattle/)).toBeChecked()
    expect(city(/New York City/)).not.toBeChecked()
    expect(
      within(screen.getByRole('radiogroup', { name: 'Rent or buy' })).getByRole('radio', {
        name: /Rent/,
      }),
    ).toBeChecked()
    expect(field('Share of take-home for housing')).toHaveValue('25')
    expect(field('Count bonus and RSUs in the monthly budget')).not.toBeChecked()
    expect(field('Utilities & internet')).toHaveValue('200')
    expect(field('Groceries & dining')).toHaveValue('400')
    expect(field('Transport')).toHaveValue('700')
    expect(field('Insurance')).toHaveValue('200')
    expect(field('Debt payments')).toHaveValue('2,000')
    expect(field('Savings & investing')).toHaveValue('1,600')
    expect(field('Everything else')).toHaveValue('200')
    expect(field('Security deposit')).toHaveValue('')
    expect(field('Movers & travel')).toHaveValue('')
  })

  it('Budget tab: the month adds up from those lines', () => {
    render(<App />)
    openBudget()
    const month = expected().seattle.regularCashTakeHome / 12
    const housing = month * 0.25
    const spending = 200 + 400 + 700 + 200 + 2000 + 200
    expect(budgetCells('Take-home pay')[0]).toBe(usd(month))
    expect(budgetCells('Housing (rent or payment)')[0]).toBe(usd(housing))
    expect(budgetCells('Other spending')[0]).toBe(usd(spending))
    expect(budgetCells('Savings & investing')[0]).toBe('$1,600')
    expect(budgetCells('One-time move-in costs')[0]).toBe('$0')
    const leftover = month - housing - spending - 1600
    expect(budgetCells('Left over')[0].replace('+', '')).toBe(usd(leftover))
    expect(leftover).toBeGreaterThan(0)
  })

  it('the Budget salary slider is centred on the starting salary', () => {
    render(<App />)
    openBudget()
    const slider = screen.getByRole('slider', { name: 'Gross salary' }) as HTMLInputElement
    expect(slider).toHaveAttribute('aria-valuetext', expect.stringContaining('$140,000'))
  })

  it('the theme is not part of it: light stays the default', () => {
    render(<App />)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })
})

describe('what still wins over the starting scenario', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('a budget saved on this device', () => {
    localStorage.setItem(
      'thp.budget.v1',
      JSON.stringify({ ...DEFAULT_BUDGET, city: 'sfBay', housingPct: 0.4 }),
    )
    const { result } = renderHook(() => useBudget())
    expect(result.current[0].city).toBe('sfBay')
    expect(result.current[0].housingPct).toBe(0.4)
    // lines that budget never had stay blank; they do not pick up the starting figures
    expect(result.current[0].expenses).toEqual(DEFAULT_BUDGET.expenses)
  })

  it('a budget saved before a field existed keeps that field blank', () => {
    localStorage.setItem('thp.budget.v1', JSON.stringify({ city: 'nyc' }))
    const { result } = renderHook(() => useBudget())
    expect(result.current[0]).toEqual({ ...DEFAULT_BUDGET, city: 'nyc' })
  })

  it.each(['not json', 'null', '42', '"text"'])(
    'an unreadable saved budget (%j) falls back to the starting one',
    (bad) => {
      localStorage.setItem('thp.budget.v1', bad)
      const { result } = renderHook(() => useBudget())
      expect(result.current[0]).toEqual(STARTING_BUDGET)
    },
  )

  it('the tax year picked last time on this device', () => {
    localStorage.setItem('thp.taxYear', '2026')
    expect(renderHook(() => useTaxYear()).result.current[0]).toBe(2026)
  })

  it('an invalid saved year falls back to 2027', () => {
    localStorage.setItem('thp.taxYear', '2031')
    expect(renderHook(() => useTaxYear()).result.current[0]).toBe(2027)
  })

  it('a share link: its own numbers and year, not the starting ones', () => {
    setUrl('?y=2026&g=95000&fs=m&k=10000&hsa=3000&b=5000')
    render(<App />)
    expect(screen.getByText('2026 Tax Model')).toBeInTheDocument()
    expect(field('Annual gross salary')).toHaveValue('95,000')
    expect(field('Filing status')).toHaveValue('Married Filing Jointly')
    expect(field('401(k) / 403(b)')).toHaveValue('10,000')
    expect(field('HSA contribution')).toHaveValue('3,000')
    expect(field('Annual cash bonus')).toHaveValue('5,000')
  })

  it('a share link made before today opens exactly as it did', () => {
    // No year, no match, no RSU schedule, no HSA figure in the link: those mean
    // 2026, no match, a typed RSU amount and the workbook's HSA, as before.
    setUrl('?g=120000&fs=s&k=7200')
    render(<App />)
    expect(screen.getByText('2026 Tax Model')).toBeInTheDocument()
    expect(field('Annual gross salary')).toHaveValue('120,000')
    expect(field('401(k) / 403(b)')).toHaveValue('7,200')
    expect(field('HSA contribution')).toHaveValue('4,400')
    expect(field('Employer match')).toHaveValue('')
    expect(field('Up to (of salary)')).toHaveValue('')
    expect(field('Work RSUs out from a grant')).not.toBeChecked()
    expect(field('RSUs vesting this year')).toHaveValue('')
  })
})

describe('“Reset to defaults” goes back to the starting scenario (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
    document.documentElement.classList.remove('dark')
  })
  afterEach(() => {
    setUrl('')
    document.documentElement.classList.remove('dark')
  })

  const reset = () => screen.getByRole('button', { name: 'Reset to defaults' })
  const type = (label: string, value: string) =>
    fireEvent.change(field(label), { target: { value } })
  const openCalculator = () => fireEvent.click(screen.getByRole('tab', { name: 'Calculator' }))
  const slider = () => screen.getByRole('slider', { name: 'Gross salary' }) as HTMLInputElement

  /** Both tabs show exactly what a first visit shows. */
  function expectStartingView() {
    openCalculator()
    expect(screen.getByText('2027 Tax Model')).toBeInTheDocument()
    expect(field('Annual gross salary')).toHaveValue('140,000')
    expect(field('Filing status')).toHaveValue('Single')
    expect(field('Annual cash bonus')).toHaveValue('')
    expect(field('401(k) / 403(b)')).toHaveValue('24,500')
    expect(field('Employer match')).toHaveValue('50')
    expect(field('Up to (of salary)')).toHaveValue('6')
    expect(field('HSA contribution')).toHaveValue('')
    expect(field('Medical premium')).toHaveValue('')
    expect(field('Itemize deductions')).not.toBeChecked()
    expect(field('Work RSUs out from a grant')).toBeChecked()
    expect(field('RSU grant value')).toHaveValue('10,000')
    expect(field('Vests over')).toHaveValue('3')
    expect(field('Vesting pattern')).toHaveValue('front')
    expect(
      within(region('Take-home per paycheck')).getByLabelText('Pay frequency'),
    ).toHaveValue('26')
    const r = expected()
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      usd(r.nyc.cashTakeHome),
      usd(r.seattle.cashTakeHome),
      usd(r.sfBay.cashTakeHome),
    ])
    openBudget()
    expect(city(/Seattle/)).toBeChecked()
    expect(field('Share of take-home for housing')).toHaveValue('25')
    expect(field('Count bonus and RSUs in the monthly budget')).not.toBeChecked()
    expect(field('Debt payments')).toHaveValue('2,000')
    expect(field('Savings & investing')).toHaveValue('1,600')
    expect(field('Security deposit')).toHaveValue('')
    expect(slider()).toHaveAttribute('aria-valuetext', '$140,000 (as entered)')
    expect(screen.queryByRole('region', { name: 'Buying a home' })).toBeNull()
    expect(reset()).toBeDisabled()
  }

  it('is in the header, on both tabs, and has nothing to do on a first visit', () => {
    render(<App />)
    expect(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Reset to defaults' }),
    ).toBeDisabled()
    openBudget()
    expect(reset()).toBeDisabled()
  })

  it('wakes up when a Calculator number changes and puts it back', () => {
    render(<App />)
    type('Annual gross salary', '210000')
    expect(reset()).toBeEnabled()
    expect(rowCells('Gross salary (pre-tax)')).toEqual(['$210,000', '$210,000', '$210,000'])
    fireEvent.click(reset())
    expectStartingView()
  })

  it('goes quiet again if the number is typed back by hand', () => {
    render(<App />)
    type('Annual gross salary', '210000')
    expect(reset()).toBeEnabled()
    type('Annual gross salary', '140000')
    expect(reset()).toBeDisabled()
  })

  it('puts back a heavily changed Calculator tab', () => {
    render(<App />)
    type('Annual gross salary', '95000')
    fireEvent.change(field('Filing status'), { target: { value: 'Married Filing Jointly' } })
    type('Annual cash bonus', '12000')
    fireEvent.click(field('Work RSUs out from a grant')) // off: the typed field comes back
    type('RSUs vesting this year', '7000')
    type('401(k) / 403(b)', '5000')
    type('Employer match', '100')
    type('Up to (of salary)', '4')
    type('HSA contribution', '3000')
    type('Medical premium', '80')
    fireEvent.change(
      within(region('Take-home per paycheck')).getByLabelText('Pay frequency'),
      {
        target: { value: '12' },
      },
    )
    fireEvent.click(field('Itemize deductions'))
    type('Property tax', '9000')
    expect(reset()).toBeEnabled()
    fireEvent.click(reset())
    expectStartingView()
    // the fields that only show while itemizing is on are gone again
    openCalculator()
    expect(screen.queryByLabelText('Property tax')).toBeNull()
  })

  it('puts back a custom RSU schedule', () => {
    render(<App />)
    type('RSU grant value', '90000')
    fireEvent.change(field('Vests over'), { target: { value: '5' } })
    fireEvent.change(field('Year 1 percent'), { target: { value: '70' } }) // switches to Custom
    fireEvent.click(screen.getByRole('radio', { name: 'Year 4' }))
    expect(field('Vesting pattern')).toHaveValue('custom')
    fireEvent.click(reset())
    expectStartingView()
    openCalculator()
    expect(screen.getByRole('radio', { name: 'Year 1' })).toBeChecked()
    expect(rowCells('RSUs vesting (value at vest)')).toEqual(['$4,500', '$4,500', '$4,500'])
  })

  it('puts back the Budget tab, including buy mode, from the Budget tab', () => {
    render(<App />)
    openBudget()
    expect(reset()).toBeDisabled()
    fireEvent.click(city(/New York City/))
    expect(reset()).toBeEnabled()
    fireEvent.change(field('Share of take-home for housing'), { target: { value: '40' } })
    fireEvent.click(field('Count bonus and RSUs in the monthly budget'))
    type('Debt payments', '0')
    type('Savings & investing', '900')
    type('Security deposit', '3500')
    fireEvent.click(
      within(screen.getByRole('radiogroup', { name: 'Rent or buy' })).getByRole('radio', {
        name: /Buy/,
      }),
    )
    type('Home price', '650000')
    fireEvent.click(reset())
    // still on the Budget tab
    expect(screen.getByRole('tab', { name: 'Budget' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(window.location.hash).toBe('#budget')
    expectStartingView()
    expect(JSON.parse(localStorage.getItem('thp.budget.v1')!)).toEqual(STARTING_BUDGET)
  })

  it('puts the Budget salary slider back and re-centres it', () => {
    render(<App />)
    type('Annual gross salary', '200000')
    openBudget()
    fireEvent.change(slider(), { target: { value: '10000' } }) // two steps up from the middle
    expect(slider()).toHaveAttribute('aria-valuetext', '$210,000 (+$10,000)')
    fireEvent.click(reset())
    expect(slider()).toHaveAttribute('aria-valuetext', '$140,000 (as entered)')
    expect(slider()).toHaveValue('0')
    expectStartingView()
  })

  it('puts the tax year back to 2027 and remembers that', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('radio', { name: '2026' }))
    expect(screen.getByText('2026 Tax Model')).toBeInTheDocument()
    expect(localStorage.getItem('thp.taxYear')).toBe('2026')
    expect(reset()).toBeEnabled()
    fireEvent.click(reset())
    expect(screen.getByText('2027 Tax Model')).toBeInTheDocument()
    expect(localStorage.getItem('thp.taxYear')).toBe('2027')
    expectStartingView()
  })

  it('from a share link: back to the defaults, and the link’s numbers leave the address bar', () => {
    setUrl('?y=2026&g=95000&fs=m&k=10000&hsa=3000&b=5000#budget')
    render(<App />)
    expect(reset()).toBeEnabled()
    fireEvent.click(reset())
    expect(window.location.search).toBe('')
    expect(window.location.hash).toBe('#budget')
    expect(window.location.pathname).toBe('/take-home-pay/')
    expectStartingView()
  })

  it('from a budget and a year saved on an earlier visit: back to the defaults', () => {
    localStorage.setItem('thp.taxYear', '2026')
    localStorage.setItem(
      'thp.budget.v1',
      JSON.stringify({ ...DEFAULT_BUDGET, city: 'sfBay', housingPct: 0.4 }),
    )
    render(<App />)
    expect(reset()).toBeEnabled()
    fireEvent.click(reset())
    expectStartingView()
  })

  it('leaves the theme alone', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    // a theme change alone is not a change to the numbers
    expect(reset()).toBeDisabled()
    type('Annual gross salary', '99000')
    fireEvent.click(reset())
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem('thp.theme')).toBe('dark')
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked()
  })

  it('leaves edited rate tables alone: they have their own reset', () => {
    render(<App />)
    document.querySelectorAll('details').forEach((d) => (d.open = true))
    const rate = field('Federal income tax bracket 4 rate')
    fireEvent.change(rate, { target: { value: '30' } })
    fireEvent.blur(rate)
    expect(screen.getByText('edited')).toBeInTheDocument()
    // an edited rate table alone is not a change the header button undoes
    expect(reset()).toBeDisabled()
    type('Annual gross salary', '99000')
    fireEvent.click(reset())
    expect(screen.getByText('edited')).toBeInTheDocument()
    expect(field('Federal income tax bracket 4 rate')).toHaveValue('30')
    expect(screen.getByRole('button', { name: 'Reset to 2027 defaults' })).toBeEnabled()
  })

  it('can be used again and again', () => {
    render(<App />)
    for (const salary of ['90000', '250000', '175000']) {
      type('Annual gross salary', salary)
      expect(reset()).toBeEnabled()
      fireEvent.click(reset())
      expect(field('Annual gross salary')).toHaveValue('140,000')
      expect(reset()).toBeDisabled()
    }
  })

  it('a reload after a reset opens on the defaults', () => {
    setUrl('?y=2026&g=95000&fs=m&k=10000')
    const first = render(<App />)
    openBudget()
    fireEvent.click(city(/SF Bay Area/))
    fireEvent.click(reset())
    first.unmount()

    render(<App />) // same address bar and same saved state as after the reset
    expectStartingView()
  })
})

describe('Undo after “Reset to defaults” (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
    document.documentElement.classList.remove('dark')
  })
  afterEach(() => {
    setUrl('')
    document.documentElement.classList.remove('dark')
  })

  const reset = () => screen.getByRole('button', { name: 'Reset to defaults' })
  const undo = () => screen.getByRole('button', { name: 'Undo reset' })
  const noUndo = () => expect(screen.queryByRole('button', { name: 'Undo reset' })).toBeNull()
  const type = (label: string, value: string) =>
    fireEvent.change(field(label), { target: { value } })
  const openCalculator = () => fireEvent.click(screen.getByRole('tab', { name: 'Calculator' }))
  const slider = () => screen.getByRole('slider', { name: 'Gross salary' }) as HTMLInputElement

  it('is not offered before a reset', () => {
    render(<App />)
    noUndo()
    type('Annual gross salary', '210000')
    noUndo()
    expect(within(screen.getByRole('banner')).getByRole('status')).toHaveTextContent('')
  })

  it('appears beside the button after a reset, in the header', () => {
    render(<App />)
    type('Annual gross salary', '210000')
    fireEvent.click(reset())
    expect(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Undo reset' }),
    ).toHaveTextContent('Undo')
    expect(undo()).toHaveAttribute(
      'title',
      'Bring back the numbers and choices from before the reset',
    )
    expect(within(screen.getByRole('banner')).getByRole('status')).toHaveTextContent(
      'Everything is back to the default numbers. Undo is available.',
    )
  })

  it('brings back a scenario built on both tabs, and the year', () => {
    render(<App />)
    type('Annual gross salary', '95000')
    fireEvent.change(field('Filing status'), { target: { value: 'Married Filing Jointly' } })
    type('Annual cash bonus', '12000')
    type('HSA contribution', '3000')
    type('Medical premium', '80')
    fireEvent.click(field('Itemize deductions'))
    type('Property tax', '9000')
    fireEvent.click(screen.getByRole('radio', { name: '2026' }))
    openBudget()
    fireEvent.click(city(/SF Bay Area/))
    fireEvent.change(field('Share of take-home for housing'), { target: { value: '40' } })
    type('Debt payments', '450')
    type('Security deposit', '3500')
    const budgetBefore = localStorage.getItem('thp.budget.v1')
    openCalculator()
    const takeHomeBefore = rowCells('Cash take-home (spendable now)')

    fireEvent.click(reset())
    expect(field('Annual gross salary')).toHaveValue('140,000')
    expect(screen.getByText('2027 Tax Model')).toBeInTheDocument()
    fireEvent.click(undo())

    expect(screen.getByText('2026 Tax Model')).toBeInTheDocument()
    expect(field('Annual gross salary')).toHaveValue('95,000')
    expect(field('Filing status')).toHaveValue('Married Filing Jointly')
    expect(field('Annual cash bonus')).toHaveValue('12,000')
    expect(field('HSA contribution')).toHaveValue('3,000')
    expect(field('Medical premium')).toHaveValue('80')
    expect(field('Itemize deductions')).toBeChecked()
    expect(field('Property tax')).toHaveValue('9,000')
    expect(rowCells('Cash take-home (spendable now)')).toEqual(takeHomeBefore)
    openBudget()
    expect(city(/SF Bay Area/)).toBeChecked()
    expect(field('Share of take-home for housing')).toHaveValue('40')
    expect(field('Debt payments')).toHaveValue('450')
    expect(field('Security deposit')).toHaveValue('3,500')
    // what is saved on the device is the brought-back budget and year again
    expect(localStorage.getItem('thp.budget.v1')).toBe(budgetBefore)
    expect(localStorage.getItem('thp.taxYear')).toBe('2026')
    // and the two controls are as they were before the reset
    expect(reset()).toBeEnabled()
    noUndo()
    expect(within(screen.getByRole('banner')).getByRole('status')).toHaveTextContent('')
  })

  it('brings back the Budget salary slider where it was', () => {
    render(<App />)
    type('Annual gross salary', '200000')
    openBudget()
    fireEvent.change(slider(), { target: { value: '10000' } })
    fireEvent.click(reset())
    expect(slider()).toHaveAttribute('aria-valuetext', '$140,000 (as entered)')
    fireEvent.click(undo())
    expect(slider()).toHaveAttribute('aria-valuetext', '$210,000 (+$10,000)')
    expect(slider()).toHaveValue('10000')
    expect(screen.getByRole('button', { name: 'Back to $200,000' })).toBeInTheDocument()
  })

  it('puts a share link’s numbers back in the address bar', () => {
    setUrl('?y=2026&g=95000&fs=m&k=10000&hsa=3000&b=5000#budget')
    const first = render(<App />)
    fireEvent.click(reset())
    expect(window.location.search).toBe('')
    fireEvent.click(undo())
    expect(window.location.search).toBe('?y=2026&g=95000&fs=m&k=10000&hsa=3000&b=5000')
    expect(window.location.hash).toBe('#budget')
    first.unmount()

    render(<App />) // a reload opens the shared scenario again
    openCalculator()
    expect(screen.getByText('2026 Tax Model')).toBeInTheDocument()
    expect(field('Annual gross salary')).toHaveValue('95,000')
  })

  it('stays on offer while only the tab or the theme changes', () => {
    render(<App />)
    type('Annual gross salary', '210000')
    fireEvent.click(reset())
    openBudget()
    expect(undo()).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(undo()).toBeInTheDocument()
    openCalculator()
    fireEvent.click(undo())
    expect(field('Annual gross salary')).toHaveValue('210,000')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it.each([
    [
      'a Calculator number',
      () => fireEvent.change(field('Annual cash bonus'), { target: { value: '1' } }),
    ],
    ['the tax year', () => fireEvent.click(screen.getByRole('radio', { name: '2026' }))],
    [
      'a Budget choice',
      () => {
        fireEvent.click(screen.getByRole('tab', { name: 'Budget' }))
        fireEvent.click(city(/New York City/))
      },
    ],
  ])('is withdrawn once %s is changed after the reset', (_what, change) => {
    render(<App />)
    type('Annual gross salary', '210000')
    fireEvent.click(reset())
    expect(undo()).toBeInTheDocument()
    change()
    noUndo()
  })

  it('does not come back when the change is typed back by hand', () => {
    render(<App />)
    type('Annual gross salary', '210000')
    fireEvent.click(reset())
    type('Annual gross salary', '150000')
    noUndo()
    type('Annual gross salary', '140000') // the defaults again, by hand
    expect(reset()).toBeDisabled()
    noUndo()
  })

  it('reset, undo, reset again: each one works', () => {
    render(<App />)
    type('Annual gross salary', '210000')
    fireEvent.click(reset())
    fireEvent.click(undo())
    expect(field('Annual gross salary')).toHaveValue('210,000')
    fireEvent.click(reset())
    expect(field('Annual gross salary')).toHaveValue('140,000')
    expect(reset()).toBeDisabled()
    fireEvent.click(undo())
    expect(field('Annual gross salary')).toHaveValue('210,000')
    type('Annual gross salary', '175000')
    fireEvent.click(reset())
    fireEvent.click(undo())
    expect(field('Annual gross salary')).toHaveValue('175,000')
  })

  it('is not carried over a reload', () => {
    const first = render(<App />)
    type('Annual gross salary', '210000')
    fireEvent.click(reset())
    expect(undo()).toBeInTheDocument()
    first.unmount()
    render(<App />)
    noUndo()
  })
})
