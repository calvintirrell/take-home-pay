// Upper bounds for numbers that arrive from outside the page: a share link's
// query string, this browser's storage, and (for the dollar cap) what is typed.
// They are far above anything real, and exist so that no input can push the
// arithmetic into Infinity or NaN, or make the page do unbounded work.

/** The largest dollar amount accepted anywhere: one trillion. */
export const MAX_AMOUNT = 1e12

/** The largest percentage accepted for a rate that is stored as "percent" (6.5 = 6.5%). */
export const MAX_PERCENT = 100

/** The longest mortgage term accepted, in years. */
export const MAX_TERM_YEARS = 100

/** The most brackets a saved rate table may have (the real ones have 4 to 9). */
export const MAX_BRACKETS = 50

/** A finite number from 0 to `max`, or the fallback when the value is anything else. */
export function boundedNumber(
  value: unknown,
  fallback: number,
  max: number = MAX_AMOUNT,
): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.min(value, max)
    : fallback
}
