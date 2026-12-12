import { describe, it, expect } from 'vitest'
import { encodeInputs, decodeInputs, decodeTaxYear, buildShareUrl } from './shareUrl'
import { DEFAULT_INPUTS } from '../engine/defaultRates'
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
