import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import App from '../App'
import { sharedParamsOf } from '../lib/address'

// Bonus & RSU income through the whole app: inputs, the extra result rows, the
// per-paycheck card, the rate editor, notes and share links.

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

const hasRow = (rowLabel: string) => within(resultsTable()).queryByText(rowLabel) !== null

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

function openAllDetails() {
  document.querySelectorAll('details').forEach((d) => (d.open = true))
}

const SUPPLEMENTAL_ROWS = [
  'Cash bonus',
  'RSUs vesting (value at vest)',
  'Total gross pay (pre-tax)',
  'From regular paychecks',
  'From bonus & RSUs (after tax)',
  'Bonus + RSUs before tax',
  'Tax they add',
  'Kept after tax',
  'Tax rate on this pay',
  'Typical withholding (flat rates)',
  'Owed at filing (− means refund)',
]

describe('bonus & RSU income (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('offers bonus and RSU inputs, empty by default', () => {
    render(<App />)
    const inputs = screen.getByRole('region', { name: 'Inputs' })
    expect(within(inputs).getByText('Bonus & stock')).toBeInTheDocument()
    expect(screen.getByLabelText('Annual cash bonus')).toHaveValue('')
    expect(screen.getByLabelText('RSUs vesting this year')).toHaveValue('')
  })

  it('shows no bonus/RSU rows until some is entered, and the page is unchanged', () => {
    render(<App />)
    for (const label of SUPPLEMENTAL_ROWS) expect(hasRow(label)).toBe(false)
    expect(within(resultsTable()).queryByText('Bonus & RSUs')).not.toBeInTheDocument()
    expect(rowCells('Gross salary (pre-tax)')).toEqual(['$180,000', '$180,000', '$180,000'])
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$98,972',
      '$110,172',
      '$100,013',
    ])
  })

  it('a $20,000 bonus adds the income rows, the split and the detail section', () => {
    render(<App />)
    type('Annual cash bonus', '20000')
    expect(screen.getByLabelText('Annual cash bonus')).toHaveValue('20,000')

    expect(rowCells('Gross salary (pre-tax)')).toEqual(['$180,000', '$180,000', '$180,000'])
    expect(rowCells('Cash bonus')).toEqual(['$20,000', '$20,000', '$20,000'])
    expect(rowCells('RSUs vesting (value at vest)')).toEqual(['—', '—', '—'])
    expect(rowCells('Total gross pay (pre-tax)')).toEqual(['$200,000', '$200,000', '$200,000'])

    // Hand-checked in the engine tests: the bonus adds 7,597 / 5,794.12 / 7,761.80.
    expect(rowCells('Subtotal taxes')).toEqual(['$59,725', '$46,722', '$58,848'])
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$111,375',
      '$124,378',
      '$112,252',
    ])
    expect(rowCells('From regular paychecks')).toEqual(['$98,972', '$110,172', '$100,013'])
    expect(rowCells('From bonus & RSUs (after tax)')).toEqual([
      '$12,403',
      '$14,206',
      '$12,238',
    ])

    expect(within(resultsTable()).getByText('Bonus & RSUs')).toBeInTheDocument()
    expect(rowCells('Bonus + RSUs before tax')).toEqual(['$20,000', '$20,000', '$20,000'])
    expect(rowCells('Tax they add')).toEqual(['$7,597', '$5,794', '$7,762'])
    expect(rowCells('Kept after tax')).toEqual(['$12,403', '$14,206', '$12,238'])
    expect(rowCells('Tax rate on this pay')).toEqual(['38.0%', '29.0%', '38.8%'])
    expect(rowCells('Typical withholding (flat rates)')).toEqual([
      '$8,432',
      '$5,394',
      '$7,548',
    ])
    // NYC over-withheld (refund), Seattle and SF under-withheld (owed).
    expect(rowCells('Owed at filing (− means refund)')).toEqual(['−$835', '$400', '$214'])
  })

  it('RSUs are taxed like the same amount of bonus', () => {
    render(<App />)
    type('Annual cash bonus', '20000')
    const asBonus = rowCells('Subtotal taxes')
    type('Annual cash bonus', '')
    type('RSUs vesting this year', '20000')
    expect(rowCells('Subtotal taxes')).toEqual(asBonus)
    expect(rowCells('Cash bonus')).toEqual(['—', '—', '—'])
    expect(rowCells('RSUs vesting (value at vest)')).toEqual(['$20,000', '$20,000', '$20,000'])
  })

  it('bonus and RSUs add up, and clearing them removes the extra rows again', () => {
    render(<App />)
    type('Annual cash bonus', '20000')
    type('RSUs vesting this year', '40000')
    expect(rowCells('Total gross pay (pre-tax)')).toEqual(['$240,000', '$240,000', '$240,000'])
    expect(rowCells('Bonus + RSUs before tax')).toEqual(['$60,000', '$60,000', '$60,000'])
    // Oracle: 2026, $180k + $60k of supplemental pay.
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$136,964',
      '$153,645',
      '$137,511',
    ])
    expect(rowCells('Owed at filing (− means refund)')).toEqual(['−$2,504', '$1,200', '$642'])

    type('Annual cash bonus', '')
    type('RSUs vesting this year', '')
    for (const label of SUPPLEMENTAL_ROWS) expect(hasRow(label)).toBe(false)
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$98,972',
      '$110,172',
      '$100,013',
    ])
  })

  it('the mobile cards carry the same extra rows', () => {
    render(<App />)
    type('RSUs vesting this year', '60000')
    const region = screen.getByRole('region', { name: 'Results by location' })
    const card = within(region).getByRole('heading', { name: 'Seattle (WA)', level: 3 })
      .parentElement!.parentElement!
    expect(within(card).getByText('Bonus & RSUs')).toBeInTheDocument()
    expect(within(card).getByText('Kept after tax').nextElementSibling).toHaveTextContent(
      '$43,473',
    )
    expect(
      within(card).getByText('Owed at filing (− means refund)').nextElementSibling,
    ).toHaveTextContent('$1,200')
  })

  it('per-paycheck amounts stay on salary alone and say so', () => {
    render(<App />)
    const card = screen.getByRole('region', { name: 'Take-home per paycheck' })
    expect(within(card).getByText('$3,807')).toBeInTheDocument() // 98,972.22 / 26
    expect(within(card).queryByText(/Salary only/)).not.toBeInTheDocument()

    type('RSUs vesting this year', '60000')
    expect(within(card).getByText('$3,807')).toBeInTheDocument()
    expect(within(card).getByText('$4,237')).toBeInTheDocument() // Seattle 110,172 / 26
    expect(
      within(card).getByText(/Salary only — your bonus and RSUs arrive separately/),
    ).toBeInTheDocument()
  })

  it('follows the tax year', () => {
    render(<App />)
    type('Annual cash bonus', '20000')
    type('RSUs vesting this year', '60000')
    type('401(k) / 403(b)', '25500')
    type('HSA contribution', '4500')
    fireEvent.click(screen.getByRole('radio', { name: '2027' }))
    // Oracle: 2027, $180k + $20k bonus + $60k RSUs, Single, 2027 maxes.
    expect(rowCells('Subtotal taxes')).toEqual(['$81,417', '$63,247', '$81,167'])
    expect(rowCells('Tax they add')).toEqual(['$30,117', '$22,875', '$30,867'])
    expect(rowCells('Owed at filing (− means refund)')).toEqual([
      '−$2,944',
      '$2,006',
      '$1,262',
    ])
  })

  it('the withholding rates are editable and only move the withholding rows', () => {
    render(<App />)
    type('Annual cash bonus', '20000')
    const taxBefore = rowCells('Tax they add')
    openAllDetails()
    expect(screen.getByLabelText('Federal bonus/RSU withholding rate')).toHaveValue('22')
    expect(screen.getByLabelText('Federal bonus/RSU rate above threshold')).toHaveValue('37')
    expect(screen.getByLabelText('Federal bonus/RSU high-rate threshold')).toHaveValue(
      '1000000',
    )
    expect(screen.getByLabelText('NY State bonus/RSU withholding rate')).toHaveValue('11.7')
    expect(screen.getByLabelText('NYC bonus/RSU withholding rate')).toHaveValue('4.25')
    expect(screen.getByLabelText('CA bonus/RSU withholding rate')).toHaveValue('10.23')

    const fed = screen.getByLabelText('Federal bonus/RSU withholding rate')
    fireEvent.change(fed, { target: { value: '24' } })
    fireEvent.blur(fed)
    // Seattle: 24% real vs 24% withheld → nothing owed.
    expect(rowCells('Owed at filing (− means refund)')).toEqual(['−$1,235', '$0', '−$186'])
    expect(rowCells('Typical withholding (flat rates)')).toEqual([
      '$8,832',
      '$5,794',
      '$7,948',
    ])
    expect(rowCells('Tax they add')).toEqual(taxBefore)
  })

  it('explains the treatment in the notes', () => {
    render(<App />)
    const notes = screen.getByRole('region', { name: 'Notes and assumptions' })
    expect(
      within(notes).getByText(/A cash bonus and vesting RSUs are ordinary W-2 wages/),
    ).toBeInTheDocument()
    expect(
      within(notes).getByText(
        /federal 22% \(37% above \$1M of such pay\), NY State 11\.7% plus NYC 4\.25%, California 10\.23%/,
      ),
    ).toBeInTheDocument()
  })

  it('opens a shared link with bonus and RSUs', () => {
    setUrl('?y=2026&g=180000&b=20000&rsu=40000&fs=s&k=24500&hsa=4400&fsa=0&dc=0&ira=0&o=0')
    render(<App />)
    expect(screen.getByLabelText('Annual cash bonus')).toHaveValue('20,000')
    expect(screen.getByLabelText('RSUs vesting this year')).toHaveValue('40,000')
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$136,964',
      '$153,645',
      '$137,511',
    ])
  })

  it('a link made before bonus/RSUs existed opens with none', () => {
    setUrl('?g=180000&fs=s&k=24500&hsa=4400&fsa=0&dc=0&ira=0&o=0')
    render(<App />)
    expect(screen.getByLabelText('Annual cash bonus')).toHaveValue('')
    expect(screen.getByLabelText('RSUs vesting this year')).toHaveValue('')
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$98,972',
      '$110,172',
      '$100,013',
    ])
  })

  it('puts bonus and RSUs in the copied share link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    try {
      render(<App />)
      type('Annual cash bonus', '15000')
      type('RSUs vesting this year', '85000')
      fireEvent.click(screen.getByRole('button', { name: /copy shareable link/i }))
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
      const url = { searchParams: sharedParamsOf(writeText.mock.calls[0][0]) }
      expect(url.searchParams.get('b')).toBe('15000')
      expect(url.searchParams.get('rsu')).toBe('85000')
      expect(url.searchParams.get('g')).toBe('180000')
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('the chart’s screen-reader summary reflects the larger total', async () => {
    render(<App />)
    await screen.findByText('Where your money goes', {}, { timeout: 5000 })
    const before = screen.getByText(/Money split by location/).textContent
    type('RSUs vesting this year', '60000')
    const after = screen.getByText(/Money split by location/).textContent
    expect(after).not.toEqual(before)
    expect(after).toContain('$136,964')
  })
})
