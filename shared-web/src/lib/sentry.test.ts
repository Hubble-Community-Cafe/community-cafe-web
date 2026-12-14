import { afterEach, describe, expect, it, vi } from 'vitest'
import { eventFiltersIntegration } from '@sentry/browser'
import type { BrowserOptions, ErrorEvent, Event } from '@sentry/browser'
const reloading = vi.hoisted(() => ({ value: false }))
vi.mock('./chunkReload', () => ({ isReloadingForNewBuild: () => reloading.value }))

import { initSentry, isInjectedScriptError, sentryRelease, SENTRY_DENY_URLS, SENTRY_IGNORE_ERRORS } from './sentry'

/** Stands in for @sentry/browser: the integration has the shape the real one returns, hooks unused. */
function fakeSdk() {
  return {
    init: vi.fn(),
    browserTracingIntegration: vi.fn(() => ({ name: 'BrowserTracing', setup: () => {}, afterAllSetup: () => {} })),
  }
}

const base = { project: 'community-cafe-public-meteor', version: '1.4.5', environment: 'production' }

/** Run an event through Sentry's own inbound filter with our lists, as the SDK does before sending. */
function isDropped(event: Event): boolean {
  const filter = eventFiltersIntegration({ denyUrls: SENTRY_DENY_URLS, ignoreErrors: SENTRY_IGNORE_ERRORS })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (filter as any).processEvent(event, {}, { getOptions: () => ({}) }) === null
}

function errorEvent(value: string, filename = 'https://meteor.cafe/assets/index-abc.js'): Event {
  return {
    exception: {
      values: [{ type: 'Error', value, stacktrace: { frames: [{ filename, function: 'f' }] } }],
    },
  }
}

describe('sentryRelease', () => {
  it('prefixes the version with the project slug', () => {
    expect(sentryRelease('community-cafe-admin', '1.4.5')).toBe('community-cafe-admin@1.4.5')
  })
})

describe('initSentry', () => {
  it('starts Sentry with the release, environment and filters', () => {
    const sdk = fakeSdk()

    expect(initSentry(sdk, { ...base, dsn: 'https://key@sentry.example/1' })).toBe(true)
    expect(sdk.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: 'https://key@sentry.example/1',
        environment: 'production',
        release: 'community-cafe-public-meteor@1.4.5',
        denyUrls: SENTRY_DENY_URLS,
        ignoreErrors: SENTRY_IGNORE_ERRORS,
      }),
    )
  })

  it.each([undefined, '', '__SENTRY_DSN__'])('stays off when the DSN is %j', (dsn) => {
    const sdk = fakeSdk()

    expect(initSentry(sdk, { ...base, dsn })).toBe(false)
    expect(sdk.init).not.toHaveBeenCalled()
  })
})

describe('noise filters', () => {
  it('drops the Safari extension messaging error', () => {
    expect(isDropped(errorEvent('Invalid call to runtime.sendMessage(). Tab not found.'))).toBe(true)
  })

  it('drops the Chrome extension messaging error', () => {
    expect(
      isDropped(errorEvent('Could not establish connection. Receiving end does not exist.')),
    ).toBe(true)
  })

  it.each([
    'safari-web-extension://ABC/content.js',
    'chrome-extension://abc/inject.js',
    'moz-extension://abc/content.js',
  ])('drops errors thrown from %s', (filename) => {
    expect(isDropped(errorEvent('Something broke', filename))).toBe(true)
  })

  it('drops the Array.prototype.at error from outdated engines (a scraper inside web-vitals)', () => {
    expect(isDropped(errorEvent('this.o.at is not a function'))).toBe(true)
  })

  it('keeps errors from our own bundle', () => {
    expect(isDropped(errorEvent('Cannot read properties of undefined'))).toBe(false)
  })

  it('keeps API failures whose cause is a browser network error', () => {
    const event: Event = {
      exception: {
        values: [
          { type: 'TypeError', value: 'Failed to fetch' },
          { type: 'ApiError', value: 'Request failed to reach the API for /api/menu' },
        ],
      },
    }
    expect(isDropped(event)).toBe(false)
  })
})

describe('isInjectedScriptError', () => {
  function framesEvent(filenames: (string | undefined)[]): Event {
    return {
      exception: {
        values: [{
          type: 'RangeError',
          value: 'Maximum call stack size exceeded.',
          stacktrace: { frames: filenames.map((filename) => ({ filename, function: 'Ak', lineno: 235 })) },
        }],
      },
    }
  }

  it.each([
    ['the page path', ['/cafe/menu', '/cafe/menu']],
    ['the full page URL', ['https://hubble.cafe/cafe/menu']],
    ['no file at all', ['undefined']],
    ['missing filenames', [undefined]],
  ])('flags a stack that only points at %s', (_label, filenames) => {
    expect(isInjectedScriptError(framesEvent(filenames))).toBe(true)
  })

  it('keeps a stack with any frame from one of our script files', () => {
    expect(isInjectedScriptError(framesEvent(['/cafe/menu', 'https://hubble.cafe/assets/index-jVEqjCho.js']))).toBe(false)
    expect(isInjectedScriptError(framesEvent(['https://hubble.cafe/config.js?v=2']))).toBe(false)
  })

  it('keeps events without a stack, so nothing is dropped on a guess', () => {
    expect(isInjectedScriptError({ exception: { values: [{ type: 'Error', value: 'Na' }] } })).toBe(false)
    expect(isInjectedScriptError({ message: 'hello' })).toBe(false)
  })

  it('is applied before sending', () => {
    const sdk = fakeSdk()
    initSentry(sdk, { ...base, dsn: 'https://key@sentry.example/1' })
    const { beforeSend } = sdk.init.mock.calls[0][0] as BrowserOptions
    const hint = {}

    expect(beforeSend!(framesEvent(['/cafe/menu']) as ErrorEvent, hint)).toBeNull()
    const ours = framesEvent(['https://hubble.cafe/assets/index-abc.js']) as ErrorEvent
    expect(beforeSend!(ours, hint)).toBe(ours)
  })
})

describe('beforeSend during a reload for a new build', () => {
  afterEach(() => { reloading.value = false })

  it('drops every event once installChunkReload has started reloading the page', () => {
    const sdk = fakeSdk()
    initSentry(sdk, { ...base, dsn: 'https://key@sentry.example/1' })
    const { beforeSend } = sdk.init.mock.calls[0][0] as BrowserOptions
    const ours = errorEvent("undefined is not an object (evaluating 'e._result.default')") as ErrorEvent

    expect(beforeSend!(ours, {})).toBe(ours)
    reloading.value = true
    expect(beforeSend!(ours, {})).toBeNull()
  })
})
