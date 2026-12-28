import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import App from '../App'

// Where things sit on the Calculator tab. jsdom does no layout, so these read
// the page order and which box holds which: the per-paycheck bar comes first,
// across both columns, then the inputs (left) and the results (right).

const setUrl = (rest: string) => window.history.replaceState({}, '', `/take-home-pay/${rest}`)

const region = (name: string) => screen.getByRole('region', { name })
const bar = () => region('Take-home per paycheck')

/** True when `a` comes before `b` in the page. */
const isBefore = (a: Element, b: Element) =>
  (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0

describe('Calculator layout: the per-paycheck bar', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('sits under the Calculator / Budget picker and above both columns', () => {
    render(<App />)
    const picker = screen.getByRole('tablist', { name: 'View' })
    expect(isBefore(picker, bar())).toBe(true)
    expect(isBefore(bar(), region('Inputs'))).toBe(true)
    expect(isBefore(bar(), region('Results by location'))).toBe(true)
  })

  it('is outside the two columns, so it spans both', () => {
    render(<App />)
    const columns = screen.getByRole('main')
    expect(columns).toContainElement(region('Inputs'))
    expect(columns).toContainElement(region('Results by location'))
    expect(columns).not.toContainElement(bar())
  })

  it('appears once, with its title, the pay schedule and the three cities in order', () => {
    render(<App />)
    expect(screen.getAllByRole('region', { name: 'Take-home per paycheck' })).toHaveLength(1)
    expect(
      within(bar()).getByRole('heading', { name: 'Cash per paycheck', level: 2 }),
    ).toBeInTheDocument()
    expect(within(bar()).getByLabelText('Pay frequency')).toHaveValue('26')
    expect(
      within(bar())
        .getAllByRole('term')
        .map((t) => t.textContent),
    ).toEqual(['New York City', 'Seattle (WA)', 'SF Bay Area (CA)'])
    expect(
      within(bar())
        .getAllByRole('definition')
        .map((d) => d.textContent),
    ).toEqual(['$3,807', '$4,237', '$3,847'])
  })

  it('still follows the inputs below it', () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText('Annual gross salary'), {
      target: { value: '200000' },
    })
    const figures = within(bar())
      .getAllByRole('definition')
      .map((d) => d.textContent)
    expect(figures).not.toEqual(['$3,807', '$4,237', '$3,847'])
    expect(figures).toHaveLength(3)
  })

  it('keeps its small print: the estimate note always, the others when they apply', () => {
    render(<App />)
    expect(within(bar()).getByText(/A rough per-check estimate/)).toBeInTheDocument()
    expect(within(bar()).queryByText(/insurance premiums from each/)).toBeNull()
    expect(within(bar()).queryByText(/Salary only/)).toBeNull()

    fireEvent.change(screen.getByLabelText('Medical premium'), { target: { value: '45' } })
    expect(
      within(bar()).getByText(/After \$45\.00 of insurance premiums from each\s+check\./),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Annual cash bonus'), { target: { value: '10000' } })
    expect(within(bar()).getByText(/Salary only/)).toBeInTheDocument()
  })

  it('is on the Calculator tab only', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('tab', { name: 'Budget' }))
    expect(screen.queryByRole('region', { name: 'Take-home per paycheck' })).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Calculator' }))
    expect(bar()).toBeInTheDocument()
  })
})
