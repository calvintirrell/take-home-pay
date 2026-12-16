import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import App from '../App'
import { calculate } from '../engine/calc'
import { DEFAULT_INPUTS, DEFAULT_RATES_2026 } from '../engine/defaultRates'
import { usd } from '../lib/format'

// The RSU vesting schedule through the whole app: the switch, the grant and its
// split across the years, the year shown, the results, notes and share links.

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

const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

const turnOn = () => fireEvent.click(screen.getByLabelText('Work RSUs out from a grant'))
const yearRadio = (n: number) => screen.getByRole('radio', { name: `Year ${n}` })
const percentBox = (n: number) =>
  screen.getByLabelText(`Year ${n} percent`) as HTMLInputElement
const percents = () =>
  screen.getAllByLabelText(/^Year \d percent$/).map((el) => (el as HTMLInputElement).value)
const readout = () => screen.getByTestId('rsu-vest-readout')
const pattern = () => screen.getByLabelText('Vesting pattern') as HTMLSelectElement

const RSU_ROW = 'RSUs vesting (value at vest)'

/** A $60,000 grant over 3 years, front-loaded: 45% / 35% / 20%. */
function enterGrant() {
  turnOn()
  type('RSU grant value', '60000')
  choose('Vests over', '3')
  choose('Vesting pattern', 'front')
}

