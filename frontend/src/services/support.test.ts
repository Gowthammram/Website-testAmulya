import { describe, expect, it } from 'vitest'
import { detailToMessage } from './api'
import { describeGeoError, shouldSyncLocation, startLocationWatch } from './geo'
import { FALLBACK_RESOURCES, buildLocalSupportReply } from './support'
import { describeCameraError } from './videoStore'
import { parseRoute, parseTrackToken } from '../hooks/useRoute'
import { buildSmsUrl, buildWhatsAppUrl } from './share'

describe('camera permission denial and other camera errors', () => {
  it('explains a blocked camera and says skipping is fine', () => {
    const message = describeCameraError(new DOMException('denied', 'NotAllowedError'))
    expect(message).toContain('blocked')
    expect(message).toContain('skip')
  })

  it('handles a missing camera and an unknown error', () => {
    expect(describeCameraError(new DOMException('x', 'NotFoundError'))).toContain('No camera')
    expect(describeCameraError(new Error('weird'))).toContain('could not be started')
    expect(describeCameraError(undefined)).toContain('could not be started')
  })
})

describe('location errors', () => {
  it('explains permission denial (code 1)', () => {
    expect(describeGeoError(1)).toContain('blocked')
  })
  it('explains unavailable (2), timeout (3) and unknown codes', () => {
    expect(describeGeoError(2)).toContain('not available')
    expect(describeGeoError(3)).toContain('too long')
    expect(describeGeoError(99)).toContain('could not be found')
  })

  it('throttles live background location updates and handles missing geolocation', () => {
    expect(shouldSyncLocation(null, 1000)).toBe(true)
    expect(shouldSyncLocation(1000, 10_000, 15_000)).toBe(false)
    expect(shouldSyncLocation(1000, 16_000, 15_000)).toBe(true)

    let errMsg = ''
    const stop = startLocationWatch(() => undefined, (msg) => { errMsg = msg })
    expect(errMsg).toContain('does not support location')
    expect(typeof stop).toBe('function')
  })
})

describe('emergency resources', () => {
  it('always include 112 and Tele-MANAS 14416 even without the server', () => {
    const numbers = FALLBACK_RESOURCES.map((r) => r.number)
    expect(numbers).toContain('112')
    expect(numbers).toContain('14416')
  })

  it('gives natural offline replies without falling back to a single error string for greetings', () => {
    expect(buildLocalSupportReply('hey there')).toContain('How are you feeling')
    expect(buildLocalSupportReply('feeling really stressed')).toContain('weighing on you')
  })
})

describe('api error messages', () => {
  it('reads string and validation-style details', () => {
    expect(detailToMessage('Add a trusted contact first.', 'x')).toBe('Add a trusted contact first.')
    expect(detailToMessage([{ msg: 'Value error, consent is required' }], 'x')).toBe('consent is required')
    expect(detailToMessage(null, 'fallback')).toBe('fallback')
  })
})

describe('routing', () => {
  it('maps hashes to pages and defaults to home', () => {
    expect(parseRoute('#/emergency')).toBe('emergency')
    expect(parseRoute('#/account')).toBe('account')
    expect(parseRoute('#/track/abc12345')).toBe('track')
    expect(parseTrackToken('#/track/abc12345')).toBe('abc12345')
    expect(parseRoute('#/nonsense')).toBe('home')
    expect(parseRoute('')).toBe('home')
  })

  it('builds WhatsApp and SMS share links with encoded text', () => {
    expect(buildWhatsAppUrl('+91 98765-43210', 'Hi there')).toBe('https://wa.me/919876543210?text=Hi%20there')
    expect(buildSmsUrl('+91 98765-43210', 'Hi there')).toBe('sms:+919876543210?body=Hi%20there')
  })
})
