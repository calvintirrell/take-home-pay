import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import App from '../App'
import { sharedParamsOf } from '../lib/address'

// End-to-end checks of the tax-year switch through App: header, hints, rate
// editor, notes, results, share link, and what survives a reload.

const setUrl = (search: string) =>
  window.history.replaceState({}, '', `/take-home-pay/${search}`)

function resultsTable() {
  const region = screen.getByRole('region', { name: 'Results by location' })
  return within(region).getByRole('table')
}

function rowCells(rowLabel: string): string[] {
  const row = within(resultsTable()).getByText(rowLabel).closest('tr')!
  return within(row)
    .getAllByRole('cell')
    .map((c) => c.textContent ?? '')
}

const yearButton = (year: number) => screen.getByRole('radio', { name: String(year) })
const pickYear = (year: number) => fireEvent.click(yearButton(year))

function openAllDetails() {
  document.querySelectorAll('details').forEach((d) => (d.open = true))
}

describe('tax year switch (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('starts on 2026 with both years offered', () => {
    render(<App />)
    const group = screen.getByRole('radiogroup', { name: 'Tax year' })
    expect(within(group).getAllByRole('radio')).toHaveLength(2)
    expect(yearButton(2026)).toHaveAttribute('aria-checked', 'true')
    expect(yearButton(2027)).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText('2026 Tax Model')).toBeInTheDocument()
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$98,972',
      '$110,172',
      '$100,013',
    ])
  })

  it('switching to 2027 recalculates every location with the 2027 tables', () => {
    render(<App />)
    pickYear(2027)
    expect(yearButton(2027)).toHaveAttribute('aria-checked', 'true')
    expect(yearButton(2026)).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText('2027 Tax Model')).toBeInTheDocument()
    // Oracle values for the default inputs under 2027 rates.
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$99,423',
      '$110,456',
      '$100,435',
    ])
    expect(rowCells('Federal income tax')).toEqual(['$24,639', '$24,639', '$24,639'])
    expect(rowCells('Subtotal taxes')).toEqual(['$51,677', '$40,644', '$50,665'])
    expect(rowCells('State disability (CA SDI)')).toEqual(['—', '—', '$2,520'])
    expect(rowCells('WA Paid Family & Medical Leave')).toEqual(['—', '$1,527', '—'])
    expect(rowCells('NY Paid Family Leave')).toEqual(['$452', '—', '—'])
  })

  it('switching back to 2026 restores the 2026 numbers exactly', () => {
    render(<App />)
    const before = rowCells('Subtotal taxes')
    pickYear(2027)
    expect(rowCells('Subtotal taxes')).not.toEqual(before)
    pickYear(2026)
    expect(rowCells('Subtotal taxes')).toEqual(before)
    expect(screen.getByText('2026 Tax Model')).toBeInTheDocument()
  })

  it('keeps the inputs the user typed when the year changes', () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText('Annual gross salary'), {
      target: { value: '250000' },
    })
    pickYear(2027)
    expect(screen.getByLabelText('Annual gross salary')).toHaveValue('250,000')
    expect(rowCells('Gross salary (pre-tax)')).toEqual(['$250,000', '$250,000', '$250,000'])
  })

  it('shows the selected year’s contribution limits beside the inputs', () => {
    render(<App />)
    const inputs = screen.getByRole('region', { name: 'Inputs' })
    expect(within(inputs).getByText('2026 max $24,500 (+$8,000 if 50+)')).toBeInTheDocument()
    expect(
      within(inputs).getByText('2026 max $4,400 self / $8,750 family'),
    ).toBeInTheDocument()
    expect(within(inputs).getByText('2026 max $3,400')).toBeInTheDocument()
    expect(within(inputs).getByText('e.g. transit up to $340/mo')).toBeInTheDocument()

    pickYear(2027)
    expect(within(inputs).getByText('2027 max $25,500 (+$8,500 if 50+)')).toBeInTheDocument()
    expect(
      within(inputs).getByText('2027 max $4,500 self / $9,000 family'),
    ).toBeInTheDocument()
    expect(within(inputs).getByText('2027 max $3,500')).toBeInTheDocument()
    expect(within(inputs).getByText('2027 max $7,500 ($3,750 if MFS)')).toBeInTheDocument()
    expect(within(inputs).getByText('e.g. transit up to $350/mo')).toBeInTheDocument()
    expect(within(inputs).queryByText(/2026 max/)).not.toBeInTheDocument()
  })

  it('the rate editor shows and resets the selected year’s table', () => {
    render(<App />)
    pickYear(2027)
    expect(screen.getByText('Rate tables · 2027')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset to 2027 defaults' })).toBeDisabled()
    openAllDetails()
    expect(screen.getByLabelText('Federal standard deduction (single)')).toHaveValue('16600')
    expect(screen.getByLabelText('Social Security wage base')).toHaveValue('192300')
    expect(screen.getByLabelText('CA SDI rate (uncapped)')).toHaveValue('1.4')
    expect(screen.getByLabelText('WA PFML employee rate')).toHaveValue('0.8484')
    expect(screen.getByLabelText('NY Paid Family Leave annual cap')).toHaveValue('451.81')
    expect(screen.getByLabelText('New York State bracket 1 rate')).toHaveValue('3.8')

    pickYear(2026)
    expect(screen.getByText('Rate tables · 2026')).toBeInTheDocument()
    expect(screen.getByLabelText('Federal standard deduction (single)')).toHaveValue('16100')
    expect(screen.getByLabelText('Social Security wage base')).toHaveValue('184500')
  })

  it('editing 2027 rates leaves 2026 untouched, and reset only clears 2027', () => {
    render(<App />)
    const original2026 = rowCells('Federal income tax')
    pickYear(2027)
    const original2027 = rowCells('Federal income tax')
    openAllDetails()

    const rate = screen.getByLabelText('Federal income tax bracket 4 rate')
    fireEvent.change(rate, { target: { value: '30' } })
    fireEvent.blur(rate)
    expect(rowCells('Federal income tax')).not.toEqual(original2027)
    expect(screen.getByText('edited')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('thp.rates.2027.v1')!).federal[3].rate).toBe(0.3)
    expect(JSON.parse(localStorage.getItem('thp.rates.v1')!).federal[3].rate).toBe(0.24)

    pickYear(2026)
    expect(screen.queryByText('edited')).not.toBeInTheDocument()
    expect(rowCells('Federal income tax')).toEqual(original2026)

    pickYear(2027)
    expect(screen.getByText('edited')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reset to 2027 defaults' }))
    expect(screen.queryByText('edited')).not.toBeInTheDocument()
    expect(rowCells('Federal income tax')).toEqual(original2027)
  })

  it('the notes quote the selected year’s rates and sources', () => {
    render(<App />)
    const notes = screen.getByRole('region', { name: 'Notes and assumptions' })
    expect(
      within(notes).getByText(
        /CA SDI \(1\.3%\), WA Cares \(0\.58%\), and WA PFML \(0\.807%\)/,
      ),
    ).toBeInTheDocument()
    expect(within(notes).getByText(/Rev\. Proc\. 2025-32/)).toBeInTheDocument()
    expect(within(notes).getByText(/between \$81k–\$91k/)).toBeInTheDocument()

    pickYear(2027)
    expect(within(notes).getByText(/Computes 2027 federal, state, local/)).toBeInTheDocument()
    expect(
      within(notes).getByText(
        /CA SDI \(1\.4%\), WA Cares \(0\.58%\), and WA PFML \(0\.8484%\)/,
      ),
    ).toBeInTheDocument()
    expect(
      within(notes).getByText(/approximated \(0\.452% of wages, capped\)/),
    ).toBeInTheDocument()
    expect(within(notes).getByText(/Rev\. Proc\. 2026-35/)).toBeInTheDocument()
    expect(within(notes).getByText(/between \$83k–\$93k/)).toBeInTheDocument()
    expect(
      within(notes).getByText(/does not publish tax-year-2027 values until autumn 2027/),
    ).toBeInTheDocument()
    expect(within(notes).queryByText(/Rev\. Proc\. 2025-32/)).not.toBeInTheDocument()
  })

  it('remembers the chosen year across a reload', () => {
    const first = render(<App />)
    pickYear(2027)
    first.unmount()

    render(<App />)
    expect(yearButton(2027)).toHaveAttribute('aria-checked', 'true')
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$99,423',
      '$110,456',
      '$100,435',
    ])
  })

  it('opens a shared 2027 link on 2027 with its inputs', () => {
    setUrl('?y=2027&g=260000&fs=m&k=25500&hsa=9000&fsa=3500&dc=7500&ira=0&o=0')
    render(<App />)
    expect(yearButton(2027)).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText('Filing status')).toHaveValue('Married Filing Jointly')
    // Oracle: $260k MFJ with family contributions, 2027.
    expect(rowCells('Subtotal taxes')).toEqual(['$62,660', '$47,511', '$60,019'])
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$151,840',
      '$166,989',
      '$154,481',
    ])
  })

  it('opens a link made before the year switch on 2026, even if 2027 was last used', () => {
    localStorage.setItem('thp.taxYear', '2027')
    setUrl('?g=180000&fs=s&k=24500&hsa=4400&fsa=0&dc=0&ira=0&o=0')
    render(<App />)
    expect(yearButton(2026)).toHaveAttribute('aria-checked', 'true')
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$98,972',
      '$110,172',
      '$100,013',
    ])
  })

  it('puts the selected year in the copied share link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    try {
      render(<App />)
      fireEvent.click(screen.getByRole('button', { name: /copy shareable link/i }))
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
      expect(sharedParamsOf(writeText.mock.calls[0][0]).get('y')).toBe('2026')

      pickYear(2027)
      fireEvent.click(screen.getByRole('button', { name: /link copied|copy shareable link/i }))
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2))
      const url = { searchParams: sharedParamsOf(writeText.mock.calls[1][0]) }
      expect(url.searchParams.get('y')).toBe('2027')
      expect(url.searchParams.get('g')).toBe('180000')
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('the per-paycheck card follows the year', () => {
    render(<App />)
    const card = screen.getByRole('region', { name: 'Take-home per paycheck' })
    expect(within(card).getByText('$3,807')).toBeInTheDocument() // 98,972.22 / 26
    pickYear(2027)
    expect(within(card).getByText('$3,824')).toBeInTheDocument() // 99,422.51 / 26
  })
})
