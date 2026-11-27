import { describe, expect, it } from 'vitest'

import { toApiError } from '../../app/utils/api-errors'
import { WAKING_UP_MESSAGE, isUnavailableStatus } from '../../shared/utils/api-unavailable'

describe('isUnavailableStatus', () => {
  it('is true when Rails did not answer (502, 503, 504)', () => {
    expect([502, 503, 504].map(isUnavailableStatus)).toEqual([true, true, true])
  })

  it('is false for answers from Rails and for a network error', () => {
    for (const status of [200, 400, 401, 403, 404, 422, 500, null, undefined]) {
      expect(isUnavailableStatus(status), String(status)).toBe(false)
    }
  })
})

describe('toApiError while Render wakes up', () => {
  it('uses the proxy’s Rails-format message', () => {
    const error = { statusCode: 504, data: { errors: { base: [WAKING_UP_MESSAGE] } } }
    expect(toApiError(error)).toMatchObject({ status: 504, message: WAKING_UP_MESSAGE })
  })

  it('says "waking up" for a 503 or 504 without a Rails body (e.g. an HTML page)', () => {
    expect(toApiError({ statusCode: 503, data: '<html>…</html>' }).message).toBe(WAKING_UP_MESSAGE)
    expect(toApiError({ statusCode: 504 }).message).toBe(WAKING_UP_MESSAGE)
  })
})
