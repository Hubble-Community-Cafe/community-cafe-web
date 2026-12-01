import { appVersion } from '../../vite.version.js'

describe('appVersion', () => {
  it('uses APP_VERSION from the build as the app version', () => {
    expect(appVersion('0.0.0', { APP_VERSION: '1.7.0' })).toBe('1.7.0')
  })

  it('falls back to the package.json version without APP_VERSION', () => {
    expect(appVersion('0.0.0', {})).toBe('0.0.0')
    expect(appVersion('0.0.0', { APP_VERSION: '' })).toBe('0.0.0')
  })
})
