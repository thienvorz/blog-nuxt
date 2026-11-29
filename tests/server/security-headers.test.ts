import { describe, expect, it } from 'vitest'

import { SECURITY_HEADERS } from '../../server/utils/security-headers'

describe('SECURITY_HEADERS', () => {
  it('forbids framing by other sites, in old and current browsers', () => {
    expect(SECURITY_HEADERS['x-frame-options']).toBe('SAMEORIGIN')
    expect(SECURITY_HEADERS['content-security-policy']).toBe("frame-ancestors 'self'")
  })

  it('turns off MIME sniffing', () => {
    expect(SECURITY_HEADERS['x-content-type-options']).toBe('nosniff')
  })

  it('sends only the origin as Referer to other sites', () => {
    expect(SECURITY_HEADERS['referrer-policy']).toBe('strict-origin-when-cross-origin')
  })

  it('turns off browser features the app never uses', () => {
    const policy = SECURITY_HEADERS['permissions-policy']!
    for (const feature of ['camera', 'microphone', 'geolocation', 'payment', 'usb']) {
      expect(policy).toContain(`${feature}=()`)
    }
  })

  it('uses lowercase header names, so none is set twice in another case', () => {
    for (const name of Object.keys(SECURITY_HEADERS)) expect(name).toBe(name.toLowerCase())
  })
})
