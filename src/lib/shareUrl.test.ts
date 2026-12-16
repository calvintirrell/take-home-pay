import { describe, it, expect } from 'vitest'
import { encodeInputs, decodeInputs, decodeTaxYear, buildShareUrl } from './shareUrl'
import { DEFAULT_INPUTS, NO_ITEMIZED, NO_MATCH, NO_PREMIUMS } from '../engine/defaultRates'
import type { Inputs } from '../engine/types'

describe('shareUrl encode/decode', () => {
  it('round-trips the default inputs', () => {
    const decoded = decodeInputs('?' + encodeInputs(DEFAULT_INPUTS))
    expect(decoded).toEqual(DEFAULT_INPUTS)
  })

  it('round-trips a custom MFJ scenario', () => {
    const inputs: Inputs = {
      grossSalary: 260000,
      bonus: 0,
      rsuVest: 0,
      ...NO_ITEMIZED,
      ...NO_MATCH,
      ...NO_PREMIUMS,
      filingStatus: 'Married Filing Jointly',
      contrib401k: 24500,
      hsa: 8750,
      healthFsa: 1000,
      dependentCareFsa: 5000,
      traditionalIra: 0,
      otherPreTax: 340,
    }
    expect(decodeInputs('?' + encodeInputs(inputs))).toEqual(inputs)
  })

  it('returns null when no relevant params are present', () => {
    expect(decodeInputs('')).toBeNull()
    expect(decodeInputs('?utm_source=foo')).toBeNull()
  })

  it('fills missing fields from defaults and ignores invalid numbers', () => {
    const decoded = decodeInputs('?g=200000&k=abc')
    expect(decoded).not.toBeNull()
    expect(decoded!.grossSalary).toBe(200000)
    expect(decoded!.contrib401k).toBe(DEFAULT_INPUTS.contrib401k) // "abc" ignored
    expect(decoded!.filingStatus).toBe('Single') // default when fs absent
  })

  it('encodes filing status compactly', () => {
    expect(encodeInputs({ ...DEFAULT_INPUTS, filingStatus: 'Single' })).toContain('fs=s')
    expect(
      encodeInputs({ ...DEFAULT_INPUTS, filingStatus: 'Married Filing Jointly' }),
    ).toContain('fs=m')
  })
})

describe('tax year in share links', () => {
  it('encodes the year as y, defaulting to 2026', () => {
    expect(new URLSearchParams(encodeInputs(DEFAULT_INPUTS)).get('y')).toBe('2026')
    expect(new URLSearchParams(encodeInputs(DEFAULT_INPUTS, 2026)).get('y')).toBe('2026')
    expect(new URLSearchParams(encodeInputs(DEFAULT_INPUTS, 2027)).get('y')).toBe('2027')
  })

  it('round-trips the year alongside the inputs', () => {
    const qs = '?' + encodeInputs({ ...DEFAULT_INPUTS, grossSalary: 321000 }, 2027)
    expect(decodeTaxYear(qs)).toBe(2027)
    expect(decodeInputs(qs)).toEqual({ ...DEFAULT_INPUTS, grossSalary: 321000 })
    expect(decodeTaxYear('?' + encodeInputs(DEFAULT_INPUTS, 2026))).toBe(2026)
  })

  it('returns null when the link carries nothing of ours', () => {
    expect(decodeTaxYear('')).toBeNull()
    expect(decodeTaxYear('?utm_source=foo')).toBeNull()
  })

  it('treats a link with inputs but no year as 2026 (links made before the switch)', () => {
    expect(decodeTaxYear('?g=120000&fs=s&k=0&hsa=0')).toBe(2026)
  })

  it.each(['2025', '2028', 'abc', '', '2027.5', '-2027'])(
    'falls back to 2026 for an unsupported year %j',
    (bad) => {
      expect(decodeTaxYear(`?y=${bad}`)).toBe(2026)
      expect(decodeTaxYear(`?g=1000&y=${bad}`)).toBe(2026)
    },
  )

  it('a year-only link still decodes: default inputs, that year', () => {
    expect(decodeTaxYear('?y=2027')).toBe(2027)
    expect(decodeInputs('?y=2027')).toBeNull() // App falls back to DEFAULT_INPUTS
  })

  it('buildShareUrl puts the year in an absolute URL on the current page', () => {
    const url = new URL(buildShareUrl(DEFAULT_INPUTS, 2027))
    expect(url.origin).toBe(window.location.origin)
    expect(url.pathname).toBe(window.location.pathname)
    expect(url.searchParams.get('y')).toBe('2027')
    expect(url.searchParams.get('g')).toBe('180000')
  })
})

