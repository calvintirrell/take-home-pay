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

    fireEvent.change(screen.getByLabelText('Annual cash bonus'), {
      target: { value: '10000' },
    })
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

describe('Calculator layout: share link, rate tables and notes', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  const columns = () => screen.getByRole('main')
  const leftColumn = () => columns().children[0] as HTMLElement
  const rightColumn = () => columns().children[1] as HTMLElement
  const shareBox = () =>
    screen.getByRole('button', { name: 'Copy shareable link' }).parentElement as HTMLElement
  const boxes = () => [shareBox(), region('Rate tables'), region('Notes and assumptions')]

  it('the page has two columns: inputs on the left, everything else on the right', () => {
    render(<App />)
    expect(columns().children).toHaveLength(2)
    expect(leftColumn()).toContainElement(region('Inputs'))
    expect(rightColumn()).toContainElement(region('Results by location'))
    expect(rightColumn()).not.toContainElement(region('Inputs'))
  })

  it('all three sit in the right column only', () => {
    render(<App />)
    for (const box of boxes()) {
      expect(rightColumn()).toContainElement(box)
      expect(leftColumn()).not.toContainElement(box)
      // directly in the column's stack, so each takes the column's width
      expect(box.parentElement).toBe(rightColumn())
    }
  })

  it('they come after the results and the chart, in the order share, rates, notes', async () => {
    render(<App />)
    await screen.findByText('Where your money goes', {}, { timeout: 5000 }) // lazy chart
    const order = [
      region('Results by location'),
      region('Breakdown chart'),
      shareBox(),
      region('Rate tables'),
      region('Notes and assumptions'),
    ]
    for (let i = 0; i < order.length - 1; i++) {
      expect(isBefore(order[i], order[i + 1])).toBe(true)
    }
    expect(rightColumn().lastElementChild).toBe(region('Notes and assumptions'))
  })

  it('nothing is left in a full-width block between the columns and the footer', () => {
    render(<App />)
    expect(columns().nextElementSibling).toBe(screen.getByRole('contentinfo'))
  })

  it('the left column is not pinned while the page scrolls', () => {
    render(<App />)
    expect(leftColumn().className).not.toMatch(/sticky/)
  })

  it('the rate tables lay themselves out by their own width, not the screen width', () => {
    render(<App />)
    const rates = region('Rate tables')
    expect(rates.className).toMatch(/@container/)
    document.querySelectorAll('details').forEach((d) => (d.open = true))
    const grids = [...rates.querySelectorAll('.grid')]
    expect(grids).toHaveLength(2) // bracket tables, parameters
    for (const grid of grids) {
      expect(grid.className).toMatch(/@2xl:grid-cols-2/)
      expect(grid.className).not.toMatch(/(^|\s)(sm|md|lg|xl):grid-cols/)
    }
  })

  it('they are on the Calculator tab only', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('tab', { name: 'Budget' }))
    expect(screen.queryByRole('button', { name: 'Copy shareable link' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Rate tables' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Notes and assumptions' })).toBeNull()
  })
})

describe('Calculator layout: the results table header', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('keeps each city name on one line, so long row labels wrap instead', () => {
    // every optional section on, which is when the table is at its tightest
    setUrl('?g=140000&b=15000&mr=50&mu=6&med=45&it=1&pt=9000')
    render(<App />)
    const table = within(region('Results by location')).getByRole('table')
    const cities = within(table)
      .getAllByRole('columnheader')
      .filter((h) => h.textContent !== 'Results by location')
    expect(cities.map((h) => h.textContent)).toEqual([
      'New York City',
      'Seattle (WA)',
      'SF Bay Area (CA)',
    ])
    for (const city of cities) expect(city.className).toMatch(/whitespace-nowrap/)
    // the row labels are free to wrap
    const label = within(table).getByText('Employer 401(k) match (on top of your pay)')
    expect(label.className).not.toMatch(/whitespace-nowrap/)
  })
})

describe('Page header: the four controls in a two-by-two grid', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  const header = () => screen.getByRole('banner')
  const grid = () => within(header()).getByRole('group', { name: 'Page controls' })

  it('holds the tab switch, the theme, the tax year and reset, in that order', () => {
    render(<App />)
    const cells = [...grid().children]
    expect(cells).toHaveLength(4)
    expect(cells[0]).toBe(within(grid()).getByRole('tablist', { name: 'View' }))
    expect(cells[1]).toBe(within(grid()).getByRole('radiogroup', { name: 'Theme' }))
    expect(cells[2]).toBe(within(grid()).getByRole('radiogroup', { name: 'Tax year' }))
    expect(cells[3]).toContainElement(
      within(grid()).getByRole('button', { name: 'Reset to defaults' }),
    )
  })

  it('is two equal columns, so it is two rows of two', () => {
    render(<App />)
    expect(grid().className).toMatch(/(^|\s)grid(\s|$)/)
    expect(grid().className).toMatch(/grid-cols-\[12rem_12rem\]/)
  })

  it('the Calculator / Budget switch lives in the header now, and nowhere else', () => {
    render(<App />)
    expect(screen.getAllByRole('tablist')).toHaveLength(1)
    expect(header()).toContainElement(screen.getByRole('tablist', { name: 'View' }))
    fireEvent.click(within(grid()).getByRole('tab', { name: 'Budget' }))
    expect(screen.getByRole('region', { name: 'Budget by period' })).toBeInTheDocument()
    expect(header()).toContainElement(screen.getByRole('tablist', { name: 'View' }))
    fireEvent.click(within(grid()).getByRole('tab', { name: 'Calculator' }))
    expect(region('Results by location')).toBeInTheDocument()
  })

  it('neither switch has a caption beside it; both are still named for screen readers', () => {
    render(<App />)
    expect(within(header()).queryByText('Theme')).toBeNull()
    expect(within(header()).queryByText('Tax year')).toBeNull()
    const theme = within(header()).getByRole('radiogroup', { name: 'Theme' })
    expect(
      within(theme)
        .getAllByRole('radio')
        .map((r) => r.textContent),
    ).toEqual(['Light', 'Dark'])
    const year = within(header()).getByRole('radiogroup', { name: 'Tax year' })
    expect(
      within(year)
        .getAllByRole('radio')
        .map((r) => r.textContent),
    ).toEqual(['2026', '2027'])
  })

  it('every switch fills its cell, so the two in the left column are the same width', () => {
    render(<App />)
    const [view, theme, year] = [...grid().children]
    for (const control of [view, theme, year]) {
      expect(control.className).toMatch(/(^|\s)flex(\s|$)/)
      expect(control.className).not.toMatch(/inline-flex/)
      for (const button of control.querySelectorAll('button')) {
        expect(button.className).toMatch(/(^|\s)flex-1(\s|$)/)
      }
    }
  })

  it('the Undo link appears inside the reset cell, not as a fifth cell', () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText('Annual gross salary'), {
      target: { value: '200000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }))
    expect(grid().children).toHaveLength(4)
    expect(grid().children[3]).toContainElement(
      screen.getByRole('button', { name: 'Undo reset' }),
    )
  })

  it('the title and the introduction stay in the header beside it', () => {
    render(<App />)
    expect(
      within(header()).getByRole('heading', { name: 'Take-Home Pay Calculator', level: 1 }),
    ).toBeInTheDocument()
    expect(grid()).not.toContainElement(
      within(header()).getByRole('heading', { name: 'Take-Home Pay Calculator' }),
    )
  })
})
