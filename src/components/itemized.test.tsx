import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import App from '../App'
import { sharedParamsOf } from '../lib/address'

// Itemized deductions through the whole app: the switch and its fields, the
// "Deductions" result rows, the rate editor, notes and share links.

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

const itemizeSwitch = () => screen.getByLabelText('Itemize deductions') as HTMLInputElement

function openAllDetails() {
  document.querySelectorAll('details').forEach((d) => (d.open = true))
}

/** The hand-worked example from the engine tests. */
function enterHomeowner() {
  fireEvent.click(itemizeSwitch())
  type('Mortgage interest', '18000')
  type('Property tax', '9000')
  type('Charitable gifts', '3000')
}

const ITEMIZED_FIELDS = [
  'Mortgage interest',
  'Property tax',
  'Charitable gifts',
  'Other itemized deductions',
]

const DEDUCTION_ROWS = [
  'State & local taxes paid (with property tax)',
  'Deductible after the federal cap',
  'Federal itemized total',
  'Federal standard deduction',
  'Federal deduction used',
  'Federal method',
  'State itemized total',
  'State standard deduction',
  'State deduction used',
  'State method',
  'Tax saved by itemizing',
]

describe('itemized deductions (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('is off by default, with the fields and result rows hidden', () => {
    render(<App />)
    expect(itemizeSwitch()).not.toBeChecked()
    expect(itemizeSwitch()).toHaveAccessibleDescription(
      /Off: the standard deduction on every return/,
    )
    for (const label of ITEMIZED_FIELDS)
      expect(screen.queryByLabelText(label)).not.toBeInTheDocument()
    for (const label of DEDUCTION_ROWS) expect(hasRow(label)).toBe(false)
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$98,972',
      '$110,172',
      '$100,013',
    ])
  })

  it('turning it on reveals the four fields and the deduction rows', () => {
    render(<App />)
    fireEvent.click(itemizeSwitch())
    expect(itemizeSwitch()).toBeChecked()
    for (const label of ITEMIZED_FIELDS) expect(screen.getByLabelText(label)).toHaveValue('')
    for (const label of DEDUCTION_ROWS) expect(hasRow(label)).toBe(true)
    expect(
      screen.getByText('State and local income taxes are added for you, for each location.'),
    ).toBeInTheDocument()
  })

  it('with nothing entered the standard deduction still wins and nothing changes', () => {
    render(<App />)
    fireEvent.click(itemizeSwitch())
    expect(rowCells('Federal method')).toEqual(['Standard', 'Standard', 'Standard'])
    expect(rowCells('State method')).toEqual(['Standard', '—', 'Standard'])
    expect(rowCells('Federal deduction used')).toEqual(['$16,100', '$16,100', '$16,100'])
    expect(rowCells('State deduction used')).toEqual(['$8,000', '—', '$5,706'])
    // NYC: 7,874.65 state + 5,421.73 city + 400 PFL. Seattle: 1,452.60 of WA paid leave.
    // SF: 10,315.20 of income tax + 2,340 of SDI.
    expect(rowCells('State & local taxes paid (with property tax)')).toEqual([
      '$13,696',
      '$1,453',
      '$12,655',
    ])
    expect(rowCells('Tax saved by itemizing')).toEqual(['$0', '$0', '$0'])
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$98,972',
      '$110,172',
      '$100,013',
    ])
  })

  it('a homeowner’s deductions flow through every row (hand-worked example)', () => {
    render(<App />)
    enterHomeowner()
    expect(screen.getByLabelText('Mortgage interest')).toHaveValue('18,000')

    expect(rowCells('State & local taxes paid (with property tax)')).toEqual([
      '$21,279',
      '$10,453',
      '$19,396',
    ])
    expect(rowCells('Deductible after the federal cap')).toEqual([
      '$21,279',
      '$10,453',
      '$19,396',
    ])
    expect(rowCells('Federal itemized total')).toEqual(['$41,523', '$30,697', '$39,640'])
    expect(rowCells('Federal standard deduction')).toEqual(['$17,100', '$17,100', '$17,100'])
    expect(rowCells('Federal deduction used')).toEqual(['$41,523', '$30,697', '$39,640'])
    expect(rowCells('Federal method')).toEqual(['Itemized', 'Itemized', 'Itemized'])
    expect(rowCells('State itemized total')).toEqual(['$22,500', '—', '$30,000'])
    expect(rowCells('State standard deduction')).toEqual(['$8,000', '—', '$5,706'])
    expect(rowCells('State deduction used')).toEqual(['$22,500', '—', '$30,000'])
    expect(rowCells('State method')).toEqual(['Itemized', '—', 'Itemized'])

    expect(rowCells('Subtotal taxes')).toEqual(['$44,609', '$37,425', '$43,178'])
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$106,491',
      '$113,675',
      '$107,922',
    ])
    expect(rowCells('Tax saved by itemizing')).toEqual(['$7,519', '$3,503', '$7,909'])
  })

  it('switching it off restores the standard-deduction numbers but keeps what was typed', () => {
    render(<App />)
    enterHomeowner()
    fireEvent.click(itemizeSwitch())
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$98,972',
      '$110,172',
      '$100,013',
    ])
    for (const label of DEDUCTION_ROWS) expect(hasRow(label)).toBe(false)

    fireEvent.click(itemizeSwitch())
    expect(screen.getByLabelText('Mortgage interest')).toHaveValue('18,000')
    expect(screen.getByLabelText('Property tax')).toHaveValue('9,000')
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$106,491',
      '$113,675',
      '$107,922',
    ])
  })

  it('gifts alone: standard federally (with the $1,000 allowance), tax falls by $120', () => {
    render(<App />)
    type('Annual gross salary', '60000')
    type('401(k) / 403(b)', '')
    type('HSA contribution', '')
    const before = rowCells('Federal income tax')
    fireEvent.click(itemizeSwitch())
    type('Charitable gifts', '2500')
    expect(rowCells('Federal method')).toEqual(['Standard', 'Standard', 'Standard'])
    expect(rowCells('Federal deduction used')).toEqual(['$17,100', '$17,100', '$17,100'])
    expect(rowCells('Tax saved by itemizing')).toEqual(['$120', '$120', '$120'])
    expect(rowCells('Federal income tax')).not.toEqual(before)
  })

  it('the federal and state returns can choose differently', () => {
    render(<App />)
    type('Annual gross salary', '90000')
    type('401(k) / 403(b)', '5000')
    type('HSA contribution', '')
    fireEvent.click(screen.getByRole('radio', { name: '2027' }))
    fireEvent.click(itemizeSwitch())
    type('Charitable gifts', '9000')
    // Oracle: 2027 renter with $9k of gifts.
    expect(rowCells('Federal method')).toEqual(['Standard', 'Standard', 'Standard'])
    expect(rowCells('State method')).toEqual(['Itemized', '—', 'Itemized'])
    expect(rowCells('State deduction used')).toEqual(['$9,000', '—', '$9,000'])
    expect(rowCells('Tax saved by itemizing')).toEqual(['$312', '$220', '$508'])
  })

  it('shows the cap biting for a high earner, by location', () => {
    render(<App />)
    type('Annual gross salary', '500000')
    type('401(k) / 403(b)', '')
    type('HSA contribution', '')
    fireEvent.click(itemizeSwitch())
    const paid = rowCells('State & local taxes paid (with property tax)')
    expect(rowCells('Deductible after the federal cap')).toEqual([
      '$40,400',
      paid[1],
      '$40,400',
    ])
    expect(rowCells('Federal method')).toEqual(['Itemized', 'Standard', 'Itemized'])
    expect(rowCells('Federal deduction used')).toEqual(['$40,400', '$16,100', '$40,400'])
  })

  it('the mobile cards carry the deduction rows', () => {
    render(<App />)
    enterHomeowner()
    const region = screen.getByRole('region', { name: 'Results by location' })
    const card = within(region).getByRole('heading', { name: 'New York City', level: 3 })
      .parentElement!.parentElement!
    expect(within(card).getByText('Deductions')).toBeInTheDocument()
    expect(within(card).getByText('Federal method').nextElementSibling).toHaveTextContent(
      'Itemized',
    )
    expect(
      within(card).getByText('Federal deduction used').nextElementSibling,
    ).toHaveTextContent('$41,523')
    expect(
      within(card).getByText('Tax saved by itemizing').nextElementSibling,
    ).toHaveTextContent('$7,519')
  })

  it('the property-tax hint quotes the selected year’s cap', () => {
    render(<App />)
    fireEvent.click(itemizeSwitch())
    expect(
      screen.getByText('Federal: shares the $40,400 state-and-local cap'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: '2027' }))
    expect(
      screen.getByText('Federal: shares the $40,804 state-and-local cap'),
    ).toBeInTheDocument()
  })

  it('the limits are editable in the rate tables', () => {
    render(<App />)
    type('Annual gross salary', '500000')
    fireEvent.click(itemizeSwitch())
    openAllDetails()
    expect(screen.getByLabelText('SALT deduction cap')).toHaveValue('40400')
    expect(screen.getByLabelText('SALT cap phase-down starts at')).toHaveValue('505000')
    expect(
      screen.getByLabelText('Charitable deduction without itemizing (single)'),
    ).toHaveValue('1000')
    expect(screen.getByLabelText('NY itemized cut-back starts at (married)')).toHaveValue(
      '200000',
    )
    expect(screen.getByLabelText('CA itemized limit starts at (single)')).toHaveValue('252203')

    const cap = screen.getByLabelText('SALT deduction cap')
    fireEvent.change(cap, { target: { value: '25000' } })
    fireEvent.blur(cap)
    expect(rowCells('Deductible after the federal cap')[0]).toBe('$25,000')
    expect(rowCells('Federal deduction used')[0]).toBe('$25,000')

    fireEvent.click(screen.getByRole('radio', { name: '2027' }))
    expect(screen.getByLabelText('SALT deduction cap')).toHaveValue('40804')
    expect(screen.getByLabelText('CA itemized limit starts at (married)')).toHaveValue(
      '521561',
    )
  })

  it('explains the rules in the notes', () => {
    render(<App />)
    const notes = screen.getByRole('region', { name: 'Notes and assumptions' })
    expect(
      within(notes).getByText(/unless you turn on “Itemize deductions”/),
    ).toBeInTheDocument()
    expect(
      within(notes).getByText(/are capped at \$40,400, shrinking above \$505,000/),
    ).toBeInTheDocument()
    expect(
      within(notes).getByText(/New York itemizing follows the older federal rules/),
    ).toBeInTheDocument()
    expect(
      within(notes).getByText(/Not modeled when itemizing: the optional sales-tax deduction/),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: '2027' }))
    expect(
      within(notes).getByText(/are capped at \$40,804, shrinking above \$510,050/),
    ).toBeInTheDocument()
    expect(within(notes).getByText(/above \$260,778 \(\$521,561 joint\)/)).toBeInTheDocument()
  })

  it('opens a shared link with itemizing on', () => {
    setUrl('?y=2026&g=180000&fs=s&k=24500&hsa=4400&it=1&mi=18000&pt=9000&ch=3000&oi=0')
    render(<App />)
    expect(itemizeSwitch()).toBeChecked()
    expect(screen.getByLabelText('Mortgage interest')).toHaveValue('18,000')
    expect(screen.getByLabelText('Property tax')).toHaveValue('9,000')
    expect(screen.getByLabelText('Charitable gifts')).toHaveValue('3,000')
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$106,491',
      '$113,675',
      '$107,922',
    ])
  })

  it('a link with amounts but itemizing off opens on the standard deduction', () => {
    setUrl('?y=2026&g=180000&fs=s&k=24500&hsa=4400&it=0&mi=18000&pt=9000&ch=3000')
    render(<App />)
    expect(itemizeSwitch()).not.toBeChecked()
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$98,972',
      '$110,172',
      '$100,013',
    ])
  })

  it('a link made before itemizing existed opens with it off', () => {
    setUrl('?g=180000&fs=s&k=24500&hsa=4400&fsa=0&dc=0&ira=0&o=0')
    render(<App />)
    expect(itemizeSwitch()).not.toBeChecked()
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      '$98,972',
      '$110,172',
      '$100,013',
    ])
  })

  it('puts the switch and the amounts in the copied share link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    try {
      render(<App />)
      enterHomeowner()
      type('Other itemized deductions', '750')
      fireEvent.click(screen.getByRole('button', { name: /copy shareable link/i }))
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
      const q = sharedParamsOf(writeText.mock.calls[0][0])
      expect(q.get('it')).toBe('1')
      expect(q.get('mi')).toBe('18000')
      expect(q.get('pt')).toBe('9000')
      expect(q.get('ch')).toBe('3000')
      expect(q.get('oi')).toBe('750')
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('works together with a bonus, RSUs and the 2027 tables', () => {
    setUrl(
      '?y=2027&g=600000&b=0&rsu=200000&fs=s&k=25500&hsa=4500&it=1&mi=40000&pt=30000&ch=50000',
    )
    render(<App />)
    // Oracle: SALT at its $10,000 floor, top-bracket trim, NY at 50%.
    expect(rowCells('Deductible after the federal cap')).toEqual([
      '$10,000',
      '$10,000',
      '$10,000',
    ])
    expect(rowCells('Federal deduction used')).toEqual(['$90,953', '$90,953', '$90,953'])
    expect(rowCells('State deduction used')).toEqual(['$60,000', '—', '$89,447'])
    expect(rowCells('Subtotal taxes')).toEqual(['$308,245', '$240,865', '$310,914'])
    const saved = rowCells('Tax saved by itemizing')
    expect(saved[0]).toBe('$33,088')
    // Seattle saves 27,510.50 to the cent, so whole-dollar rounding can land either way.
    expect(saved[1]).toMatch(/^\$27,51[01]$/)
    expect(saved[2]).toBe('$36,955')
    expect(hasRow('Bonus + RSUs before tax')).toBe(true)
  })
})