describe('bonus and RSUs in share links', () => {
  it('encodes them as b and rsu', () => {
    const p = new URLSearchParams(
      encodeInputs({ ...DEFAULT_INPUTS, bonus: 20000, rsuVest: 60000 }),
    )
    expect(p.get('b')).toBe('20000')
    expect(p.get('rsu')).toBe('60000')
  })

  it('round-trips them with everything else', () => {
    const inputs: Inputs = {
      grossSalary: 250000,
      bonus: 50000,
      rsuVest: 150000,
      ...NO_ITEMIZED,
      ...NO_MATCH,
      ...NO_PREMIUMS,
      filingStatus: 'Married Filing Jointly',
      contrib401k: 25500,
      hsa: 9000,
      healthFsa: 3500,
      dependentCareFsa: 7500,
      traditionalIra: 0,
      otherPreTax: 350,
    }
    expect(decodeInputs('?' + encodeInputs(inputs, 2027))).toEqual(inputs)
  })

  it('defaults both to 0 for links that do not carry them', () => {
    const decoded = decodeInputs('?g=200000&fs=s&k=1000')
    expect(decoded!.bonus).toBe(0)
    expect(decoded!.rsuVest).toBe(0)
  })

  it('a link with only a bonus is still recognised as ours', () => {
    const decoded = decodeInputs('?b=12000')
    expect(decoded).toEqual({ ...DEFAULT_INPUTS, bonus: 12000 })
    expect(decodeTaxYear('?rsu=5000')).toBe(2026)
  })

  it.each(['abc', '-5', 'NaN', 'Infinity'])('ignores an invalid amount %j', (bad) => {
    const decoded = decodeInputs(`?g=100000&b=${bad}&rsu=${bad}`)
    expect(decoded!.bonus).toBe(0)
    expect(decoded!.rsuVest).toBe(0)
  })
})

describe('itemized deductions in share links', () => {
  const homeowner: Inputs = {
    ...DEFAULT_INPUTS,
    itemize: true,
    mortgageInterest: 18000,
    propertyTax: 9000,
    charitable: 3000,
    otherItemized: 750,
  }

  it('encodes the switch as it=1/0 and the four amounts', () => {
    const on = new URLSearchParams(encodeInputs(homeowner))
    expect(on.get('it')).toBe('1')
    expect(on.get('mi')).toBe('18000')
    expect(on.get('pt')).toBe('9000')
    expect(on.get('ch')).toBe('3000')
    expect(on.get('oi')).toBe('750')
    expect(new URLSearchParams(encodeInputs(DEFAULT_INPUTS)).get('it')).toBe('0')
  })

  it('round-trips them', () => {
    expect(decodeInputs('?' + encodeInputs(homeowner, 2027))).toEqual(homeowner)
    const off = { ...homeowner, itemize: false }
    expect(decodeInputs('?' + encodeInputs(off))).toEqual(off)
  })

  it('defaults to off with zero amounts for links that do not carry them', () => {
    const decoded = decodeInputs('?g=200000&fs=s&k=1000')
    expect(decoded).toMatchObject(NO_ITEMIZED)
  })

  it.each(['0', 'true', 'yes', '', '2'])(
    'only it=1 turns itemizing on (it=%j stays off)',
    (v) => {
      expect(decodeInputs(`?g=100000&it=${v}`)!.itemize).toBe(false)
    },
  )

  it('a link with only itemized params is still recognised as ours', () => {
    expect(decodeInputs('?it=1&mi=5000')).toEqual({
      ...DEFAULT_INPUTS,
      itemize: true,
      mortgageInterest: 5000,
    })
    expect(decodeTaxYear('?it=1')).toBe(2026)
  })

  it('ignores invalid amounts', () => {
    const decoded = decodeInputs('?it=1&mi=abc&pt=-4&ch=NaN&oi=Infinity')
    expect(decoded).toMatchObject({ ...NO_ITEMIZED, itemize: true })
  })

  it('the short keys are all distinct', () => {
    const keys = [...new URLSearchParams(encodeInputs(homeowner, 2027)).keys()]
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys).toHaveLength(22) // y, fs, it, pp, 13 amounts, 2 match percentages, 3 premiums
  })
})

