import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

// The app opens on a "starting scenario" (src/state/startingScenario.ts): example
// numbers that can be changed at any time. The tests are not about those numbers.
// They check the app against the workbook's sample ($180,000, single, tax year
// 2026, blank budget), whose results are proven to the cent, so under test the
// app starts from that sample instead. The real starting scenario and the reset
// button are tested in src/state/startingScenario.test.tsx, which switches this
// replacement off.
vi.mock('../state/startingScenario', async () => {
  const { DEFAULT_INPUTS } = await import('../engine/defaultRates')
  const { DEFAULT_BUDGET } = await import('../engine/budget')
  const { DEFAULT_TAX_YEAR } = await import('../engine/taxYears')
  return {
    STARTING_TAX_YEAR: DEFAULT_TAX_YEAR,
    STARTING_INPUTS: DEFAULT_INPUTS,
    STARTING_BUDGET: DEFAULT_BUDGET,
    startingInputs: () => structuredClone(DEFAULT_INPUTS),
    startingBudget: () => structuredClone(DEFAULT_BUDGET),
  }
})

// jsdom lacks ResizeObserver, which Recharts' ResponsiveContainer relies on.
// A no-op stub keeps chart-containing components from crashing under test.
if (!('ResizeObserver' in globalThis)) {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver
}

// jsdom reports zero layout size, so Recharts' ResponsiveContainer logs a benign
// "width(0) and height(0)" warning. Filter only that exact message to keep test
// output clean; everything else passes through.
const originalWarn = console.warn
console.warn = (...args: unknown[]) => {
  if (typeof args[0] === 'string' && args[0].includes('should be greater than 0')) return
  originalWarn(...(args as []))
}
