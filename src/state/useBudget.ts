import { useCallback, useState } from 'react'
import { DEFAULT_BUDGET, LOCATION_KEYS, type BudgetInputs } from '../engine/budget'
import { DEFAULT_MORTGAGE } from '../engine/mortgage'
import { startingBudget } from './startingScenario'
import { MAX_PERCENT, MAX_TERM_YEARS, boundedNumber } from '../lib/limits'

// The budget tab's choices, remembered on this device so they survive a reload
// and a switch between tabs. With nothing remembered, the tab opens on the
// starting scenario.
const STORAGE_KEY = 'thp.budget.v1'

// Storage is shared with every other page on this host, so what comes back
// from it is checked as carefully as a link: finite, non-negative, bounded.
const num = boundedNumber

/**
 * Rebuild a full, valid BudgetInputs from whatever was stored. A field the
 * saved budget does not carry is blank (DEFAULT_BUDGET), not the starting
 * scenario's figure: the person who saved it never entered one.
 */
export function sanitizeBudget(raw: unknown): BudgetInputs {
  const d = DEFAULT_BUDGET
  if (typeof raw !== 'object' || raw === null) return structuredClone(d)
  const v = raw as Record<string, unknown>
  const expenses = (v.expenses ?? {}) as Record<string, unknown>
  const moveIn = (v.moveIn ?? {}) as Record<string, unknown>
  const mortgage = (v.mortgage ?? {}) as Record<string, unknown>
  const m = DEFAULT_MORTGAGE
  return {
    city: LOCATION_KEYS.includes(v.city as never) ? (v.city as BudgetInputs['city']) : d.city,
    mode: v.mode === 'buy' ? 'buy' : 'rent',
    mortgage: {
      homePrice: num(mortgage.homePrice, m.homePrice),
      downPaymentPct: Math.min(1, num(mortgage.downPaymentPct, m.downPaymentPct)),
      ratePct: num(mortgage.ratePct, m.ratePct, MAX_PERCENT),
      termYears: num(mortgage.termYears, m.termYears, MAX_TERM_YEARS) || m.termYears,
      propertyTaxRatePct: num(mortgage.propertyTaxRatePct, m.propertyTaxRatePct, MAX_PERCENT),
      insuranceAnnual: num(mortgage.insuranceAnnual, m.insuranceAnnual),
      hoaMonthly: num(mortgage.hoaMonthly, m.hoaMonthly),
      pmiRatePct: num(mortgage.pmiRatePct, m.pmiRatePct, MAX_PERCENT),
    },
    includeSupplemental: v.includeSupplemental === true,
    housingPct: Math.min(1, num(v.housingPct, d.housingPct)),
    expenses: {
      utilities: num(expenses.utilities, 0),
      groceries: num(expenses.groceries, 0),
      transport: num(expenses.transport, 0),
      insurance: num(expenses.insurance, 0),
      debt: num(expenses.debt, 0),
      savings: num(expenses.savings, 0),
      other: num(expenses.other, 0),
    },
    moveIn: {
      deposit: num(moveIn.deposit, 0),
      movers: num(moveIn.movers, 0),
      brokerFee: num(moveIn.brokerFee, 0),
      other: num(moveIn.other, 0),
    },
  }
}

function load(): BudgetInputs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const saved: unknown = JSON.parse(raw)
      if (typeof saved === 'object' && saved !== null) return sanitizeBudget(saved)
    }
  } catch {
    // ignore malformed storage / unavailable localStorage
  }
  return startingBudget()
}

export function useBudget(): [BudgetInputs, (next: BudgetInputs) => void] {
  const [budget, setState] = useState<BudgetInputs>(load)

  const setBudget = useCallback((next: BudgetInputs) => {
    setState(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore quota / unavailable localStorage
    }
  }, [])

  return [budget, setBudget]
}
