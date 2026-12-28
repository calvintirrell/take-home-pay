import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import App from '../App'
import { calculate } from '../engine/calc'
import { DEFAULT_INPUTS, DEFAULT_RATES_2026 } from '../engine/defaultRates'
import type { Inputs } from '../engine/types'
import { usd } from '../lib/format'

// Insurance premiums and the pay schedule through the whole app: the inputs,
// the result rows, the per-paycheck card, the chart, notes and share links.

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

const paycheckCard = () => screen.getByRole('region', { name: 'Take-home per paycheck' })
/** The pay schedule is set in one place: the "Cash per paycheck" bar. */
const schedule = () =>
  within(paycheckCard()).getByLabelText('Pay frequency') as HTMLSelectElement
/** The Insurance premiums part of the inputs, from its heading to the end. */
const premiumsSection = () =>
  within(screen.getByRole('region', { name: 'Inputs' })).getByText('Insurance premiums')
    .parentElement as HTMLElement
/** The line of text in Insurance premiums that names the schedule in use. */
const scheduleLine = () => premiumsSection().querySelector('#premium-schedule') as HTMLElement

/** The example plan: $45.00 + $9.50 + $3.50 = $58.00 a paycheck. */
function enterPlan() {
  type('Medical premium', '45')
  type('Dental premium', '9.50')
  type('Vision premium', '3.50')
}
const PLAN: Partial<Inputs> = { medicalPremium: 45, dentalPremium: 9.5, visionPremium: 3.5 }

const expected = (more: Partial<Inputs> = {}) =>
  calculate({ ...DEFAULT_INPUTS, ...PLAN, ...more }, DEFAULT_RATES_2026)

const PREMIUM_ROWS = [
  'Medical premiums',
  'Dental premiums',
  'Vision premiums',
  'Subtotal premiums',
  'Tax saved by paying premiums before tax',
]

