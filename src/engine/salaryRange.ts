// The Budget tab's salary slider: a fixed window around the salary typed on the
// Calculator tab (the "anchor"). The slider moves the real salary inside that
// window; only typing a new salary on the Calculator tab moves the window.

/** How far the slider reaches either side of the typed salary. */
export const SALARY_SLIDER_SPAN = 20_000
/** The distance between two slider stops. */
export const SALARY_SLIDER_STEP = 5_000

export interface SalaryRange {
  /** The salary typed on the Calculator tab; always a slider stop. */
  anchor: number
  /** Lowest and highest salary the slider can reach. */
  min: number
  max: number
  step: number
  /** Slider bounds measured from the anchor (minOffset is zero or negative). */
  minOffset: number
  maxOffset: number
  /** Where the slider sits now, measured from the anchor and snapped to a stop. */
  offset: number
  /** The salary at that stop. */
  salary: number
}

const clean = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0)

/**
 * The slider window for a typed salary, and where the current salary sits in it.
 * Stops are counted from the anchor, so the typed salary is always reachable
 * exactly. The low end never drops below zero.
 */
export function salaryRange(anchorSalary: number, currentSalary: number): SalaryRange {
  const anchor = clean(anchorSalary)
  const stepsDown = Math.min(
    SALARY_SLIDER_SPAN / SALARY_SLIDER_STEP,
    Math.floor(anchor / SALARY_SLIDER_STEP),
  )
  const minOffset = stepsDown === 0 ? 0 : -stepsDown * SALARY_SLIDER_STEP
  const maxOffset = SALARY_SLIDER_SPAN

  const raw = clean(currentSalary) - anchor
  const snapped = Math.round(raw / SALARY_SLIDER_STEP) * SALARY_SLIDER_STEP
  const offset = Math.min(maxOffset, Math.max(minOffset, snapped)) || 0

  return {
    anchor,
    min: anchor + minOffset,
    max: anchor + maxOffset,
    step: SALARY_SLIDER_STEP,
    minOffset,
    maxOffset,
    offset,
    salary: anchor + offset,
  }
}

/** The salary for a slider position, kept inside the window. */
export function salaryAtOffset(anchorSalary: number, offset: number): number {
  const anchor = clean(anchorSalary)
  const r = salaryRange(anchor, anchor + (Number.isFinite(offset) ? offset : 0))
  return r.salary
}
