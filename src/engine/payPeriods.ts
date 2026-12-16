// How often a salary is paid. The number is the count of paychecks in a year;
// it turns per-paycheck amounts (insurance premiums) into yearly ones and yearly
// take-home into a per-paycheck figure.

export const PAY_FREQUENCIES = [
  { periods: 12, label: 'Monthly (12 a year)' },
  { periods: 24, label: 'Twice a month (24 a year)' },
  { periods: 26, label: 'Every 2 weeks (26 a year)' },
  { periods: 52, label: 'Weekly (52 a year)' },
] as const

export type PayPeriods = (typeof PAY_FREQUENCIES)[number]['periods']

/** Every two weeks — the most common schedule in the US. */
export const DEFAULT_PAY_PERIODS: PayPeriods = 26

export function isPayPeriods(value: unknown): value is PayPeriods {
  return PAY_FREQUENCIES.some((f) => f.periods === value)
}
