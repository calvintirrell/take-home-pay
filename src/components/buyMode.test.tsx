import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import App from '../App'
import { DEFAULT_BUDGET } from '../engine/budget'
import { DEFAULT_MORTGAGE } from '../engine/mortgage'
import { sanitizeBudget } from '../state/useBudget'

// Buy mode on the Budget tab, end to end.

const setUrl = (rest: string) => window.history.replaceState({}, '', `/take-home-pay/${rest}`)
const tab = (name: string) => screen.getByRole('tab', { name })
const region = (name: string) => screen.getByRole('region', { name })
const mode = (name: 'Rent' | 'Buy') =>
  within(screen.getByRole('radiogroup', { name: 'Rent or buy' })).getByRole('radio', { name })

function budgetCells(rowLabel: string): string[] {
  const table = within(region('Budget by period')).getByRole('table')
  const row = within(table).getByText(rowLabel).closest('tr')!
  return within(row)
    .getAllByRole('cell')
    .map((c) => c.textContent ?? '')
}

/** Money fields update as you type. */
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

/** Percentage fields commit when you leave them. */
function commit(label: string, value: string) {
  const el = screen.getByLabelText(label)
  fireEvent.change(el, { target: { value } })
  fireEvent.blur(el)
}

/** A $600,000 home, 20% down, 6.5% over 30 years, 1.2% tax, $1,800 insurance, $300 dues. */
function enterHome() {
  type('Home price', '600000')
  commit('Interest rate', '6.5')
  commit('Property tax rate', '1.2')
  type('Home insurance per year', '1800')
  type('HOA or maintenance per month', '300')
}

const cost = (label: string) =>
  within(screen.getByRole('group', { name: 'This home each month' })).getByText(label)
    .nextElementSibling

function openBuy() {
  render(<App />)
  fireEvent.click(tab('Budget'))
  fireEvent.click(mode('Buy'))
}

