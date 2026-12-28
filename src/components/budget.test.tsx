import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within, renderHook, act } from '@testing-library/react'
import App from '../App'
import { DEFAULT_BUDGET } from '../engine/budget'
import { sanitizeBudget, useBudget } from '../state/useBudget'

// The Budget tab end to end, plus the hook that remembers its choices.

const setUrl = (rest: string) => window.history.replaceState({}, '', `/take-home-pay/${rest}`)

const tab = (name: string) => screen.getByRole('tab', { name })
const openBudget = () => fireEvent.click(tab('Budget'))
const region = (name: string) => screen.getByRole('region', { name })
const city = (name: RegExp) =>
  within(screen.getByRole('radiogroup', { name: 'City to budget for' })).getByRole('radio', {
    name,
  })

function budgetCells(rowLabel: string): string[] {
  const table = within(region('Budget by period')).getByRole('table')
  const row = within(table).getByText(rowLabel).closest('tr')!
  return within(row)
    .getAllByRole('cell')
    .map((c) => c.textContent ?? '')
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('Budget tab (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('the calculator is the default tab and the budget is one click away', () => {
    render(<App />)
    expect(
      within(screen.getByRole('tablist', { name: 'View' })).getAllByRole('tab'),
    ).toHaveLength(2)
    expect(tab('Calculator')).toHaveAttribute('aria-selected', 'true')
    expect(tab('Budget')).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('region', { name: 'Results by location' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Housing budget' })).not.toBeInTheDocument()

    openBudget()
    expect(tab('Budget')).toHaveAttribute('aria-selected', 'true')
    expect(region('Housing budget')).toBeInTheDocument()
    expect(
      screen.queryByRole('region', { name: 'Results by location' }),
    ).not.toBeInTheDocument()
    expect(window.location.hash).toBe('#budget')

    fireEvent.click(tab('Calculator'))
    expect(screen.getByRole('region', { name: 'Results by location' })).toBeInTheDocument()
    expect(window.location.hash).toBe('')
  })

  it('opens straight on the budget from a #budget link, keeping the query', () => {
    setUrl('?y=2027&g=180000&fs=s&k=24500&hsa=4400#budget')
    render(<App />)
    expect(tab('Budget')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/Based on a \$180,000 salary, Single, 2027/)).toBeInTheDocument()
    // 2027 NYC take-home 99,422.51 → 8,285.21 a month → 30% = 2,485.56
    // Shown as the headline and again as the 30% tier.
    expect(within(region('Housing budget')).getAllByText('$2,486')).toHaveLength(2)
    fireEvent.click(tab('Calculator'))
    expect(window.location.search).toBe('?y=2027&g=180000&fs=s&k=24500&hsa=4400')
  })

  it('shows each city’s monthly take-home and housing at 30%', () => {
    render(<App />)
    openBudget()
    expect(city(/New York City/)).toHaveAttribute('aria-checked', 'true')
    expect(city(/New York City/)).toHaveTextContent('$8,248')
    expect(city(/New York City/)).toHaveTextContent('Housing at 30%: $2,474')
    expect(city(/Seattle/)).toHaveTextContent('$9,181')
    expect(city(/Seattle/)).toHaveTextContent('Housing at 30%: $2,754')
    expect(city(/SF Bay Area/)).toHaveTextContent('$8,334')
    expect(city(/SF Bay Area/)).toHaveTextContent('Housing at 30%: $2,500')
  })

  it('NYC by default: $2,474 a month, tiers, and the 40× check', () => {
    render(<App />)
    openBudget()
    const housing = region('Housing budget')
    expect(within(housing).getByText('Housing budget · New York City')).toBeInTheDocument()
    expect(
      within(housing).getByText('30% of take-home · 16% of gross pay'),
    ).toBeInTheDocument()
    expect(
      within(housing).getByText('comfortable · 25%').nextElementSibling,
    ).toHaveTextContent('$2,062')
    expect(within(housing).getByText('standard · 30%').nextElementSibling).toHaveTextContent(
      '$2,474',
    )
    expect(within(housing).getByText('stretch · 35%').nextElementSibling).toHaveTextContent(
      '$2,887',
    )

    const check = region('Landlord income check')
    expect(
      within(check).getByText(/annual income of 40× the monthly rent/),
    ).toBeInTheDocument()
    expect(within(check).getByText('$4,500')).toBeInTheDocument()
    expect(within(check).getByRole('status')).toHaveTextContent(
      'Your $2,474 target fits, with $2,026 to spare.',
    )
  })

  it('lays the budget out monthly, for six months and for the year', () => {
    render(<App />)
    openBudget()
    const headers = within(region('Budget by period'))
      .getAllByRole('columnheader')
      .map((h) => h.textContent)
    expect(headers).toEqual([
      'Budget · New York City',
      'Monthly',
      'First 6 months',
      'Full year',
    ])
    expect(budgetCells('Take-home pay')).toEqual(['$8,248', '$49,486', '$98,972'])
    expect(budgetCells('Housing (rent or payment)')).toEqual(['$2,474', '$14,846', '$29,692'])
    expect(budgetCells('Other spending')).toEqual(['$0', '$0', '$0'])
    expect(budgetCells('One-time move-in costs')).toEqual(['$0', '$0', '$0'])
    expect(budgetCells('Left over')).toEqual(['$5,773', '$34,640', '$69,281'])
  })

  it('switching city moves every figure and the rule', () => {
    render(<App />)
    openBudget()
    fireEvent.click(city(/Seattle/))
    expect(city(/Seattle/)).toHaveAttribute('aria-checked', 'true')
    expect(city(/New York City/)).toHaveAttribute('aria-checked', 'false')
    expect(
      within(region('Housing budget')).getByText('Housing budget · Seattle (WA)'),
    ).toBeInTheDocument()
    expect(budgetCells('Take-home pay')).toEqual(['$9,181', '$55,086', '$110,172'])
    expect(budgetCells('Housing (rent or payment)')).toEqual(['$2,754', '$16,526', '$33,052'])
    const check = region('Landlord income check')
    expect(within(check).getByText(/monthly income of 3× the rent/)).toBeInTheDocument()
    expect(within(check).getByText('$5,000')).toBeInTheDocument()

    fireEvent.click(city(/SF Bay Area/))
    expect(budgetCells('Take-home pay')).toEqual(['$8,334', '$50,007', '$100,013'])
  })

  it('the share slider resizes the housing budget and can fail the check', () => {
    render(<App />)
    openBudget()
    const slider = screen.getByLabelText('Share of take-home for housing')
    expect(slider).toHaveValue('30')

    fireEvent.change(slider, { target: { value: '40' } })
    expect(budgetCells('Housing (rent or payment)')).toEqual(['$3,299', '$19,794', '$39,589'])
    expect(city(/Seattle/)).toHaveTextContent('Housing at 40%: $3,672')
    expect(within(region('Landlord income check')).getByRole('status')).toHaveTextContent(
      /fits/,
    )

    fireEvent.change(slider, { target: { value: '60' } })
    // 60% of 8,247.69 = 4,948.61, which is 448.61 over the $4,500 the 40× rule allows.
    expect(within(region('Landlord income check')).getByRole('status')).toHaveTextContent(
      'Your $4,949 target is $449 over; expect to need a guarantor or a larger deposit.',
    )
  })

  it('spending, savings and move-in costs flow into the table and the safety net', () => {
    render(<App />)
    openBudget()
    type('Utilities & internet', '200')
    type('Groceries & dining', '800')
    type('Transport', '150')
    type('Insurance', '50')
    type('Debt payments', '500')
    type('Savings & investing', '1000')
    type('Everything else', '600')
    type('Security deposit', '2500')
    type('Movers & travel', '1500')

    expect(budgetCells('Other spending')).toEqual(['$2,300', '$13,800', '$27,600'])
    expect(budgetCells('Savings & investing')).toEqual(['$1,000', '$6,000', '$12,000'])
    expect(budgetCells('One-time move-in costs')).toEqual(['$0', '$4,000', '$4,000'])
    expect(budgetCells('Left over')).toEqual(['$2,473', '$10,840', '$25,681'])

    const net = region('Savings and emergency fund')
    const value = (label: string) => within(net).getByText(label).nextElementSibling
    expect(value('Savings rate (of take-home)')).toHaveTextContent('12.1%')
    expect(value('A month of essentials (housing + spending)')).toHaveTextContent('$4,774')
    expect(value('Emergency fund, 3 months')).toHaveTextContent('$14,323')
    expect(value('Emergency fund, 6 months')).toHaveTextContent('$28,646')
    expect(value('Months to build the 3-month fund')).toHaveTextContent('4.1')
  })

  it('overspending shows a negative leftover', () => {
    render(<App />)
    openBudget()
    type('Everything else', '7000')
    // 8,247.69 − 2,474.31 − 7,000 = −1,226.62
    expect(budgetCells('Left over')).toEqual(['−$1,227', '−$7,360', '−$14,719'])
  })

  it('keeps bonus and RSUs out of the monthly budget unless asked', () => {
    render(<App />)
    type('Annual cash bonus', '20000')
    openBudget()
    expect(budgetCells('Take-home pay')).toEqual(['$8,248', '$49,486', '$98,972'])
    const box = screen.getByLabelText('Count bonus and RSUs in the monthly budget')
    expect(box).not.toBeChecked()
    expect(box).toHaveAccessibleDescription(
      /\$12,403 a year kept from bonus and RSUs is extra/,
    )

    fireEvent.click(box)
    // 111,375.22 a year → 9,281.27 a month; the landlord now sees $200,000 → $5,000.
    expect(budgetCells('Take-home pay')).toEqual(['$9,281', '$55,688', '$111,375'])
    expect(within(region('Landlord income check')).getByText('$5,000')).toBeInTheDocument()
  })

  it('hides the bonus switch when there is no bonus or RSU income', () => {
    render(<App />)
    openBudget()
    expect(
      screen.queryByLabelText('Count bonus and RSUs in the monthly budget'),
    ).not.toBeInTheDocument()
  })

  it('follows the calculator: salary, year and itemizing all change the budget', () => {
    render(<App />)
    type('Annual gross salary', '250000')
    fireEvent.click(screen.getByRole('radio', { name: '2027' }))
    openBudget()
    expect(screen.getByText(/Based on a \$250,000 salary, Single, 2027/)).toBeInTheDocument()
    const before = budgetCells('Take-home pay')
    expect(within(region('Landlord income check')).getByText('$6,250')).toBeInTheDocument() // 250,000 ÷ 40

    fireEvent.click(tab('Calculator'))
    expect(screen.getByLabelText('Annual gross salary')).toHaveValue('250,000') // inputs survive the switch
    fireEvent.click(screen.getByLabelText('Itemize deductions'))
    type('Mortgage interest', '30000')
    openBudget()
    expect(budgetCells('Take-home pay')).not.toEqual(before)
  })

  it('remembers the budget across tab switches and reloads', () => {
    const first = render(<App />)
    openBudget()
    fireEvent.click(city(/Seattle/))
    fireEvent.change(screen.getByLabelText('Share of take-home for housing'), {
      target: { value: '35' },
    })
    type('Debt payments', '450')
    fireEvent.click(tab('Calculator'))
    openBudget()
    expect(city(/Seattle/)).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText('Debt payments')).toHaveValue('450')
    first.unmount()

    setUrl('#budget')
    render(<App />)
    expect(city(/Seattle/)).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText('Share of take-home for housing')).toHaveValue('35')
    expect(screen.getByLabelText('Debt payments')).toHaveValue('450')
  })
})

