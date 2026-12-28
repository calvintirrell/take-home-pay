interface Props {
  /** True when both tabs and the tax year already show the starting scenario. */
  atDefaults: boolean
  onReset: () => void
  /** Brings back what was on screen before the last reset; null when there is nothing to bring back. */
  onUndo: (() => void) | null
}

/**
 * Puts the numbers and choices on both tabs, and the tax year, back to what the
 * page opens on, so the next scenario starts from a clean slate. The theme and
 * the rate tables (which have their own reset) are left alone.
 *
 * Right after a reset an "Undo" link sits beside the button, in case the click
 * was a slip. It stays until something is changed.
 */
export function ResetButton({ atDefaults, onReset, onUndo }: Props) {
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        disabled={atDefaults}
        onClick={onReset}
        title={
          atDefaults
            ? 'Everything already shows the default numbers'
            : 'Put every number and choice on both tabs, and the tax year, back to the defaults'
        }
        className="flex-1 whitespace-nowrap rounded-lg border border-slate-300 bg-surface px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm outline-none enabled:hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-sky-300 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Reset to defaults
      </button>
      {onUndo && (
        <button
          type="button"
          onClick={onUndo}
          aria-label="Undo reset"
          title="Bring back the numbers and choices from before the reset"
          className="rounded text-sm font-medium text-sky-700 underline underline-offset-2 outline-none hover:text-sky-800 focus-visible:ring-2 focus-visible:ring-sky-300 dark:text-sky-400 dark:hover:text-sky-300"
        >
          Undo
        </button>
      )}
      {/* Tells a screen reader what the click did, since nothing near the button changes. */}
      <span role="status" className="sr-only">
        {onUndo ? 'Everything is back to the default numbers. Undo is available.' : ''}
      </span>
    </div>
  )
}
