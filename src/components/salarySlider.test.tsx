import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import App from '../App'
import { calculate } from '../engine/calc'
import { DEFAULT_INPUTS, DEFAULT_RATES_2026 } from '../engine/defaultRates'
import { usd } from '../lib/format'

// The Budget tab's salary slider: it moves the calculator's gross salary inside a
// fixed window around the salary typed on the Calculator tab.

const setUrl = (rest: string) => window.history.replaceState({}, '', `/take-home-pay/${rest}`)

const tab = (name: string) => screen.getByRole('tab', { name })
const openBudget = () => fireEvent.click(tab('Budget'))
const openCalculator = () => fireEvent.click(tab('Calculator'))
const region = (name: string) => screen.getByRole('region', { name })
const slider = () => screen.getByRole('slider', { name: 'Gross salary' }) as HTMLInputElement
const slide = (offset: number) =>
  fireEvent.change(slider(), { target: { value: String(offset) } })
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const cityCard = (name: RegExp) =>
  within(screen.getByRole('radiogroup', { name: 'City to budget for' })).getByRole('radio', {
    name,
  })

/** Every figure in the budget table plus the three city cards. */
function snapshot(): string[] {
  const table = within(region('Budget by period')).getByRole('table')
  const cells = within(table)
    .getAllByRole('cell')
    .map((c) => c.textContent ?? '')
  const cities = within(screen.getByRole('radiogroup', { name: 'City to budget for' }))
    .getAllByRole('radio')
    .map((c) => c.textContent ?? '')
  return [...cells, ...cities]
}

const monthlyTakeHome = (grossSalary: number, city: 'nyc' | 'seattle' | 'sfBay') =>
  calculate({ ...DEFAULT_INPUTS, grossSalary }, DEFAULT_RATES_2026)[city].regularCashTakeHome /
  12

