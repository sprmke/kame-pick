import { describe, expect, it } from 'vitest'
import { defaultRankFilters, fromRankPayload, toRankPayload } from './rank-filters'

describe('defaultRankFilters', () => {
  it('starts filipino_only and exclude_auto_pass on, with empty optional filters', () => {
    const f = defaultRankFilters()
    expect(f.filipino_only).toBe(true)
    expect(f.exclude_auto_pass).toBe(true)
    expect(f.min_dev_years).toBe('')
    expect(f.has_github).toBe('')
    expect(f.tech_any).toEqual([])
  })
})

describe('fromRankPayload', () => {
  it('fills in every field from a full payload', () => {
    const f = fromRankPayload({
      top_n: 25,
      filipino_only: false,
      exclude_auto_pass: false,
      min_dev_years: 3,
      max_dev_years: '7',
      experience_level: 'senior',
      has_github: true,
      min_github_repos: 2,
      tech_any: ['react', 'vue'],
      tech_all: ['typescript'],
      locations: ['Manila'],
      gender: 'any',
      min_age: 21,
      max_age: 45,
      has_honors: false,
      has_ai_tools: true,
      min_score: 80,
      tiers: ['A', 'B'],
    })
    expect(f.top_n).toBe(25)
    expect(f.filipino_only).toBe(false)
    expect(f.min_dev_years).toBe(3)
    expect(f.max_dev_years).toBe(7) // numeric strings coerce to numbers
    expect(f.has_github).toBe('yes')
    expect(f.has_honors).toBe('no')
    expect(f.tech_any).toEqual(['react', 'vue'])
    expect(f.locations).toEqual(['Manila'])
  })

  it('falls back to defaults for an empty payload, but filipino_only/exclude_auto_pass only turn off on an explicit false', () => {
    const f = fromRankPayload({})
    const def = defaultRankFilters()
    expect(f.report_name).toBe(def.report_name)
    expect(f.experience_level).toBe(def.experience_level)
    expect(f.filipino_only).toBe(true)
    expect(f.exclude_auto_pass).toBe(true)
    expect(f.has_github).toBe('')
    expect(f.tech_any).toEqual([])
  })

  it('drops non-finite numeric fields to empty instead of NaN', () => {
    const f = fromRankPayload({ min_dev_years: 'not-a-number', min_age: null, max_age: undefined })
    expect(f.min_dev_years).toBe('')
    expect(f.min_age).toBe('')
    expect(f.max_age).toBe('')
  })

  it('stringifies array entries that are not already strings', () => {
    const f = fromRankPayload({ tech_any: [1, 'two', true] })
    expect(f.tech_any).toEqual(['1', 'two', 'true'])
  })
})

describe('toRankPayload', () => {
  it('round-trips a filled-in state back to the wire shape, turning empty strings into null', () => {
    const state = fromRankPayload({
      min_dev_years: 2,
      has_github: true,
      has_honors: false,
      min_score: 90,
    })
    const payload = toRankPayload(state)
    expect(payload.min_dev_years).toBe(2)
    expect(payload.has_github).toBe(true)
    expect(payload.has_honors).toBe(false)
    expect(payload.min_score).toBe(90)
    expect(payload.save_run).toBe(false)
  })

  it('turns every still-empty optional field into null, not empty string or undefined', () => {
    const payload = toRankPayload(defaultRankFilters())
    expect(payload.min_dev_years).toBeNull()
    expect(payload.has_github).toBeNull()
    expect(payload.min_github_repos).toBeNull()
    expect(payload.min_age).toBeNull()
    expect(payload.max_age).toBeNull()
    expect(payload.has_honors).toBeNull()
    expect(payload.has_ai_tools).toBeNull()
    expect(payload.min_score).toBeNull()
  })
})