describe('insurance premiums and pay schedule (via App)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('offers the pay schedule in the bar and three premium fields, empty by default', () => {
    render(<App />)
    const inputs = screen.getByRole('region', { name: 'Inputs' })
    expect(within(inputs).getByText('Insurance premiums')).toBeInTheDocument()
    expect(schedule().value).toBe('26')
    expect([...schedule().options].map((o) => o.textContent)).toEqual([
      'Monthly (12 a year)',
      'Twice a month (24 a year)',
      'Every 2 weeks (26 a year)',
      'Weekly (52 a year)',
    ])
    expect(screen.getByLabelText('Medical premium')).toHaveValue('')
    expect(screen.getByLabelText('Dental premium')).toHaveValue('')
    expect(screen.getByLabelText('Vision premium')).toHaveValue('')
    expect(screen.queryByLabelText('Premium totals')).toBeNull()
  })

  it('shows no premium rows until a premium is entered', () => {
    render(<App />)
    for (const row of PREMIUM_ROWS) expect(hasRow(row)).toBe(false)
    expect(hasRow('Insurance premiums')).toBe(false)
  })

  it('turns per-paycheck premiums into yearly rows', () => {
    render(<App />)
    enterPlan()
    // × 26 paychecks: 45 → 1,170 · 9.50 → 247 · 3.50 → 91 · total 1,508.
    expect(rowCells('Medical premiums')).toEqual(['$1,170', '$1,170', '$1,170'])
    expect(rowCells('Dental premiums')).toEqual(['$247', '$247', '$247'])
    expect(rowCells('Vision premiums')).toEqual(['$91', '$91', '$91'])
    expect(rowCells('Subtotal premiums')).toEqual(['$1,508', '$1,508', '$1,508'])
  })

  it('shows each premium per year under its field, and the totals', () => {
    render(<App />)
    enterPlan()
    const inputs = screen.getByRole('region', { name: 'Inputs' })
    expect(within(inputs).getByText('Per paycheck · $1,170.00 a year')).toBeInTheDocument()
    expect(within(inputs).getByText('Per paycheck · $247.00 a year')).toBeInTheDocument()
    expect(within(inputs).getByText('Per paycheck · $91.00 a year')).toBeInTheDocument()
    const totals = screen.getByLabelText('Premium totals')
    expect(totals).toHaveTextContent('Per paycheck$58.00')
    expect(totals).toHaveTextContent('Per month$125.67') // 1,508 ÷ 12
    expect(totals).toHaveTextContent('Per year$1,508.00')
  })

  it('take-home falls by the premiums less the tax they save', () => {
    render(<App />)
    const before = calculate(DEFAULT_INPUTS, DEFAULT_RATES_2026)
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      usd(before.nyc.cashTakeHome),
      usd(before.seattle.cashTakeHome),
      usd(before.sfBay.cashTakeHome),
    ])
    enterPlan()
    const r = expected()
    expect(rowCells('Cash take-home (spendable now)')).toEqual([
      usd(r.nyc.cashTakeHome),
      usd(r.seattle.cashTakeHome),
      usd(r.sfBay.cashTakeHome),
    ])
    expect(rowCells('Subtotal taxes')).toEqual([
      usd(r.nyc.taxes.subtotal),
      usd(r.seattle.taxes.subtotal),
      usd(r.sfBay.taxes.subtotal),
    ])
    expect(rowCells('Tax saved by paying premiums before tax')).toEqual([
      usd(r.nyc.taxSavedByPremiums),
      usd(r.seattle.taxSavedByPremiums),
      usd(r.sfBay.taxSavedByPremiums),
    ])
    // Seattle, by hand: $180,000 less $28,900 of contributions is in the 24%
    // federal bracket, so 1,508 × (24% + 7.65%) = $477.28 saved and take-home
    // falls by 1,508 − 477.28 = $1,030.72, from $110,172.00 to $109,141.28.
    expect(r.seattle.taxSavedByPremiums).toBeCloseTo(477.28, 2)
    expect(rowCells('Cash take-home (spendable now)')[1]).toBe('$109,141')
    // Contributions are untouched.
    expect(rowCells('Subtotal → into your accounts')).toEqual([
      '$28,900',
      '$28,900',
      '$28,900',
    ])
  })

  it('a different pay schedule changes the yearly cost', () => {
    render(<App />)
    enterPlan()
    fireEvent.change(schedule(), { target: { value: '52' } })
    expect(rowCells('Subtotal premiums')).toEqual(['$3,016', '$3,016', '$3,016'])
    fireEvent.change(schedule(), { target: { value: '24' } })
    expect(rowCells('Subtotal premiums')).toEqual(['$1,392', '$1,392', '$1,392'])
    fireEvent.change(schedule(), { target: { value: '12' } })
    expect(rowCells('Subtotal premiums')).toEqual(['$696', '$696', '$696'])
    expect(screen.getByLabelText('Premium totals')).toHaveTextContent('Per month$58.00')
  })

  it('has no pay-schedule control of its own: the bar is the one place to set it', () => {
    render(<App />)
    expect(screen.queryByLabelText('How often you are paid')).toBeNull()
    expect(within(premiumsSection()).queryByRole('combobox')).toBeNull()
    expect(premiumsSection()).not.toHaveTextContent('cash per paycheck” figures below')
    expect(screen.getAllByLabelText('Pay frequency')).toHaveLength(1)
  })

  it.each([
    ['12', 'Paid monthly (12 paychecks a year)'],
    ['24', 'Paid twice a month (24 paychecks a year)'],
    ['26', 'Paid every 2 weeks (26 paychecks a year)'],
    ['52', 'Paid weekly (52 paychecks a year)'],
  ])('names the schedule in use in plain text (%s a year)', (periods, text) => {
    render(<App />)
    fireEvent.change(schedule(), { target: { value: periods } })
    expect(scheduleLine()).toHaveTextContent(
      `${text}, as set under “Cash per paycheck” at the top of the page.`,
    )
  })

  it('the per-paycheck bar and the premiums use the same schedule', () => {
    render(<App />)
    enterPlan()
    expect(schedule().value).toBe('26')
    expect(scheduleLine()).toHaveTextContent('Paid every 2 weeks (26 paychecks a year)')
    fireEvent.change(schedule(), { target: { value: '24' } })
    const r = expected({ payPeriods: 24 })
    expect(scheduleLine()).toHaveTextContent('Paid twice a month (24 paychecks a year)')
    expect(rowCells('Subtotal premiums')).toEqual(['$1,392', '$1,392', '$1,392']) // 58 × 24
    expect(
      within(paycheckCard()).getByText(usd(r.seattle.regularCashTakeHome / 24)),
    ).toBeInTheDocument()

    fireEvent.change(schedule(), { target: { value: '52' } })
    const weekly = expected({ payPeriods: 52 })
    expect(scheduleLine()).toHaveTextContent('Paid weekly (52 paychecks a year)')
    expect(rowCells('Subtotal premiums')).toEqual(['$3,016', '$3,016', '$3,016']) // 58 × 52
    expect(
      within(paycheckCard()).getByText(usd(weekly.seattle.regularCashTakeHome / 52)),
    ).toBeInTheDocument()
  })

  it('the per-paycheck card is after premiums and says so', () => {
    render(<App />)
    expect(within(paycheckCard()).queryByText(/insurance premiums/)).toBeNull()
    enterPlan()
    const r = expected()
    for (const key of ['nyc', 'seattle', 'sfBay'] as const) {
      expect(
        within(paycheckCard()).getByText(usd(r[key].regularCashTakeHome / 26)),
      ).toBeInTheDocument()
    }
    expect(
      within(paycheckCard()).getByText('After $58.00 of insurance premiums from each check.'),
    ).toBeInTheDocument()
  })

  it('accepts cents and keeps a half-typed amount on screen', () => {
    render(<App />)
    const medical = screen.getByLabelText('Medical premium') as HTMLInputElement
    fireEvent.change(medical, { target: { value: '31.' } })
    expect(medical.value).toBe('31.')
    expect(rowCells('Medical premiums')).toEqual(['$806', '$806', '$806']) // 31 × 26
    fireEvent.change(medical, { target: { value: '31.27' } })
    expect(rowCells('Medical premiums')).toEqual(['$813', '$813', '$813']) // 813.02
    fireEvent.blur(medical)
    expect(medical.value).toBe('31.27')
  })

  it('clearing the premiums removes the rows and restores take-home', () => {
    render(<App />)
    const before = rowCells('Cash take-home (spendable now)')
    enterPlan()
    expect(rowCells('Cash take-home (spendable now)')).not.toEqual(before)
    type('Medical premium', '')
    type('Dental premium', '')
    type('Vision premium', '')
    expect(rowCells('Cash take-home (spendable now)')).toEqual(before)
    for (const row of PREMIUM_ROWS) expect(hasRow(row)).toBe(false)
  })

  it('shows the premium rows on the phone cards too', () => {
    render(<App />)
    enterPlan()
    // One in the desktop table plus one per location card.
    expect(screen.getAllByText('Subtotal premiums')).toHaveLength(4)
    expect(screen.getAllByText('Tax saved by paying premiums before tax')).toHaveLength(4)
  })

  it('adds premiums to the money-split chart only when there are some', async () => {
    render(<App />)
    await screen.findByText('Where your money goes', {}, { timeout: 5000 })
    const chart = screen.getByRole('region', { name: 'Breakdown chart' })
    expect(chart).not.toHaveTextContent('Insurance premiums')
    enterPlan()
    expect(chart).toHaveTextContent('Insurance premiums $1,508')
    // The four parts add back up to gross pay for each location.
    const r = expected().seattle
    expect(
      Math.round(r.cashTakeHome) +
        Math.round(r.contributions.subtotal) +
        Math.round(r.premiums.subtotal) +
        Math.round(r.taxes.subtotal),
    ).toBeCloseTo(r.gross, -1)
  })

  it('flows through to the Budget tab', () => {
    render(<App />)
    enterPlan()
    fireEvent.click(screen.getByRole('tab', { name: 'Budget' }))
    const r = expected()
    const seattle = screen.getByRole('radio', { name: /Seattle/ })
    expect(seattle).toHaveTextContent(usd(r.seattle.regularCashTakeHome / 12))
  })

  it('opens a shared link with its premiums and schedule', () => {
    setUrl('?g=180000&fs=s&k=24500&hsa=4400&pp=24&med=45&den=9.5&vis=3.5')
    render(<App />)
    expect(schedule().value).toBe('24')
    expect(scheduleLine()).toHaveTextContent('Paid twice a month (24 paychecks a year)')
    expect(screen.getByLabelText('Medical premium')).toHaveValue('45')
    expect(screen.getByLabelText('Dental premium')).toHaveValue('9.5')
    expect(screen.getByLabelText('Vision premium')).toHaveValue('3.5')
    expect(rowCells('Subtotal premiums')).toEqual(['$1,392', '$1,392', '$1,392'])
  })

  it('a link made before premiums existed opens with none, paid every two weeks', () => {
    setUrl('?g=120000&fs=s&k=7200&hsa=0')
    render(<App />)
    expect(schedule().value).toBe('26')
    expect(screen.getByLabelText('Medical premium')).toHaveValue('')
    expect(hasRow('Subtotal premiums')).toBe(false)
  })

  it('explains premiums in the notes', () => {
    render(<App />)
    document.querySelectorAll('details').forEach((d) => (d.open = true))
    const notes = screen.getByRole('region', { name: 'Notes and assumptions' })
    expect(
      within(notes).getByText(/Insurance premiums \(medical, dental, vision\) are entered/),
    ).toBeInTheDocument()
  })
})
