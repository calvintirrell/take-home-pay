import { useState } from 'react'
import { sanitizeAmount } from '../lib/format'

interface Props {
  id: string
  value: number
  onChange: (n: number) => void
  /** Largest value accepted; anything above is pulled down to it. */
  max?: number
  /** Decimal places kept (default 2). */
  fractionDigits?: number
  className?: string
  ariaLabel?: string
  ariaDescribedBy?: string
}

/**
 * A text input for a non-negative number that may have decimals (a percentage,
 * dollars and cents). While the field has focus it shows exactly what was typed,
 * so a half-typed "23." is not eaten; the parsed number is reported on every
 * keystroke and the tidy form returns on blur, or as soon as the value is changed
 * from outside the field.
 */
export function DecimalInput({
  id,
  value,
  onChange,
  max,
  fractionDigits = 2,
  className,
  ariaLabel,
  ariaDescribedBy,
}: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  const tidy =
    value === 0 ? '' : value.toLocaleString('en-US', { maximumFractionDigits: fractionDigits })

  const parse = (raw: string): number => {
    const scale = 10 ** fractionDigits
    const n = Math.round(sanitizeAmount(raw) * scale) / scale
    return max !== undefined ? Math.min(n, max) : n
  }
  // The typed text stays on screen only while it still stands for the value. If
  // the value is changed from outside (a preset, a reset), the field follows it.
  const shown = draft !== null && parse(draft) === value ? draft : tidy

  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      value={shown}
      placeholder="0"
      onChange={(e) => {
        const raw = e.target.value
        setDraft(raw)
        onChange(parse(raw))
      }}
      onBlur={() => setDraft(null)}
      className={className}
    />
  )
}
