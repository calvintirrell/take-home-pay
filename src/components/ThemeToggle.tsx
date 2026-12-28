import { THEMES, type Theme } from '../state/useTheme'

interface Props {
  value: Theme
  onChange: (theme: Theme) => void
}

/** Segmented control for switching the page between light and dark colours. */
export function ThemeToggle({ value, onChange }: Props) {
  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className="flex w-full rounded-lg border border-slate-300 bg-surface p-0.5 shadow-sm"
    >
      {THEMES.map((theme) => {
        const selected = theme.key === value
        return (
          <button
            key={theme.key}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(theme.key)}
            className={[
              'flex-1 rounded-md px-3 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-sky-300',
              selected
                ? 'bg-sky-600 font-semibold text-white'
                : 'text-slate-600 hover:bg-slate-100',
            ].join(' ')}
          >
            {theme.label}
          </button>
        )
      })}
    </div>
  )
}
