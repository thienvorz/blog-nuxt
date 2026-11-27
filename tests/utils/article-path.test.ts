import { describe, expect, it } from 'vitest'

import { articleIdFromParam, articlePath, articleRedirectPath } from '../../app/utils/article-path'

describe('articleIdFromParam', () => {
  it.each([
    ['4', 4],
    ['4-x', 4],
    ['4-', 4],
    ['4-nuxt-and-vuejs', 4],
    ['12-hoc-rails-co-ban', 12],
    ['9007199254740991', Number.MAX_SAFE_INTEGER],
    ['9007199254740991-slug', Number.MAX_SAFE_INTEGER],
  ])('reads %s as %d', (param, expected) => {
    expect(articleIdFromParam(param)).toBe(expected)
  })

  it.each([
    'abc',
    '0',
    '0-x',
    '05',
    '4abc',
    '-4',
    '',
    ' 4',
    'new',
    '9007199254740992', // MAX_SAFE_INTEGER + 1: Rails accepts it, a JS number can't hold it
    '9'.repeat(19), // the most Rails' format allows, still unsafe
    '1'.repeat(20), // too long for Rails too
  ])('refuses %j', (param) => {
    expect(articleIdFromParam(param)).toBeNull()
  })

  it.each([undefined, null, 4, ['4']])('refuses the non-string %j', (param) => {
    expect(articleIdFromParam(param)).toBeNull()
  })
})

describe('articlePath', () => {
  it('uses path_param from the API', () => {
    expect(articlePath({ path_param: '4-nuxt-and-vuejs' })).toBe('/articles/4-nuxt-and-vuejs')
  })
})

describe('articleRedirectPath', () => {
  const article = { path_param: '4-nuxt-and-vuejs' }

  it('does not redirect when the param is already path_param', () => {
    expect(articleRedirectPath('4-nuxt-and-vuejs', article, { a: '1' }, '#comments')).toBeNull()
  })

  it('does not redirect before the article has loaded (or after a 404)', () => {
    expect(articleRedirectPath('4', null)).toBeNull()
    expect(articleRedirectPath('4', undefined)).toBeNull()
  })

  it.each(['4', '4-', '4-old-title', '4-NUXT-AND-VUEJS'])('redirects %s to path_param', (param) => {
    expect(articleRedirectPath(param, article)).toEqual({ path: '/articles/4-nuxt-and-vuejs', query: {}, hash: '' })
  })

  it('keeps the query and the hash', () => {
    expect(articleRedirectPath('4', article, { utm_source: 'x', tag: ['a', 'b'] }, '#comments')).toEqual({
      path: '/articles/4-nuxt-and-vuejs',
      query: { utm_source: 'x', tag: ['a', 'b'] },
      hash: '#comments',
    })
  })
})
