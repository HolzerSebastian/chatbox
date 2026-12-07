import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { app, mkdirSync, preflight } = vi.hoisted(() => ({
  app: {
    isPackaged: false,
    setName: vi.fn(),
    getPath: vi.fn(),
    setPath: vi.fn(),
    setAppLogsPath: vi.fn(),
    commandLine: { getSwitchValue: vi.fn() },
  },
  mkdirSync: vi.fn(),
  preflight: {
    launchArguments: null as { userDataDir: string } | null,
    paths: null as { logsDir: string } | null,
  },
}))

vi.mock('electron', () => ({ app }))
vi.mock('node:fs', () => ({ default: { mkdirSync } }))
vi.mock('./qa-preflight', () => ({ CHATBOX_QA_PREFLIGHT: preflight }))

describe('desktop app paths', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    app.isPackaged = false
    app.getPath.mockReturnValue(path.resolve('test-appdata'))
    app.commandLine.getSwitchValue.mockReturnValue('')
    preflight.launchArguments = null
    preflight.paths = null
  })

  it.each([
    [false, 'KID-Chat-Desktop-DEV', 'KidChatDev'],
    [true, 'KID-Chat-Desktop', 'KidChat'],
  ] as const)('configures the profile and logs for packaged=%s', async (isPackaged, name, folder) => {
    app.isPackaged = isPackaged
    await import('./app-paths')
    const profile = path.resolve('test-appdata', folder)
    expect(app.setName).toHaveBeenCalledWith(name)
    expect(app.getPath).toHaveBeenCalledWith('appData')
    expect(mkdirSync).toHaveBeenCalledWith(profile, { recursive: true })
    expect(app.setPath.mock.calls).toEqual([
      ['userData', profile],
      ['sessionData', profile],
    ])
    expect(app.setAppLogsPath).toHaveBeenCalledOnce()
    expect(app.setAppLogsPath).toHaveBeenCalledWith(path.join(profile, 'logs'))
  })

  it('keeps an explicit command-line profile isolated', async () => {
    const profile = path.resolve('isolated-profile')
    app.commandLine.getSwitchValue.mockReturnValue(profile)
    await import('./app-paths')
    expect(app.setPath).toHaveBeenCalledWith('userData', profile)
    expect(app.getPath).not.toHaveBeenCalled()
    expect(app.setAppLogsPath).toHaveBeenCalledWith(path.join(profile, 'logs'))
  })

  it('uses the validated QA profile', async () => {
    const profile = path.resolve('qa-profile')
    preflight.launchArguments = { userDataDir: profile }
    preflight.paths = { logsDir: path.join(profile, 'logs') }
    await import('./app-paths')
    expect(app.setPath).toHaveBeenCalledWith('userData', profile)
    expect(app.commandLine.getSwitchValue).not.toHaveBeenCalled()
    expect(app.setAppLogsPath).toHaveBeenCalledWith(path.join(profile, 'logs'))
  })

  it('stops startup if the profile directory cannot be created', async () => {
    mkdirSync.mockImplementationOnce(() => {
      throw new Error('Profile unavailable')
    })
    await expect(import('./app-paths')).rejects.toThrow('Profile unavailable')
    expect(app.setPath).not.toHaveBeenCalled()
  })
})