describe('RSU vesting schedule (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('is off by default: the typed field shows and the schedule does not', () => {
    render(<App />)
    expect(screen.getByLabelText('Work RSUs out from a grant')).not.toBeChecked()
    expect(screen.getByLabelText('RSUs vesting this year')).toHaveValue('')
    expect(screen.queryByLabelText('RSU grant value')).toBeNull()
    expect(screen.queryByLabelText('Vests over')).toBeNull()
    expect(screen.queryByLabelText('Vesting pattern')).toBeNull()
  })

  it('switching it on swaps the typed field for the grant and its schedule', () => {
    render(<App />)
    turnOn()
    expect(screen.queryByLabelText('RSUs vesting this year')).toBeNull()
    expect(screen.getByLabelText('RSU grant value')).toHaveValue('')
    expect((screen.getByLabelText('Vests over') as HTMLSelectElement).value).toBe('4')
    expect(pattern().value).toBe('equal')
    expect([...pattern().options].map((o) => o.textContent)).toEqual([
      'Equal each year',
      'Front-loaded (more early)',
      'Back-loaded (more later)',
      'Custom',
    ])
    expect(
      [...(screen.getByLabelText('Vests over') as HTMLSelectElement).options].map(
        (o) => o.textContent,
      ),
    ).toEqual(['1 year', '2 years', '3 years', '4 years', '5 years'])
    // Four equal years to start with, showing the first.
    expect(percents()).toEqual(['25', '25', '25', '25'])
    expect(yearRadio(1)).toBeChecked()
  })

  it('front-loaded over 3 years: 45 / 35 / 20 of a $60,000 grant', () => {
    render(<App />)
    enterGrant()
    expect(percents()).toEqual(['45', '35', '20'])
    const inputs = screen.getByRole('region', { name: 'Inputs' })
    expect(
      within(inputs).getByText('$27,000', { selector: 'span.flex-1' }),
    ).toBeInTheDocument()
    expect(within(inputs).getByText('$21,000')).toBeInTheDocument()
    expect(within(inputs).getByText('$12,000')).toBeInTheDocument()
    expect(screen.getByLabelText('Vesting total')).toHaveTextContent('Total 100%$60,000')
    expect(readout()).toHaveTextContent('RSUs vesting in year 1: $27,000 (45.0% of the grant)')
    expect(rowCells(RSU_ROW)).toEqual(['$27,000', '$27,000', '$27,000'])
  })

  it('picking a year shows that year’s share in the results', () => {
    render(<App />)
    enterGrant()
    fireEvent.click(yearRadio(2))
    expect(readout()).toHaveTextContent('RSUs vesting in year 2: $21,000 (35.0% of the grant)')
    expect(rowCells(RSU_ROW)).toEqual(['$21,000', '$21,000', '$21,000'])
    fireEvent.click(yearRadio(3))
    expect(rowCells(RSU_ROW)).toEqual(['$12,000', '$12,000', '$12,000'])
    expect(rowCells('Total gross pay (pre-tax)')).toEqual(['$192,000', '$192,000', '$192,000'])
  })

  it('gives the same take-home as typing the year’s amount', () => {
    render(<App />)
    enterGrant()
    const r = calculate({ ...DEFAULT_INPUTS, rsuVest: 27000 }, DEFAULT_RATES_2026)
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      usd(r.nyc.cashTakeHome),
      usd(r.seattle.cashTakeHome),
      usd(r.sfBay.cashTakeHome),
    ])
    expect(rowCells('From bonus & RSUs (after tax)')).toEqual([
      usd(r.nyc.supplemental.net),
      usd(r.seattle.supplemental.net),
      usd(r.sfBay.supplemental.net),
    ])
  })

  it('back-loaded is the mirror image', () => {
    render(<App />)
    enterGrant()
    choose('Vesting pattern', 'back')
    expect(percents()).toEqual(['20', '35', '45'])
    expect(rowCells(RSU_ROW)).toEqual(['$12,000', '$12,000', '$12,000'])
  })

  it('equal over 3 years shows thirds and exact amounts', () => {
    render(<App />)
    enterGrant()
    choose('Vesting pattern', 'equal')
    expect(percents()).toEqual(['33.33', '33.33', '33.33'])
    expect(screen.getByLabelText('Vesting total')).toHaveTextContent('Total 100%$60,000')
    expect(rowCells(RSU_ROW)).toEqual(['$20,000', '$20,000', '$20,000'])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('changing the vesting period re-splits the grant', () => {
    render(<App />)
    enterGrant()
    choose('Vests over', '4')
    expect(percents()).toEqual(['40', '30', '20', '10'])
    expect(rowCells(RSU_ROW)).toEqual(['$24,000', '$24,000', '$24,000'])
    choose('Vests over', '1')
    expect(percents()).toEqual(['100'])
    expect(rowCells(RSU_ROW)).toEqual(['$60,000', '$60,000', '$60,000'])
  })

  it('shortening the period keeps the shown year inside it', () => {
    render(<App />)
    enterGrant()
    choose('Vests over', '5')
    fireEvent.click(yearRadio(5))
    expect(readout()).toHaveTextContent('RSUs vesting in year 5: $6,000')
    choose('Vests over', '2')
    expect(yearRadio(2)).toBeChecked()
    expect(readout()).toHaveTextContent('RSUs vesting in year 2: $24,000 (40.0% of the grant)')
  })

  it('editing a percentage turns the pattern into Custom and warns until it adds up', () => {
    render(<App />)
    enterGrant()
    fireEvent.change(percentBox(1), { target: { value: '50' } })
    expect(pattern().value).toBe('custom')
    expect(percents()).toEqual(['50', '35', '20'])
    expect(screen.getByRole('alert')).toHaveTextContent(
      'These add up to 105%, not 100%. The results use them as entered.',
    )
    expect(screen.getByLabelText('Vesting total')).toHaveTextContent('Total 105%$63,000')
    expect(rowCells(RSU_ROW)).toEqual(['$30,000', '$30,000', '$30,000'])

    fireEvent.change(percentBox(3), { target: { value: '15' } })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByLabelText('Vesting total')).toHaveTextContent('Total 100%$60,000')
  })

  it('choosing Custom keeps the split that was showing', () => {
    render(<App />)
    enterGrant()
    choose('Vesting pattern', 'custom')
    expect(pattern().value).toBe('custom')
    expect(percents()).toEqual(['45', '35', '20'])
    expect(rowCells(RSU_ROW)).toEqual(['$27,000', '$27,000', '$27,000'])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('custom accepts fractions, such as a schedule stated per quarter', () => {
    render(<App />)
    enterGrant()
    choose('Vests over', '4')
    choose('Vesting pattern', 'custom')
    const box = percentBox(2)
    fireEvent.change(box, { target: { value: '8.' } })
    expect(box.value).toBe('8.')
    fireEvent.change(box, { target: { value: '8.75' } })
    fireEvent.blur(box)
    expect(box.value).toBe('8.75')
    fireEvent.click(yearRadio(2))
    expect(rowCells(RSU_ROW)).toEqual(['$5,250', '$5,250', '$5,250']) // 8.75% of 60,000
  })

  it('going back to a built-in pattern drops the custom figures', () => {
    render(<App />)
    enterGrant()
    fireEvent.change(percentBox(1), { target: { value: '70' } })
    choose('Vesting pattern', 'front')
    expect(percents()).toEqual(['45', '35', '20'])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('switching it off brings back the typed amount, and on again the grant', () => {
    render(<App />)
    type('RSUs vesting this year', '5000')
    expect(rowCells(RSU_ROW)).toEqual(['$5,000', '$5,000', '$5,000'])
    enterGrant()
    expect(rowCells(RSU_ROW)).toEqual(['$27,000', '$27,000', '$27,000'])
    turnOn() // the same control switches it off
    expect(screen.getByLabelText('RSUs vesting this year')).toHaveValue('5,000')
    expect(rowCells(RSU_ROW)).toEqual(['$5,000', '$5,000', '$5,000'])
    turnOn()
    expect(screen.getByLabelText('RSU grant value')).toHaveValue('60,000')
    expect(rowCells(RSU_ROW)).toEqual(['$27,000', '$27,000', '$27,000'])
  })

  it('with the switch on and no grant entered, there is no RSU income', () => {
    render(<App />)
    type('RSUs vesting this year', '5000')
    turnOn()
    expect(hasRow(RSU_ROW)).toBe(false)
    expect(readout()).toHaveTextContent('RSUs vesting in year 1: $0 (25.0% of the grant)')
  })

  it('opens a shared link with its schedule', () => {
    setUrl('?g=180000&fs=s&k=24500&hsa=4400&rsm=1&rsg=60000&rsn=3&rst=f&rsy=2')
    render(<App />)
    expect(screen.getByLabelText('Work RSUs out from a grant')).toBeChecked()
    expect(screen.getByLabelText('RSU grant value')).toHaveValue('60,000')
    expect(percents()).toEqual(['45', '35', '20'])
    expect(yearRadio(2)).toBeChecked()
    expect(rowCells(RSU_ROW)).toEqual(['$21,000', '$21,000', '$21,000'])
  })

  it('opens a shared link with a custom split', () => {
    setUrl('?g=180000&fs=s&rsm=1&rsg=80000&rsn=4&rst=c&rsc=50-30-15-5-0&rsy=1')
    render(<App />)
    expect(pattern().value).toBe('custom')
    expect(percents()).toEqual(['50', '30', '15', '5'])
    expect(rowCells(RSU_ROW)).toEqual(['$40,000', '$40,000', '$40,000'])
  })

  it('a link made before the schedule existed opens with it off', () => {
    setUrl('?g=180000&fs=s&k=24500&hsa=4400&rsu=40000')
    render(<App />)
    expect(screen.getByLabelText('Work RSUs out from a grant')).not.toBeChecked()
    expect(screen.getByLabelText('RSUs vesting this year')).toHaveValue('40,000')
    expect(rowCells(RSU_ROW)).toEqual(['$40,000', '$40,000', '$40,000'])
  })

  it('explains the schedule in the notes', () => {
    render(<App />)
    document.querySelectorAll('details').forEach((d) => (d.open = true))
    const notes = screen.getByRole('region', { name: 'Notes and assumptions' })
    expect(
      within(notes).getByText(/RSUs can be worked out from a grant instead of typed/),
    ).toBeInTheDocument()
  })
})
