import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import App from '../App'

// The "Reset to defaults" button, with the app starting from the workbook
// sample as it does in every test file but startingScenario.test.tsx. It shows
// the button follows whatever the starting scenario is, not one set of figures.

const setUrl = (rest: string) => window.history.replaceState({}, '', `/take-home-pay/${rest}`)
const reset = () => screen.getByRole('button', { name: 'Reset to defaults' })
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement

describe('Reset to defaults (workbook sample as the starting scenario)', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('sits in the header beside the theme and tax-year switches', () => {
    render(<App />)
    const header = screen.getByRole('banner')
    expect(within(header).getByRole('radiogroup', { name: 'Theme' })).toBeInTheDocument()
    expect(within(header).getByRole('radiogroup', { name: 'Tax year' })).toBeInTheDocument()
    expect(within(header).getByRole('button', { name: 'Reset to defaults' })).toBeDisabled()
  })

  it('is a different button from the rate tables’ own reset', () => {
    render(<App />)
    expect(screen.getAllByRole('button', { name: /^Reset to/ })).toHaveLength(2)
    expect(
      within(screen.getByRole('region', { name: 'Rate tables' })).queryByRole('button', {
        name: 'Reset to defaults',
      }),
    ).toBeNull()
  })

  it('says what it will do', () => {
    render(<App />)
    expect(reset()).toHaveAttribute('title', 'Everything already shows the default numbers')
    fireEvent.change(field('Annual gross salary'), { target: { value: '200000' } })
    expect(reset()).toHaveAttribute(
      'title',
      'Put every number and choice on both tabs, and the tax year, back to the defaults',
    )
  })

  it('puts the Calculator, the Budget and the year back to that sample', () => {
    render(<App />)
    fireEvent.change(field('Annual gross salary'), { target: { value: '200000' } })
    fireEvent.click(screen.getByRole('radio', { name: '2027' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Budget' }))
    fireEvent.change(field('Debt payments'), { target: { value: '450' } })
    fireEvent.click(reset())

    expect(reset()).toBeDisabled()
    expect(field('Debt payments')).toHaveValue('')
    expect(screen.getByText('2026 Tax Model')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Calculator' }))
    expect(field('Annual gross salary')).toHaveValue('180,000')
    expect(field('HSA contribution')).toHaveValue('4,400')
    expect(
      within(screen.getByRole('region', { name: 'Take-home per paycheck' }))
        .getAllByRole('definition')
        .map((d) => d.textContent),
    ).toEqual(['$3,807', '$4,237', '$3,847'])
  })
})
