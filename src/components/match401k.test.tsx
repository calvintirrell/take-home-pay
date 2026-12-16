import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import App from '../App'
import { calculate } from '../engine/calc'
import { DEFAULT_INPUTS, DEFAULT_RATES_2026 } from '../engine/defaultRates'
import { usd } from '../lib/format'

// The employer 401(k) match through the whole app: the two inputs, the summary
// under the 401(k) field, the extra result rows, notes and share links.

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

const summary = () => screen.getByRole('group', { name: '401(k) summary' })

const MATCH_ROW = 'Employer 401(k) match (on top of your pay)'
const TOTAL_ROW = 'Total value with the employer match'

describe('employer 401(k) match (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('offers the two match fields, empty by default, right under the 401(k) field', () => {
    render(<App />)
    const rate = screen.getByLabelText('Employer match')
    const upTo = screen.getByLabelText('Up to (of salary)')
    expect(rate).toHaveValue('')
    expect(upTo).toHaveValue('')
    const k = screen.getByLabelText('401(k) / 403(b)')
    const hsa = screen.getByLabelText('HSA contribution')
    // Document order: 401(k) → match fields → HSA.
    expect(k.compareDocumentPosition(rate) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(rate.compareDocumentPosition(hsa) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('with no match entered, shows your share of the limit and nothing about an employer', () => {
    render(<App />)
    // Default: $24,500 into the 401(k) against the 2026 limit of $24,500.
    expect(within(summary()).getByText('Your share of the 2026 limit')).toBeInTheDocument()
    expect(within(summary()).getByText('100%')).toBeInTheDocument()
    expect(within(summary()).getByText('You are at the limit.')).toBeInTheDocument()
    expect(within(summary()).queryByText('Who pays into your 401(k)')).toBeNull()
    expect(hasRow(MATCH_ROW)).toBe(false)
    expect(hasRow(TOTAL_ROW)).toBe(false)
  })

  it('shows the room left when you are under the limit', () => {
    render(<App />)
    type('401(k) / 403(b)', '7200')
    expect(within(summary()).getByText('29%')).toBeInTheDocument() // 7,200 ÷ 24,500
    expect(within(summary()).getByText('Room for $17,300 more this year.')).toBeInTheDocument()
    expect(
      within(summary()).getByRole('img', {
        name: 'You contribute $7,200 of the $24,500 limit, 29%',
      }),
    ).toBeInTheDocument()
  })

  it('hides the summary when nothing goes into the 401(k) and no match is entered', () => {
    render(<App />)
    type('401(k) / 403(b)', '')
    expect(screen.queryByRole('group', { name: '401(k) summary' })).toBeNull()
  })

  it('50% of the first 6%: shows who pays in and adds the rows to the results', () => {
    render(<App />)
    type('Employer match', '50')
    type('Up to (of salary)', '6')
    // $180,000 × 6% = $10,800 matched at 50% = $5,400; you put in $24,500.
    const s = summary()
    expect(within(s).getByText('Who pays into your 401(k)')).toBeInTheDocument()
    expect(within(s).getByText('$5,400')).toBeInTheDocument()
    expect(within(s).getByText('$29,900')).toBeInTheDocument()
    expect(within(s).getByText('82%')).toBeInTheDocument() // 24,500 ÷ 29,900
    expect(within(s).getByText('18%')).toBeInTheDocument()
    expect(
      within(s).getByRole('img', { name: 'Of $29,900 going in: you 82%, employer 18%' }),
    ).toBeInTheDocument()
    expect(within(s).getByTestId('match-status')).toHaveTextContent(
      'You collect the full $5,400 match. Contributions above $10,800 a year are not matched.',
    )

    expect(rowCells(MATCH_ROW)).toEqual(['$5,400', '$5,400', '$5,400'])
    const r = calculate(DEFAULT_INPUTS, DEFAULT_RATES_2026)
    expect(rowCells(TOTAL_ROW)).toEqual([
      usd(r.nyc.totalValueRetained + 5400),
      usd(r.seattle.totalValueRetained + 5400),
      usd(r.sfBay.totalValueRetained + 5400),
    ])
    expect(rowCells(TOTAL_ROW)).toEqual(['$133,272', '$144,472', '$134,313'])
  })

  it('the match changes no tax or take-home figure', () => {
    render(<App />)
    const before = {
      cash: rowCells('Cash take-home (spendable now)'),
      taxes: rowCells('Subtotal taxes'),
      retained: rowCells('Total value retained (cash + accounts)'),
    }
    type('Employer match', '100')
    type('Up to (of salary)', '5')
    expect(rowCells('Cash take-home (spendable now)')).toEqual(before.cash)
    expect(rowCells('Subtotal taxes')).toEqual(before.taxes)
    expect(rowCells('Total value retained (cash + accounts)')).toEqual(before.retained)
  })

  it('says how much more to put in when part of the match is unclaimed', () => {
    render(<App />)
    type('Employer match', '50')
    type('Up to (of salary)', '6')
    type('401(k) / 403(b)', '5400') // 3% of $180,000
    expect(within(summary()).getByTestId('match-status')).toHaveTextContent(
      'Put in $5,400 more a year to collect the full match: $2,700 of employer money is going unclaimed.',
    )
    expect(rowCells(MATCH_ROW)).toEqual(['$2,700', '$2,700', '$2,700'])
  })

  it('with a match entered but no contribution, shows what the match would be worth', () => {
    render(<App />)
    type('Employer match', '50')
    type('Up to (of salary)', '6')
    type('401(k) / 403(b)', '')
    expect(within(summary()).getByTestId('match-status')).toHaveTextContent(
      'Put in $10,800 more a year to collect the full match: $5,400 of employer money is going unclaimed.',
    )
    expect(hasRow(MATCH_ROW)).toBe(false) // nothing is added, so no row
  })

  it('needs both numbers before it shows a match', () => {
    render(<App />)
    type('Employer match', '50')
    expect(within(summary()).queryByText('Who pays into your 401(k)')).toBeNull()
    expect(hasRow(MATCH_ROW)).toBe(false)
  })

  it('accepts a fractional percentage and keeps a half-typed number on screen', () => {
    render(<App />)
    type('Employer match', '100')
    const upTo = screen.getByLabelText('Up to (of salary)') as HTMLInputElement
    fireEvent.change(upTo, { target: { value: '4.' } })
    expect(upTo.value).toBe('4.')
    expect(rowCells(MATCH_ROW)).toEqual(['$7,200', '$7,200', '$7,200']) // 4% of 180,000
    fireEvent.change(upTo, { target: { value: '4.5' } })
    expect(rowCells(MATCH_ROW)).toEqual(['$8,100', '$8,100', '$8,100']) // 4.5% of 180,000
    fireEvent.blur(upTo)
    expect(upTo.value).toBe('4.5')
  })

  it('caps "up to" at 100% of salary', () => {
    render(<App />)
    const upTo = screen.getByLabelText('Up to (of salary)') as HTMLInputElement
    fireEvent.change(upTo, { target: { value: '250' } })
    fireEvent.blur(upTo)
    expect(upTo.value).toBe('100')
  })

  it('warns when the contribution is over the limit', () => {
    render(<App />)
    type('401(k) / 403(b)', '30000')
    expect(within(summary()).getByRole('alert')).toHaveTextContent(
      'Over the limit by $5,500 (unless you are 50 or older).',
    )
  })

  it('follows the tax year: 2027 uses the $25,500 limit', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('radio', { name: '2027' }))
    expect(within(summary()).getByText('Your share of the 2027 limit')).toBeInTheDocument()
    expect(within(summary()).getByText('96%')).toBeInTheDocument() // 24,500 ÷ 25,500
    expect(within(summary()).getByText('Room for $1,000 more this year.')).toBeInTheDocument()
  })

  it('follows the salary', () => {
    render(<App />)
    type('Employer match', '50')
    type('Up to (of salary)', '6')
    type('Annual gross salary', '120000')
    expect(rowCells(MATCH_ROW)).toEqual(['$3,600', '$3,600', '$3,600'])
  })

  it('shows the match rows on the phone cards too', () => {
    render(<App />)
    type('Employer match', '50')
    type('Up to (of salary)', '6')
    // One in the desktop table plus one per location card.
    expect(screen.getAllByText(MATCH_ROW)).toHaveLength(4)
    expect(screen.getAllByText(TOTAL_ROW)).toHaveLength(4)
  })

  it('opens a shared link with its match', () => {
    setUrl('?g=120000&fs=s&k=7200&hsa=0&mr=50&mu=6')
    render(<App />)
    expect(screen.getByLabelText('Employer match')).toHaveValue('50')
    expect(screen.getByLabelText('Up to (of salary)')).toHaveValue('6')
    expect(rowCells(MATCH_ROW)).toEqual(['$3,600', '$3,600', '$3,600'])
    expect(within(summary()).getByText('$10,800')).toBeInTheDocument()
  })

  it('a link made before the match existed opens with none', () => {
    setUrl('?g=120000&fs=s&k=7200&hsa=0')
    render(<App />)
    expect(screen.getByLabelText('Employer match')).toHaveValue('')
    expect(hasRow(MATCH_ROW)).toBe(false)
  })

  it('explains the match in the notes', () => {
    render(<App />)
    document.querySelectorAll('details').forEach((d) => (d.open = true))
    const notes = screen.getByRole('region', { name: 'Notes and assumptions' })
    expect(
      within(notes).getByText(/employer 401\(k\) match is the employer’s money/i),
    ).toBeInTheDocument()
  })
})
