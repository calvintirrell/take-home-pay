// ---------------------------------------------------------------------------
// RSU vesting schedule — turns a grant into the value vesting in one year.
//
// A grant vests over a number of years, a set percentage each year. The split
// is either even, front-loaded (more early), back-loaded (more late), or typed
// in year by year. Pure: it reads the inputs and touches nothing else.
//
// A "year" here is a year of the schedule, counted from the grant date — it
// runs from one anniversary to the next, not January to December. Shares that
// vest every month or quarter inside a year are added up into that year.
// The grant is valued at one share price throughout; what the price does
// between grant and vest is not modeled.
// ---------------------------------------------------------------------------

export const RSU_PATTERNS = ['equal', 'front', 'back', 'custom'] as const
export type RsuPattern = (typeof RSU_PATTERNS)[number]

export const RSU_PATTERN_LABELS: Record<RsuPattern, string> = {
  equal: 'Equal each year',
  front: 'Front-loaded (more early)',
  back: 'Back-loaded (more later)',
  custom: 'Custom',
}

/** The longest vesting period offered. */
export const MAX_RSU_YEARS = 5
/** Four years is the most common schedule. */
export const DEFAULT_RSU_YEARS = 4

/**
 * Front-loaded splits by vesting period, each adding up to 100. Back-loaded is
 * the same split in reverse. They are starting points in round numbers —
 * employers' own schedules vary, which is what "Custom" is for.
 */
const FRONT_LOADED: Record<number, number[]> = {
  1: [100],
  2: [60, 40],
  3: [45, 35, 20],
  4: [40, 30, 20, 10],
  5: [30, 25, 20, 15, 10],
}

export function isRsuPattern(value: unknown): value is RsuPattern {
  return (RSU_PATTERNS as readonly unknown[]).includes(value)
}

/** A whole number of years from 1 to the maximum; anything else is the default. */
export function normalizeRsuYears(value: unknown): number {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_RSU_YEARS
    ? value
    : DEFAULT_RSU_YEARS
}

/** One percentage per possible year: finite, 0–100, padded with zeros. */
export function normalizeRsuPercents(value: unknown): number[] {
  const list = Array.isArray(value) ? value : []
  return Array.from({ length: MAX_RSU_YEARS }, (_, i) => {
    const n = list[i]
    return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.min(n, 100) : 0
  })
}

/** The percentage vesting in each year for one of the built-in patterns. */
export function presetPercents(
  pattern: Exclude<RsuPattern, 'custom'>,
  years: number,
): number[] {
  const n = normalizeRsuYears(years)
  if (pattern === 'equal') return Array.from({ length: n }, () => 100 / n)
  const front = FRONT_LOADED[n]
  return pattern === 'front' ? [...front] : [...front].reverse()
}

/** The schedule-related inputs (a subset of the engine's Inputs). */
export interface RsuScheduleInputs {
  rsuGrant: number
  rsuVestYears: number
  rsuPattern: RsuPattern
  rsuCustomPcts: number[]
  rsuYear: number
}

export interface RsuSchedule {
  /** Length of the vesting period, in years. */
  years: number
  /** Percent of the grant vesting in each year (one entry per year). */
  percents: number[]
  /** Dollar value vesting in each year. */
  amounts: number[]
  /** The percentages added up — 100 unless custom figures say otherwise. */
  totalPercent: number
  /** The amounts added up. */
  totalAmount: number
  /** Whether the percentages add up to 100 (to within rounding). */
  addsUp: boolean
  /** The year being shown, 1-based and always inside the schedule. */
  year: number
  /** Percent of the grant vesting in that year. */
  percentThisYear: number
  /** Dollar value vesting in that year. */
  vestThisYear: number
}

const clean = (n: number): number => (Number.isFinite(n) && n > 0 ? n : 0)

/** Work out the whole schedule and the year being shown. */
export function rsuSchedule(inputs: RsuScheduleInputs): RsuSchedule {
  const years = normalizeRsuYears(inputs.rsuVestYears)
  const percents =
    inputs.rsuPattern === 'custom'
      ? normalizeRsuPercents(inputs.rsuCustomPcts).slice(0, years)
      : presetPercents(isRsuPattern(inputs.rsuPattern) ? inputs.rsuPattern : 'equal', years)
  const grant = clean(inputs.rsuGrant)
  const amounts = percents.map((p) => (grant * p) / 100)
  const totalPercent = percents.reduce((sum, p) => sum + p, 0)
  const year =
    Number.isInteger(inputs.rsuYear) && inputs.rsuYear >= 1
      ? Math.min(inputs.rsuYear, years)
      : 1

  return {
    years,
    percents,
    amounts,
    totalPercent,
    totalAmount: amounts.reduce((sum, a) => sum + a, 0),
    addsUp: Math.abs(totalPercent - 100) < 0.05,
    year,
    percentThisYear: percents[year - 1],
    vestThisYear: amounts[year - 1],
  }
}

/**
 * The RSU value the taxes are figured on: the typed amount, or — when the
 * schedule is switched on — the grant's share for the year being shown.
 */
export function rsuVestForYear(
  inputs: RsuScheduleInputs & { rsuVest: number; rsuUseSchedule: boolean },
): number {
  return inputs.rsuUseSchedule ? rsuSchedule(inputs).vestThisYear : inputs.rsuVest
}
