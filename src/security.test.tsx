import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import App from './App'
import { DEFAULT_RATES_2026, DEFAULT_RATES_2027 } from './engine/defaultRates'
import { DEFAULT_BUDGET } from './engine/budget'
import { sanitizeRates } from './state/useRates'
import { sanitizeBudget } from './state/useBudget'
import { decodeInputs } from './lib/shareUrl'
import { sanitizeAmount } from './lib/format'
import { MAX_AMOUNT } from './lib/limits'

// Hostile input. Two things reach the app from outside the page: the query
// string of a link someone else made, and whatever sits in this browser's
// storage (which every page on the same host can write). Neither may be able
// to break the page, freeze it, or put markup of its own on screen.

const setUrl = (rest: string) => window.history.replaceState({}, '', `/take-home-pay/${rest}`)

/** The page drew both tabs and every figure on screen is a real amount. */
function expectHealthyPage() {
  expect(screen.getByRole('heading', { name: 'Take-Home Pay Calculator' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('tab', { name: 'Calculator' })) // a link may open on Budget
  expect(screen.getByRole('region', { name: 'Results by location' })).toBeInTheDocument()
  expect(document.body.textContent).not.toMatch(/NaN|Infinity|undefined|∞/)
  fireEvent.click(screen.getByRole('tab', { name: 'Budget' }))
  expect(screen.getByRole('region', { name: 'Budget by period' })).toBeInTheDocument()
  expect(document.body.textContent).not.toMatch(/NaN|Infinity|undefined|∞/)
}

const HOSTILE_VALUES = [
  '1e308',
  '9'.repeat(400),
  '1e999',
  '-1',
  'NaN',
  'Infinity',
  '0x7fffffff',
  '1e21',
  '99999999999999999999',
  '<script>alert(1)</script>',
  '"><img src=x onerror=alert(1)>',
  'javascript:alert(1)',
  '%00',
  '__proto__',
  '',
]

const PARAMS = [
  'g',
  'b',
  'rsu',
  'rsg',
  'rsn',
  'rsy',
  'k',
  'hsa',
  'fsa',
  'dc',
  'ira',
  'o',
  'mr',
  'mu',
  'pp',
  'med',
  'den',
  'vis',
  'mi',
  'pt',
  'ch',
  'oi',
  'fs',
  'it',
  'rsm',
  'rst',
  'rsc',
  'y',
]

describe('hostile share links', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it.each(HOSTILE_VALUES)('every field set to %j', (value) => {
    const query = PARAMS.map((p) => `${p}=${encodeURIComponent(value)}`).join('&')
    setUrl(`?${query}&it=1&rsm=1`)
    render(<App />)
    expectHealthyPage()
  })

  it.each(HOSTILE_VALUES)(
    'every field set to %j, in a link that carries them after the "#"',
    (value) => {
      const query = PARAMS.map((p) => `${p}=${encodeURIComponent(value)}`).join('&')
      setUrl(`#?${query}&it=1&rsm=1`)
      render(<App />)
      expectHealthyPage()
    },
  )

  it.each([
    '#<img src=x onerror=alert(1)>',
    '#budget?<script>alert(1)</script>',
    '#?' + '?'.repeat(5000),
    '#' + 'a'.repeat(100000),
    '#__proto__?__proto__[polluted]=1',
    '#budget?g=1e308#?g=5',
  ])('a hostile address after the "#": %s', (hash) => {
    setUrl(hash)
    render(<App />)
    expect(document.querySelector('img, [onerror]')).toBeNull()
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expectHealthyPage()
  })

  it('very large amounts in every money field at once', () => {
    setUrl(
      '?g=1e300&b=1e300&rsu=1e300&rsg=1e300&k=1e300&hsa=1e300&med=1e300&den=1e300&vis=1e300&mi=1e300&pt=1e300&ch=1e300&oi=1e300&mr=1e300&mu=1e300&it=1&rsm=1',
    )
    render(<App />)
    expectHealthyPage()
  })

  it('a schedule with a million percentages does not hang the page', () => {
    setUrl(`?g=100000&rsm=1&rsg=50000&rst=c&rsc=${Array(1_000_000).fill('50').join('-')}`)
    const started = performance.now()
    render(<App />)
    // a real hang would run for minutes; the bound is loose so a busy machine passes
    expect(performance.now() - started).toBeLessThan(15000)
    expectHealthyPage()
  })

  it('markup in a link is never turned into elements', () => {
    setUrl(
      `?g=${encodeURIComponent('<img src=x onerror=alert(1)>')}&fs=${encodeURIComponent('<script>alert(1)</script>')}&rst=${encodeURIComponent('<svg onload=alert(1)>')}`,
    )
    render(<App />)
    expect(document.querySelector('img')).toBeNull()
    expect(document.querySelector('[onerror], [onload]')).toBeNull()
    expect(document.body.innerHTML).not.toContain('alert(1)')
  })

  it('a link cannot add properties to every object in the page', () => {
    setUrl('?__proto__[polluted]=1&constructor[prototype][polluted]=1&g=100000')
    render(<App />)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expectHealthyPage()
  })
})

const HOSTILE_STORED = [
  'not json',
  'null',
  '42',
  '"text"',
  '[]',
  '{}',
  '{"__proto__":{"polluted":1}}',
  '{"federal":[null],"nyState":[null],"nycResident":[null],"caState":[null],"params":{}}',
  '{"federal":[{}],"nyState":[{}],"nycResident":[{}],"caState":[{}],"params":{}}',
  '{"federal":"x","nyState":1,"nycResident":true,"caState":null,"params":[]}',
  '{"federal":[{"singleThreshold":"<b>x</b>","marriedThreshold":"y","rate":"z"}],"nyState":[],"nycResident":[],"caState":[],"params":{"ssWageBase":"<img src=x onerror=alert(1)>"}}',
  '{"federal":[{"singleThreshold":-5,"marriedThreshold":1e999,"rate":-3}],"nyState":[],"nycResident":[],"caState":[],"params":{"ssRate":1e308,"medicareRate":-1}}',
  '{"federal":[],"nyState":[],"nycResident":[],"caState":[],"params":{"fedStdDeduction":"oops","caExemptionCredit":null,"addlMedicareThreshold":7}}',
  '{"city":"<script>alert(1)</script>","mode":{"a":1},"housingPct":"1e999","expenses":{"debt":"<img src=x onerror=alert(1)>","savings":1e308},"mortgage":{"homePrice":1e308,"termYears":1e9,"ratePct":1e308},"moveIn":[]}',
  '{"city":"nyc","housingPct":1e308,"expenses":{"utilities":1e308,"groceries":1e308,"transport":1e308,"insurance":1e308,"debt":1e308,"savings":1e308,"other":1e308},"moveIn":{"deposit":1e308,"movers":1e308,"brokerFee":1e308,"other":1e308},"mode":"buy","mortgage":{"homePrice":1e308,"downPaymentPct":1e308,"ratePct":1e308,"termYears":1e308,"propertyTaxRatePct":1e308,"insuranceAnnual":1e308,"hoaMonthly":1e308,"pmiRatePct":1e308}}',
]

const KEYS = ['thp.rates.v1', 'thp.rates.2027.v1', 'thp.budget.v1', 'thp.taxYear', 'thp.theme']

describe('hostile saved data', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
    document.documentElement.classList.remove('dark')
  })
  afterEach(() => {
    setUrl('')
    document.documentElement.classList.remove('dark')
  })

  it.each(HOSTILE_STORED)('every saved item set to %s', (stored) => {
    for (const key of KEYS) localStorage.setItem(key, stored)
    render(<App />)
    document.querySelectorAll('details').forEach((d) => (d.open = true))
    expectHealthyPage()
    expect(document.querySelector('img, script[src], [onerror], [onload]')).toBeNull()
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('a rate table with tens of thousands of brackets does not hang the page', () => {
    const bracket = '{"singleThreshold":0,"marriedThreshold":0,"rate":0.1}'
    const huge = `[${Array(40_000).fill(bracket).join(',')}]` // about 2 MB, the most storage holds twice
    const stored = `{"federal":${huge},"nyState":[],"nycResident":[],"caState":[],"params":{}}`
    localStorage.setItem('thp.rates.v1', stored)
    localStorage.setItem('thp.rates.2027.v1', stored)
    const started = performance.now()
    render(<App />)
    expect(performance.now() - started).toBeLessThan(15000)
    expectHealthyPage()
  })
})