describe('Budget tab — where a month goes', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  const split = () => region('Where a month goes')
  const amount = (label: string) => within(split()).getByText(label).nextElementSibling

  it('nothing entered: 30% housing and the rest left over', () => {
    render(<App />)
    openBudget()
    expect(within(split()).getByRole('img')).toHaveAccessibleName(
      'A month of take-home: Housing 30%, Other spending 0%, Savings & investing 0%, Left over 70%',
    )
    expect(amount('Housing')).toHaveTextContent('$2,47430%')
    expect(amount('Left over')).toHaveTextContent('$5,77370%')
    expect(within(split()).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('follows what is entered', () => {
    render(<App />)
    openBudget()
    type('Groceries & dining', '2300')
    type('Savings & investing', '1000')
    expect(within(split()).getByRole('img')).toHaveAccessibleName(
      'A month of take-home: Housing 30%, Other spending 28%, Savings & investing 12%, Left over 30%',
    )
    expect(amount('Other spending')).toHaveTextContent('$2,30028%')
    expect(amount('Savings & investing')).toHaveTextContent('$1,00012%')
  })

  it('warns when the plan spends more than comes in', () => {
    render(<App />)
    openBudget()
    type('Everything else', '7000')
    expect(within(split()).getByRole('alert')).toHaveTextContent(
      'This plan spends $1,227 a month more than comes in.',
    )
    expect(amount('Left over')).toHaveTextContent('$00%')
  })

  it('follows the city', () => {
    render(<App />)
    openBudget()
    fireEvent.click(city(/Seattle/))
    expect(amount('Housing')).toHaveTextContent('$2,75430%')
  })
})

describe('useBudget', () => {
  beforeEach(() => localStorage.clear())

  it('starts from the defaults', () => {
    const { result } = renderHook(() => useBudget())
    expect(result.current[0]).toEqual(DEFAULT_BUDGET)
    expect(result.current[0]).not.toBe(DEFAULT_BUDGET)
  })

  it('saves changes and reloads them', () => {
    const first = renderHook(() => useBudget())
    act(() => first.result.current[1]({ ...DEFAULT_BUDGET, city: 'sfBay', housingPct: 0.28 }))
    expect(JSON.parse(localStorage.getItem('thp.budget.v1')!).city).toBe('sfBay')
    first.unmount()
    const second = renderHook(() => useBudget())
    expect(second.result.current[0].city).toBe('sfBay')
    expect(second.result.current[0].housingPct).toBe(0.28)
  })

  it('falls back to defaults on corrupt storage', () => {
    localStorage.setItem('thp.budget.v1', '{ nope')
    expect(renderHook(() => useBudget()).result.current[0]).toEqual(DEFAULT_BUDGET)
  })

  it.each([null, undefined, 42, 'text', []])(
    'sanitizeBudget(%j) gives the defaults',
    (raw) => {
      expect(sanitizeBudget(raw)).toEqual(DEFAULT_BUDGET)
    },
  )

  it('sanitizeBudget repairs bad fields and keeps good ones', () => {
    const fixed = sanitizeBudget({
      city: 'mars',
      includeSupplemental: 'yes',
      housingPct: 4,
      expenses: { utilities: 120, groceries: -5, debt: 'lots', savings: NaN },
      moveIn: { deposit: 3000, movers: null },
    })
    expect(fixed.city).toBe('nyc')
    expect(fixed.includeSupplemental).toBe(false)
    expect(fixed.housingPct).toBe(1)
    expect(fixed.expenses).toEqual({ ...DEFAULT_BUDGET.expenses, utilities: 120 })
    expect(fixed.moveIn).toEqual({ ...DEFAULT_BUDGET.moveIn, deposit: 3000 })
  })

  it('sanitizeBudget fills in a payload saved before a field existed', () => {
    expect(sanitizeBudget({ city: 'seattle' })).toEqual({ ...DEFAULT_BUDGET, city: 'seattle' })
  })
})

describe('Budget city cards follow the Calculator pay schedule (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  const paycheckCard = () => screen.getByRole('region', { name: 'Take-home per paycheck' })
  /** The three per-paycheck figures on the Calculator card, in city order. */
  const paycheckFigures = () =>
    within(paycheckCard())
      .getAllByRole('definition')
      .map((d) => d.textContent ?? '')
  const pickFrequency = (periods: number) =>
    fireEvent.change(within(paycheckCard()).getByLabelText('Pay frequency'), {
      target: { value: String(periods) },
    })
  const cards = () => [city(/New York City/), city(/Seattle/), city(/SF Bay Area/)]

  it('shows the same per-paycheck figure as "Cash per paycheck", on the default schedule', () => {
    render(<App />)
    const figures = paycheckFigures()
    expect(figures).toEqual(['$3,807', '$4,237', '$3,847'])

    openBudget()
    cards().forEach((card, i) => {
      expect(card).toHaveTextContent(`${figures[i]} a paycheck`)
      expect(card).toHaveTextContent('Every 2 weeks')
    })
    // the month the budget works from leads the card; the paycheck sits under it
    expect(city(/New York City/)).toHaveTextContent(
      /\$8,248\/ month take-home.*Every 2 weeks · \$3,807 a paycheck/,
    )
    expect(city(/Seattle/)).toHaveTextContent(
      /\$9,181\/ month take-home.*Every 2 weeks · \$4,237 a paycheck/,
    )
  })

  it.each([
    [12, 'Monthly'],
    [24, 'Twice a month'],
    [26, 'Every 2 weeks'],
    [52, 'Weekly'],
  ])('follows a change of pay frequency to %i a year', (periods, cadence) => {
    render(<App />)
    pickFrequency(periods)
    const figures = paycheckFigures()

    openBudget()
    cards().forEach((card, i) => {
      expect(card).toHaveTextContent(`${figures[i]} a paycheck`)
      expect(card).toHaveTextContent(cadence)
    })
    // the pay schedule changes the paycheck, never the monthly budget
    expect(city(/New York City/)).toHaveTextContent('$8,248/ month take-home')
    expect(city(/New York City/)).toHaveTextContent('Housing at 30%: $2,474')
  })

  it('keeps following the Calculator after the salary changes', () => {
    render(<App />)
    type('Annual gross salary', '210000')
    pickFrequency(24)
    const figures = paycheckFigures()

    openBudget()
    cards().forEach((card, i) =>
      expect(card).toHaveTextContent(`${figures[i]} a paycheck`),
    )
  })

  it('leaves bonus and RSUs out of the paycheck, and says when the month counts them', () => {
    render(<App />)
    type('Annual cash bonus', '20000')
    const figures = paycheckFigures()
    expect(figures).toEqual(['$3,807', '$4,237', '$3,847'])

    openBudget()
    expect(city(/New York City/)).toHaveTextContent(`${figures[0]} a paycheck`)
    expect(city(/New York City/)).toHaveTextContent('$8,248/ month take-home')
    expect(city(/New York City/)).not.toHaveTextContent('with bonus and RSUs')

    fireEvent.click(screen.getByLabelText('Count bonus and RSUs in the monthly budget'))
    expect(city(/New York City/)).toHaveTextContent(`${figures[0]} a paycheck`)
    expect(city(/New York City/)).toHaveTextContent('/ month with bonus and RSUs')
  })
})
