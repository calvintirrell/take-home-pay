interface Props {
  /** True when both tabs and the tax year already show the starting scenario. */
  atDefaults: boolean
  onReset: () => void
}

/**
 * Puts the numbers and choices on both tabs, and the tax year, back to what the
 * page opens on, so the next scenario starts from a clean slate. The theme and
 * the rate tables (which have their own reset) are left alone.
 */
export function ResetButton({ atDefaults, onReset }: Props) {
  return (
    <button
      type="button"
      disabled={atDefaults}
      onClick={onReset}
      title={
        atDefaults
          ? 'Everything already shows the default numbers'
          : 'Put every number and choice on both tabs, and the tax year, back to the defaults'
      }
      className="rounded-lg border border-slate-300 bg-surface px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm outline-none enabled:hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-sky-300 disabled:cursor-not-allowed disabled:opacity-40"
    >
      Reset to defaults
    </button>
  )
}