describe('employer match in share links', () => {
  const matched: Inputs = { ...DEFAULT_INPUTS, matchRatePct: 50, matchUpToPct: 6 }

  it('encodes the two percentages as mr and mu', () => {
    const p = new URLSearchParams(encodeInputs(matched))
    expect(p.get('mr')).toBe('50')
    expect(p.get('mu')).toBe('6')
    const none = new URLSearchParams(encodeInputs(DEFAULT_INPUTS))
    expect(none.get('mr')).toBe('0')
    expect(none.get('mu')).toBe('0')
  })

  it('round-trips them, fractions included', () => {
    expect(decodeInputs('?' + encodeInputs(matched, 2027))).toEqual(matched)
    const odd = { ...DEFAULT_INPUTS, matchRatePct: 62.5, matchUpToPct: 4.5 }
    expect(decodeInputs('?' + encodeInputs(odd))).toEqual(odd)
  })

  it('links without them open with no match', () => {
    expect(decodeInputs('?g=200000&fs=s&k=1000')).toMatchObject(NO_MATCH)
  })

  it('a link with only match params is still recognised as ours', () => {
    expect(decodeInputs('?mr=100&mu=4')).toEqual({
      ...DEFAULT_INPUTS,
      matchRatePct: 100,
      matchUpToPct: 4,
    })
    expect(decodeTaxYear('?mr=100')).toBe(2026)
  })

  it('ignores invalid percentages', () => {
    expect(decodeInputs('?g=100000&mr=abc&mu=-3')).toMatchObject(NO_MATCH)
  })
})

describe('premiums and pay schedule in share links', () => {
  const insured: Inputs = {
    ...DEFAULT_INPUTS,
    payPeriods: 24,
    medicalPremium: 45,
    dentalPremium: 9.5,
    visionPremium: 3.5,
  }

  it('encodes the schedule as pp and the premiums as med, den, vis', () => {
    const p = new URLSearchParams(encodeInputs(insured))
    expect(p.get('pp')).toBe('24')
    expect(p.get('med')).toBe('45')
    expect(p.get('den')).toBe('9.5')
    expect(p.get('vis')).toBe('3.5')
    expect(new URLSearchParams(encodeInputs(DEFAULT_INPUTS)).get('pp')).toBe('26')
  })

  it('round-trips them on every schedule', () => {
    for (const payPeriods of [12, 24, 26, 52] as const) {
      const inputs = { ...insured, payPeriods }
      expect(decodeInputs('?' + encodeInputs(inputs, 2027))).toEqual(inputs)
    }
  })

  it('links without them open with no premiums, paid every two weeks', () => {
    expect(decodeInputs('?g=200000&fs=s&k=1000')).toMatchObject(NO_PREMIUMS)
  })

  it.each(['0', '1', '13', '25', '365', '-26', '26.5', 'abc', ''])(
    'an unknown schedule (pp=%j) falls back to every two weeks',
    (v) => {
      expect(decodeInputs(`?g=100000&pp=${v}`)!.payPeriods).toBe(26)
    },
  )

  it('a link with only premium params is still recognised as ours', () => {
    expect(decodeInputs('?med=45')).toEqual({ ...DEFAULT_INPUTS, medicalPremium: 45 })
    expect(decodeInputs('?pp=52')).toEqual({ ...DEFAULT_INPUTS, payPeriods: 52 })
    expect(decodeTaxYear('?pp=52')).toBe(2026)
  })

  it('ignores invalid premiums', () => {
    expect(decodeInputs('?g=100000&med=abc&den=-4&vis=Infinity')).toMatchObject(NO_PREMIUMS)
  })
})
