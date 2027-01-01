import { describe, it, expect } from 'vitest'
// The stylesheet is read from disk: the test runner hands back an empty string
// for any imported .css file. Node's own modules have no types in this part of
// the project, hence the one-line exemption.
// @ts-expect-error -- node builtin, types are not loaded for app code
import { readFileSync } from 'node:fs'
import chartSource from './BreakdownChart.tsx?raw'

// Tests run from the project folder, so the path is relative to it.
const css: string = readFileSync('src/index.css', 'utf8')

// Things an update to a dependency once changed without any test noticing:
// Tailwind 4.3.5 swapped its default font stack, and Recharts 3.11 began writing
// axis-label colours as inline styles, which the dark theme's stylesheet rule
// could no longer override. Both are now stated by the app itself.

/** The declarations inside the first block that starts with `selector {`. */
function block(selector: string): string {
  const start = css.indexOf(`${selector} {`)
  expect(start, `${selector} block`).toBeGreaterThan(-1)
  return css.slice(start, css.indexOf('\n}', start))
}

describe('fonts are stated by the app, not inherited from Tailwind', () => {
  it('the sans stack is the system interface font, then emoji fonts', () => {
    expect(block('@theme').replace(/\s+/g, ' ')).toContain(
      "--font-sans: ui-sans-serif, system-ui, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji';",
    )
  })

  it('the mono stack is stated too', () => {
    expect(block('@theme').replace(/\s+/g, ' ')).toContain(
      "--font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace;",
    )
  })
})

describe('chart colours follow the theme through variables', () => {
  it('light and dark each define the axis-label and grid colours', () => {
    expect(block(':root')).toContain('--chart-axis-text: #475569;')
    expect(block(':root')).toContain('--chart-grid: #e2e8f0;')
    expect(block('.dark')).toContain('--chart-axis-text: #cbd5e1;')
    expect(block('.dark')).toContain('--chart-grid: #334155;')
  })

  it('the chart asks for those variables rather than fixed colours', () => {
    expect(chartSource.match(/fill: 'var\(--chart-axis-text\)'/g)).toHaveLength(2) // both axes
    expect(chartSource).toContain('stroke="var(--chart-grid)"')
    // no axis or grid colour is hard-coded where the theme could not reach it
    expect(chartSource).not.toMatch(/tick=\{\{[^}]*fill: '#/)
    expect(chartSource).not.toMatch(/<CartesianGrid[^>]*stroke="#/)
  })
})

describe('the stylesheet is built from the source folder only', () => {
  // Left to itself Tailwind also reads the project's documents, and words in
  // them that look like class names once added rules nothing used.
  it('Tailwind is pointed at src/', () => {
    expect(css).toContain("@import 'tailwindcss' source('../src');")
    expect(css).not.toMatch(/@import 'tailwindcss';/)
  })
})
