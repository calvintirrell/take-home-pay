// What the page keeps in its address, and where.
//
// Everything lives after the "#": which tab is open, and (for a share link) the
// numbers of the scenario. A browser never sends that part of an address to the
// server, so a shared scenario's figures stay between the people who have the
// link; they do not pass through the host's logs.
//
//   …/take-home-pay/                    Calculator, starting scenario
//   …/take-home-pay/#budget             Budget tab
//   …/take-home-pay/#?y=2027&g=140000   a shared scenario, Calculator tab
//   …/take-home-pay/#budget?y=2027&…    a shared scenario, Budget tab
//
// Links made before this (numbers after a "?": …/take-home-pay/?y=2027&g=…)
// still open exactly as they did.

export type View = 'calculator' | 'budget'

export interface HashParts {
  view: View
  /** A shared scenario's numbers, without a leading "?"; empty when there are none. */
  query: string
}

/** Split the part of the address after "#" into the tab and the shared numbers. */
export function parseHash(hash: string): HashParts {
  const text = hash.startsWith('#') ? hash.slice(1) : hash
  const cut = text.indexOf('?')
  const name = cut === -1 ? text : text.slice(0, cut)
  return {
    view: name === 'budget' ? 'budget' : 'calculator',
    query: cut === -1 ? '' : text.slice(cut + 1),
  }
}

/** The reverse of parseHash: "", "#budget", "#?numbers" or "#budget?numbers". */
export function formatHash(view: View, query = ''): string {
  const name = view === 'budget' ? 'budget' : ''
  if (!name && !query) return ''
  return `#${name}${query ? `?${query}` : ''}`
}

/**
 * A shared scenario's numbers as a query string ("?y=2027&g=…"), or "" when the
 * address carries none. Numbers after the "#" win; an older link's "?" part is
 * read when there are none there.
 */
export function sharedQuery(
  location: { hash: string; search: string } = window.location,
): string {
  const { query } = parseHash(location.hash)
  return query ? `?${query}` : location.search
}

/** The numbers a share link carries, whichever of the two forms it is in. */
export function sharedParamsOf(link: string): URLSearchParams {
  const url = new URL(link)
  return new URLSearchParams(sharedQuery(url))
}

/** Reloading goes through here so tests can watch for it. */
export const page = {
  reload: () => window.location.reload(),
}
