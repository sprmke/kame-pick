import { describe, expect, it } from 'vitest'
import { parsePerPage, PER_PAGE_OPTIONS } from './candidates-pagination'

describe('parsePerPage', () => {
  it('accepts any value in PER_PAGE_OPTIONS', () => {
    for (const n of PER_PAGE_OPTIONS) {
      expect(parsePerPage(String(n))).toBe(n)
    }
  })

  it('falls back to 15 for an unlisted, missing, or malformed value', () => {
    expect(parsePerPage('15')).toBe(15)
    expect(parsePerPage('100')).toBe(15)
    expect(parsePerPage(undefined)).toBe(15)
    expect(parsePerPage('')).toBe(15)
    expect(parsePerPage('not-a-number')).toBe(15)
  })

  it('rejects a near-miss value instead of rounding it to the nearest option', () => {
    expect(parsePerPage('10.5')).toBe(15)
    expect(parsePerPage('-10')).toBe(15)
  })
})
