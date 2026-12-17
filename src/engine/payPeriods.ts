// How often a salary is paid. The number is the count of paychecks in a year;
// it turns per-paycheck amounts (insurance premiums) into yearly ones and yearly
// take-home into a per-paycheck figure.

export const PAY_FREQUENCIES = [
  { periods: 12, label: 'Monthly (12 a year)', cadence: 'Monthly' },
  { periods: 24, label: 'Twice a month (24 a year)', cadence: 'Twice a month' },
  { periods: 26, label: 'Every 2 weeks (26 a year)', cadence: 'Every 2 weeks' },
  { periods: 52, label: 'Weekly (52 a year)', cadence: 'Weekly' },
] as const

export type PayPeriods = (typeof PAY_FREQUENCIES)[number]['periods']

/** Every two weeks — the most common schedule in the US. */
export const DEFAULT_PAY_PERIODS: PayPeriods = 26

export function isPayPeriods(value: unknown): value is PayPeriods {
  return PAY_FREQUENCIES.some((f) => f.periods === value)
}

/** The schedule in a few words, without the count: "Every 2 weeks". */
export function payCadence(periods: PayPeriods): string {
  return PAY_FREQUENCIES.find((f) => f.periods === periods)?.cadence ?? ''
}

/**
 * Cash in one regular paycheck: the year's salary take-home spread over the pay
 * schedule. Bonus and RSU money arrives separately and is left out. The
 * Calculator's "Cash per paycheck" card and the Budget tab's city cards both
 * read this, so the two always show the same figure.
 */
export function cashPerPaycheck(
  location: { regularCashTakeHome: number },
  periods: PayPeriods,
): number {
  return location.regularCashTakeHome / periods
}