describe('Budget tab salary slider (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('starts centred on the calculator salary, $20,000 either side in $5,000 steps', () => {
    render(<App />)
    openBudget()
    expect(slider()).toHaveAttribute('min', '-20000')
    expect(slider()).toHaveAttribute('max', '20000')
    expect(slider()).toHaveAttribute('step', '5000')
    expect(slider()).toHaveValue('0')
    expect(slider()).toHaveAttribute('aria-valuetext', '$180,000 (as entered)')

    const box = region('Salary')
    expect(within(box).getByText('$160,000')).toBeInTheDocument()
    expect(within(box).getByText('$200,000')).toBeInTheDocument()
    expect(within(box).getByText('(as entered)')).toBeInTheDocument()
    expect(within(box).queryByRole('button')).not.toBeInTheDocument()
  })

  it('sits at the top of the budget, above the city picker', () => {
    render(<App />)
    openBudget()
    const position = region('Salary').compareDocumentPosition(region('City'))
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('moving it up changes the salary and every budget figure with it', () => {
    render(<App />)
    openBudget()
    const before = snapshot()
    slide(5000)

    expect(slider()).toHaveValue('5000')
    expect(slider()).toHaveAttribute('aria-valuetext', '$185,000 (+$5,000)')
    expect(within(region('Salary')).getByText('(+$5,000)')).toBeInTheDocument()
    expect(screen.getByText(/Based on a \$185,000 salary, Single, 2026/)).toBeInTheDocument()

    // City cards show the take-home of a $185,000 salary, from the engine.
    expect(cityCard(/New York/)).toHaveTextContent(usd(monthlyTakeHome(185_000, 'nyc')))
    expect(cityCard(/Seattle/)).toHaveTextContent(usd(monthlyTakeHome(185_000, 'seattle')))
    expect(cityCard(/SF|San Francisco|Bay/)).toHaveTextContent(
      usd(monthlyTakeHome(185_000, 'sfBay')),
    )
    expect(monthlyTakeHome(185_000, 'nyc')).toBeGreaterThan(monthlyTakeHome(180_000, 'nyc'))
    expect(snapshot()).not.toEqual(before)

    // The landlord rule works on gross pay: 185,000 ÷ 40.
    expect(within(region('Landlord income check')).getByText('$4,625')).toBeInTheDocument()
  })

  it('moving it down shows the drop with a minus sign', () => {
    render(<App />)
    openBudget()
    slide(-20000)
    expect(slider()).toHaveAttribute('aria-valuetext', '$160,000 (−$20,000)')
    expect(within(region('Salary')).getByText('(−$20,000)')).toBeInTheDocument()
    expect(screen.getByText(/Based on a \$160,000 salary/)).toBeInTheDocument()
    expect(cityCard(/New York/)).toHaveTextContent(usd(monthlyTakeHome(160_000, 'nyc')))
    expect(within(region('Landlord income check')).getByText('$4,000')).toBeInTheDocument()
  })

  it.each([
    [-20000, '160000'],
    [-10000, '170000'],
    [15000, '195000'],
    [20000, '200000'],
  ])('a slider at %i gives the same budget as typing %s', (offset, typed) => {
    const first = render(<App />)
    openBudget()
    slide(offset)
    const slid = snapshot()
    first.unmount()
    setUrl('')

    render(<App />)
    type('Annual gross salary', typed)
    openBudget()
    expect(snapshot()).toEqual(slid)
  })

  it('writes the salary to the Calculator tab', () => {
    render(<App />)
    openBudget()
    slide(10000)
    openCalculator()
    expect(screen.getByLabelText('Annual gross salary')).toHaveValue('190,000')
    const results = screen.getByRole('region', { name: 'Results by location' })
    expect(within(results).getAllByText('$190,000').length).toBeGreaterThan(0)
  })

  it('keeps its window where it is while it moves', () => {
    render(<App />)
    openBudget()
    for (const offset of [20000, -20000, 5000]) {
      slide(offset)
      expect(slider()).toHaveAttribute('min', '-20000')
      expect(slider()).toHaveAttribute('max', '20000')
      const box = region('Salary')
      expect(
        within(box).getByText(/of the \$180,000 typed on the Calculator tab/),
      ).toBeTruthy()
    }
    // At the top stop the readout and the range end are both $200,000.
    slide(20000)
    expect(within(region('Salary')).getAllByText('$200,000')).toHaveLength(2)
    expect(within(region('Salary')).getByText('$160,000')).toBeInTheDocument()
  })

  it('has a button back to the typed salary, shown only when moved', () => {
    render(<App />)
    openBudget()
    const baseline = snapshot()
    slide(15000)
    const back = screen.getByRole('button', { name: 'Back to $180,000' })
    fireEvent.click(back)
    expect(slider()).toHaveValue('0')
    expect(screen.queryByRole('button', { name: /Back to/ })).not.toBeInTheDocument()
    expect(screen.getByText(/Based on a \$180,000 salary/)).toBeInTheDocument()
    expect(snapshot()).toEqual(baseline)
  })

  it('is not re-centred by other calculator fields, the tax year or the tab switch', () => {
    render(<App />)
    openBudget()
    slide(5000)
    openCalculator()
    type('401(k) / 403(b)', '10000')
    fireEvent.change(screen.getByLabelText('Filing status'), {
      target: { value: 'Married Filing Jointly' },
    })
    type('Annual cash bonus', '15000')
    fireEvent.click(screen.getByRole('radio', { name: '2027' }))
    openBudget()
    expect(slider()).toHaveValue('5000')
    expect(slider()).toHaveAttribute('aria-valuetext', '$185,000 (+$5,000)')
    expect(screen.getByRole('button', { name: 'Back to $180,000' })).toBeInTheDocument()
  })

  it('is re-centred by typing a new salary on the Calculator tab', () => {
    render(<App />)
    openBudget()
    slide(5000)
    openCalculator()
    type('Annual gross salary', '250000')
    openBudget()
    expect(slider()).toHaveValue('0')
    expect(slider()).toHaveAttribute('aria-valuetext', '$250,000 (as entered)')
    const box = region('Salary')
    expect(within(box).getByText('$230,000')).toBeInTheDocument()
    expect(within(box).getByText('$270,000')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Back to/ })).not.toBeInTheDocument()

    slide(-5000)
    expect(screen.getByText(/Based on a \$245,000 salary/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back to $250,000' })).toBeInTheDocument()
  })

  it('runs from $80,000 to $120,000 for a $100,000 salary', () => {
    render(<App />)
    type('Annual gross salary', '100000')
    openBudget()
    const box = region('Salary')
    expect(within(box).getByText('$80,000')).toBeInTheDocument()
    expect(within(box).getByText('$120,000')).toBeInTheDocument()
    slide(-20000)
    expect(screen.getByText(/Based on a \$80,000 salary/)).toBeInTheDocument()
    slide(20000)
    expect(screen.getByText(/Based on a \$120,000 salary/)).toBeInTheDocument()
  })

  it('centres on the salary in a shared link', () => {
    setUrl('?g=150000&fs=s&k=24500&hsa=4400#budget')
    render(<App />)
    const box = region('Salary')
    expect(within(box).getByText('$130,000')).toBeInTheDocument()
    expect(within(box).getByText('$170,000')).toBeInTheDocument()
    expect(slider()).toHaveValue('0')
  })

  it('leaves bonus, RSUs and contributions as entered', () => {
    render(<App />)
    type('Annual cash bonus', '20000')
    type('RSUs vesting this year', '30000')
    openBudget()
    slide(20000)
    openCalculator()
    expect(screen.getByLabelText('Annual gross salary')).toHaveValue('200,000')
    expect(screen.getByLabelText('Annual cash bonus')).toHaveValue('20,000')
    expect(screen.getByLabelText('RSUs vesting this year')).toHaveValue('30,000')
    expect(screen.getByLabelText('401(k) / 403(b)')).toHaveValue('24,500')
    expect(screen.getByLabelText('HSA contribution')).toHaveValue('4,400')
  })

  it('keeps the budget choices made on the tab while the salary moves', () => {
    render(<App />)
    openBudget()
    fireEvent.click(cityCard(/Seattle/))
    fireEvent.change(screen.getByLabelText('Share of take-home for housing'), {
      target: { value: '35' },
    })
    slide(10000)
    expect(cityCard(/Seattle/)).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText('Share of take-home for housing')).toHaveValue('35')
    // 35% of Seattle's monthly take-home on $190,000
    const housing = usd(monthlyTakeHome(190_000, 'seattle') * 0.35)
    expect(within(region('Housing budget')).getAllByText(housing).length).toBeGreaterThan(0)
  })

  it('works in buy mode, where the lender test uses gross pay', () => {
    render(<App />)
    openBudget()
    fireEvent.click(
      within(screen.getByRole('radiogroup', { name: 'Rent or buy' })).getByRole('radio', {
        name: 'Buy',
      }),
    )
    const before = region('Lender income check').textContent
    slide(20000)
    expect(region('Lender income check').textContent).not.toEqual(before)
    expect(region('Lender income check')).toHaveTextContent('$200,000')
  })

  it('does not remember the moved salary after a reload', () => {
    const first = render(<App />)
    openBudget()
    slide(20000)
    first.unmount()

    render(<App />) // the address still ends in #budget
    expect(screen.getByText(/Based on a \$180,000 salary/)).toBeInTheDocument()
    expect(slider()).toHaveValue('0')
  })
})

describe('Budget tab housing row', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('stretches the income-check box to the height of the housing box', () => {
    render(<App />)
    openBudget()
    const row = screen.getByTestId('housing-row')
    expect(row).toHaveClass('items-stretch')
    expect(row).not.toHaveClass('items-start')
    expect(Array.from(row.children)).toEqual([
      region('Housing budget'),
      region('Landlord income check'),
    ])

    fireEvent.click(
      within(screen.getByRole('radiogroup', { name: 'Rent or buy' })).getByRole('radio', {
        name: 'Buy',
      }),
    )
    expect(Array.from(screen.getByTestId('housing-row').children)).toEqual([
      region('Housing budget'),
      region('Lender income check'),
    ])
  })
})