describe('what the checks keep and what they bound', () => {
  beforeEach(() => {
    localStorage.clear()
    setUrl('')
  })
  afterEach(() => setUrl(''))

  it('the default rate tables pass through unchanged, for both years', () => {
    for (const defaults of [DEFAULT_RATES_2026, DEFAULT_RATES_2027]) {
      expect(sanitizeRates(JSON.parse(JSON.stringify(defaults)), defaults)).toEqual(defaults)
    }
  })

  it('a real edit to a rate table and a parameter is kept', () => {
    const edited = structuredClone(DEFAULT_RATES_2026)
    edited.federal[3].rate = 0.3
    edited.caState[2].singleThreshold = 26000
    edited.params.ssWageBase = 190000
    edited.params.fedStdDeduction = { single: 17000, married: 34000 }
    edited.params.nyPflAnnualCap = 0
    expect(sanitizeRates(JSON.parse(JSON.stringify(edited)), DEFAULT_RATES_2026)).toEqual(
      edited,
    )
  })

  it('a table saved before a parameter existed gets that parameter’s default', () => {
    const old = JSON.parse(JSON.stringify(DEFAULT_RATES_2026))
    delete old.params.saltCap
    delete old.params.caItemizedLimitThreshold
    expect(sanitizeRates(old, DEFAULT_RATES_2026)).toEqual(DEFAULT_RATES_2026)
  })

  it('one bad table or parameter is replaced; the good ones beside it are kept', () => {
    const mixed = JSON.parse(JSON.stringify(DEFAULT_RATES_2026))
    mixed.federal[3].rate = 0.3 // a real edit
    mixed.nyState = [{ singleThreshold: 0, marriedThreshold: 0, rate: 'high' }]
    mixed.params.ssRate = -1
    mixed.params.medicareRate = 0.02 // a real edit
    mixed.params.surprise = '<img src=x onerror=alert(1)>'
    const clean = sanitizeRates(mixed, DEFAULT_RATES_2026)
    expect(clean.federal[3].rate).toBe(0.3)
    expect(clean.nyState).toEqual(DEFAULT_RATES_2026.nyState)
    expect(clean.params.ssRate).toBe(DEFAULT_RATES_2026.params.ssRate)
    expect(clean.params.medicareRate).toBe(0.02)
    expect(clean.params).not.toHaveProperty('surprise')
  })

  it('rates stop at 100% and amounts at a trillion', () => {
    const wild = JSON.parse(JSON.stringify(DEFAULT_RATES_2026))
    wild.federal[0].rate = 0.99
    wild.federal[1].singleThreshold = 5e15
    wild.params.ssRate = 7
    wild.params.ssWageBase = 5e15
    const clean = sanitizeRates(wild, DEFAULT_RATES_2026)
    expect(clean.federal[0].rate).toBe(0.99)
    expect(clean.federal[1].singleThreshold).toBe(MAX_AMOUNT)
    expect(clean.params.ssRate).toBe(1)
    expect(clean.params.ssWageBase).toBe(MAX_AMOUNT)
  })

  it('a share link’s numbers stop at a trillion; ordinary ones are untouched', () => {
    const wild = decodeInputs('?g=1e300&b=5e15&k=24500&mr=50&med=45.5')!
    expect(wild.grossSalary).toBe(MAX_AMOUNT)
    expect(wild.bonus).toBe(MAX_AMOUNT)
    expect(wild.contrib401k).toBe(24500)
    expect(wild.matchRatePct).toBe(50)
    expect(wild.medicalPremium).toBe(45.5)
  })

  it('a typed amount stops at a trillion', () => {
    expect(sanitizeAmount('9'.repeat(30))).toBe(MAX_AMOUNT)
    expect(sanitizeAmount('$1,234,567.89')).toBe(1234567.89)
    expect(sanitizeAmount('1e999')).toBe(1999) // letters are dropped, as before
  })

  it('a saved budget’s rates and term are bounded', () => {
    const clean = sanitizeBudget({
      mode: 'buy',
      mortgage: {
        homePrice: 5e15,
        ratePct: 5000,
        termYears: 1e9,
        propertyTaxRatePct: 400,
        pmiRatePct: 101,
      },
      expenses: { debt: 5e15 },
    })
    expect(clean.mortgage.homePrice).toBe(MAX_AMOUNT)
    expect(clean.mortgage.ratePct).toBe(100)
    expect(clean.mortgage.termYears).toBe(100)
    expect(clean.mortgage.propertyTaxRatePct).toBe(100)
    expect(clean.mortgage.pmiRatePct).toBe(100)
    expect(clean.expenses.debt).toBe(MAX_AMOUNT)
  })

  it('an ordinary saved budget is untouched', () => {
    const saved = {
      ...DEFAULT_BUDGET,
      city: 'sfBay' as const,
      mode: 'buy' as const,
      housingPct: 0.33,
      mortgage: {
        ...DEFAULT_BUDGET.mortgage,
        homePrice: 850000,
        ratePct: 6.375,
        termYears: 15,
      },
      expenses: { ...DEFAULT_BUDGET.expenses, debt: 450.5 },
    }
    expect(sanitizeBudget(JSON.parse(JSON.stringify(saved)))).toEqual(saved)
  })
})