describe('buy mode (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('renting is the default; switching to buy swaps the landlord check for the lender check', () => {
    render(<App />)
    fireEvent.click(tab('Budget'))
    expect(mode('Rent')).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByRole('region', { name: 'Buying a home' })).not.toBeInTheDocument()
    expect(region('Landlord income check')).toBeInTheDocument()

    fireEvent.click(mode('Buy'))
    expect(mode('Buy')).toHaveAttribute('aria-checked', 'true')
    expect(region('Buying a home')).toBeInTheDocument()
    expect(region('Lender income check')).toBeInTheDocument()
    expect(
      screen.queryByRole('region', { name: 'Landlord income check' }),
    ).not.toBeInTheDocument()

    fireEvent.click(mode('Rent'))
    expect(region('Landlord income check')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Buying a home' })).not.toBeInTheDocument()
  })

  it('starts with 20% down, a 30-year term, and prompts for the rest', () => {
    openBuy()
    expect(screen.getByLabelText('Home price')).toHaveValue('')
    expect(screen.getByLabelText('Down payment')).toHaveValue('20')
    expect(screen.getByLabelText('Interest rate')).toHaveValue('')
    expect(screen.getByLabelText('Loan term')).toHaveValue('30')
    expect(
      screen.getByText('Enter an interest rate to see the price your budget supports.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Enter a home price to see what it costs each month.'),
    ).toBeInTheDocument()
    // Until a price is entered the budget still runs on the 30% target.
    expect(budgetCells('Housing (rent or payment)')).toEqual(['$2,474', '$14,846', '$29,692'])
  })

  it('shows the price the housing target supports once a rate is entered', () => {
    openBuy()
    commit('Interest rate', '6.5')
    const buys = screen.getByRole('group', { name: 'What your budget buys' })
    // Nothing but the loan: 2,474.31 ÷ (0.8 × 0.0063207 per dollar) ≈ $489,327.
    expect(within(buys).getByText(/^\$489,32\d$/)).toBeInTheDocument()
    expect(
      within(buys).getByText(
        /equals your \$2,474 target \(30% of take-home\), with \$97,86\d down/,
      ),
    ).toBeInTheDocument()

    commit('Property tax rate', '1.2')
    type('Home insurance per year', '1800')
    type('HOA or maintenance per month', '300')
    // Tax, insurance and dues take a share: (2,474.31 − 450) ÷ 0.0060565 ≈ $334,234.
    expect(within(buys).getByText(/^\$334,2\d\d$/)).toBeInTheDocument()
  })

  it('breaks down a $600,000 home and uses its cost as the housing line', () => {
    openBuy()
    enterHome()
    expect(screen.getByLabelText('Home price')).toHaveValue('600,000')
    expect(cost('Loan payment (principal + interest)')).toHaveTextContent('$3,034')
    expect(cost('Property tax')).toHaveTextContent('$600')
    expect(cost('Home insurance')).toHaveTextContent('$150')
    expect(cost('HOA or maintenance')).toHaveTextContent('$300')
    expect(cost('Mortgage insurance')).toHaveTextContent('$0')
    expect(cost('Total monthly cost')).toHaveTextContent('$4,084')
    expect(cost('Down payment (cash up front)')).toHaveTextContent('$120,000')
    expect(screen.getByText(/\$1,610 a month over your \$2,474 target\./)).toBeInTheDocument()

    expect(budgetCells('Housing (rent or payment)')).toEqual(['$4,084', '$24,504', '$49,007'])
    // The target slider and the city comparison stay on the 30% target.
    expect(screen.getByLabelText('Share of take-home for housing')).toHaveValue('30')
    expect(
      within(screen.getByRole('radiogroup', { name: 'City to budget for' })).getByRole(
        'radio',
        {
          name: /New York City/,
        },
      ),
    ).toHaveTextContent('Housing at 30%: $2,474')
    expect(budgetCells('Left over')).toEqual(['$4,164', '$24,983', '$49,965'])
    expect(
      within(region('Housing budget')).getByText('50% of take-home · 27% of gross pay'),
    ).toBeInTheDocument()
  })

  it('applies the 28/36 test, including other debt', () => {
    openBuy()
    enterHome()
    const lender = region('Lender income check')
    expect(within(lender).getByText('$4,200')).toBeInTheDocument() // 28% of 15,000
    expect(within(lender).getByRole('status')).toHaveTextContent(
      'Your $4,084 housing cost is 27% of gross income, 27% with other debt: inside both limits.',
    )

    type('Debt payments', '1500')
    expect(within(lender).getByText('$3,900')).toBeInTheDocument() // 36% of 15,000 − 1,500
    expect(within(lender).getByRole('status')).toHaveTextContent(
      'Your $4,084 housing cost is 27% of gross income, 37% with other debt: over the 36% limit.',
    )
  })

  it('a smaller down payment adds mortgage insurance and can fail the 28% limit', () => {
    openBuy()
    enterHome()
    commit('Down payment', '10')
    commit('Mortgage insurance rate', '0.5')
    expect(cost('Loan payment (principal + interest)')).toHaveTextContent('$3,413')
    expect(cost('Mortgage insurance')).toHaveTextContent('$225')
    expect(cost('Total monthly cost')).toHaveTextContent('$4,688')
    expect(cost('Down payment (cash up front)')).toHaveTextContent('$60,000')
    expect(within(region('Lender income check')).getByRole('status')).toHaveTextContent(
      /31% of gross income, 31% with other debt: over the 28% limit\./,
    )
  })

  it('a shorter term raises the payment', () => {
    openBuy()
    enterHome()
    fireEvent.change(screen.getByLabelText('Loan term'), { target: { value: '15' } })
    // 480,000 at 6.5% over 15 years
    expect(cost('Loan payment (principal + interest)')).toHaveTextContent('$4,181')
  })

  it('sends the home to the calculator’s itemized deductions', () => {
    openBuy()
    enterHome()
    expect(
      screen.getByText(/\$31,042 of first-year mortgage interest and \$7,200 of property tax/),
    ).toBeInTheDocument()
    const before = budgetCells('Take-home pay')

    fireEvent.click(
      screen.getByRole('button', { name: 'Use this home in itemized deductions' }),
    )
    // Itemizing lowers tax, so the take-home the budget runs on goes up.
    expect(budgetCells('Take-home pay')).not.toEqual(before)

    fireEvent.click(tab('Calculator'))
    expect(screen.getByLabelText('Itemize deductions')).toBeChecked()
    expect(screen.getByLabelText('Mortgage interest')).toHaveValue('31,042')
    expect(screen.getByLabelText('Property tax')).toHaveValue('7,200')
  })

  it('going back to rent returns the housing line to the target', () => {
    openBuy()
    enterHome()
    fireEvent.click(mode('Rent'))
    expect(budgetCells('Housing (rent or payment)')).toEqual(['$2,474', '$14,846', '$29,692'])
    // The home is kept for next time.
    fireEvent.click(mode('Buy'))
    expect(screen.getByLabelText('Home price')).toHaveValue('600,000')
    expect(cost('Total monthly cost')).toHaveTextContent('$4,084')
  })

  it('remembers buy mode and the home across a reload', () => {
    const first = render(<App />)
    fireEvent.click(tab('Budget'))
    fireEvent.click(mode('Buy'))
    enterHome()
    first.unmount()

    setUrl('#budget')
    render(<App />)
    expect(mode('Buy')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText('Home price')).toHaveValue('600,000')
    expect(screen.getByLabelText('Property tax rate')).toHaveValue('1.2')
    expect(cost('Total monthly cost')).toHaveTextContent('$4,084')
  })

  it('opens on a home saved earlier', () => {
    localStorage.setItem(
      'thp.budget.v1',
      JSON.stringify({
        ...DEFAULT_BUDGET,
        mode: 'buy',
        mortgage: {
          ...DEFAULT_MORTGAGE,
          homePrice: 600000,
          ratePct: 6.5,
          propertyTaxRatePct: 1.2,
          insuranceAnnual: 1800,
          hoaMonthly: 300,
        },
      }),
    )
    setUrl('#budget')
    render(<App />)
    expect(mode('Buy')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText('Interest rate')).toHaveValue('6.5')
    expect(cost('Total monthly cost')).toHaveTextContent('$4,084')
  })
})

describe('sanitizeBudget — buy mode fields', () => {
  it('defaults to renting with an empty home', () => {
    expect(sanitizeBudget({}).mode).toBe('rent')
    expect(sanitizeBudget({}).mortgage).toEqual(DEFAULT_MORTGAGE)
    expect(sanitizeBudget({ mode: 'lease' }).mode).toBe('rent')
    expect(sanitizeBudget({ mode: 'buy' }).mode).toBe('buy')
  })

  it('repairs bad mortgage fields and keeps good ones', () => {
    const fixed = sanitizeBudget({
      mode: 'buy',
      mortgage: {
        homePrice: 500000,
        downPaymentPct: 3,
        ratePct: -2,
        termYears: 0,
        hoaMonthly: 'x',
      },
    })
    expect(fixed.mortgage).toEqual({
      ...DEFAULT_MORTGAGE,
      homePrice: 500000,
      downPaymentPct: 1,
      ratePct: 0,
      termYears: 30,
    })
  })
})
