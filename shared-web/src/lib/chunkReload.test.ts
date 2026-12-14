import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The reload flag lives in module state (a reload resets it), so each test gets a fresh module.
let installChunkReload: typeof import('./chunkReload').installChunkReload
let isReloadingForNewBuild: typeof import('./chunkReload').isReloadingForNewBuild

function fakeWindow() {
  const listeners: ((event: Event) => void)[] = []
  const store = new Map<string, string>()
  const target = {
    addEventListener: vi.fn((_type: string, listener: (event: Event) => void) => listeners.push(listener)),
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value) },
    },
    location: { reload: vi.fn() },
  }
  const fire = () => {
    const event = new Event('vite:preloadError', { cancelable: true })
    listeners.forEach((l) => l(event))
    return event
  }
  return { target, fire }
}

describe('installChunkReload', () => {
  beforeEach(async () => {
    vi.resetModules()
    ;({ installChunkReload, isReloadingForNewBuild } = await import('./chunkReload'))
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-28T12:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('reloads once when a page chunk of an older build fails to load', () => {
    const { target, fire } = fakeWindow()
    installChunkReload(target as unknown as Window)

    const event = fire()

    expect(target.addEventListener).toHaveBeenCalledWith('vite:preloadError', expect.any(Function))
    expect(target.location.reload).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
  })

  it('lets a second failure right after the reload through, instead of reloading in a loop', () => {
    const { target, fire } = fakeWindow()
    installChunkReload(target as unknown as Window)
    fire()

    vi.advanceTimersByTime(3_000)
    const second = fire()

    expect(target.location.reload).toHaveBeenCalledTimes(1)
    expect(second.defaultPrevented).toBe(false)
  })

  it('reloads again for a later deploy, once the guard window has passed', () => {
    const { target, fire } = fakeWindow()
    installChunkReload(target as unknown as Window)
    fire()

    vi.advanceTimersByTime(60_000)
    fire()

    expect(target.location.reload).toHaveBeenCalledTimes(2)
  })

  it('marks the page as reloading once it starts the reload', () => {
    const { target, fire } = fakeWindow()
    installChunkReload(target as unknown as Window)
    expect(isReloadingForNewBuild()).toBe(false)

    fire()

    expect(isReloadingForNewBuild()).toBe(true)
  })

  it('does not mark the page when it lets a failure through', () => {
    const { target, fire } = fakeWindow()
    target.sessionStorage.setItem('chunkReloadAt', String(Date.now()))
    installChunkReload(target as unknown as Window)

    fire()

    expect(isReloadingForNewBuild()).toBe(false)
  })
})
