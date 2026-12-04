import { describe, expect, it } from 'vitest'
import { getLocalFileName, localFilePathToUrl } from './local-file-url'

describe('getLocalFileName', () => {
  it('extracts a file name from a Windows path', () => {
    expect(getLocalFileName('C:\\Users\\Alice\\KID-Chat-Desktop-sandbox\\artifacts\\screenshot.png')).toBe('screenshot.png')
  })

  it('extracts a file name from a POSIX path', () => {
    expect(getLocalFileName('/tmp/KID-Chat-Desktop-sandbox/artifacts/report.pdf')).toBe('report.pdf')
  })
})

describe('localFilePathToUrl', () => {
  it('creates a valid file URL for a Windows drive path', () => {
    expect(localFilePathToUrl('C:\\Users\\Alice\\KID-Chat-Desktop-sandbox\\screenshot.png')).toBe(
      'file:///C:/Users/Alice/KID-Chat-Desktop-sandbox/screenshot.png'
    )
  })

  it('encodes reserved characters in local file paths', () => {
    expect(localFilePathToUrl('C:\\Users\\Alice Smith\\KID-Chat-Desktop-sandbox\\shot #1.png')).toBe(
      'file:///C:/Users/Alice%20Smith/KID-Chat-Desktop-sandbox/shot%20%231.png'
    )
  })

  it('preserves POSIX file URL behavior', () => {
    expect(localFilePathToUrl('/tmp/KID-Chat-Desktop-sandbox/screenshot.png')).toBe('file:///tmp/KID-Chat-Desktop-sandbox/screenshot.png')
  })

  it('creates a valid file URL for a Windows UNC path', () => {
    expect(localFilePathToUrl('\\\\server\\share\\KID-Chat-Desktop-sandbox\\screenshot.png')).toBe(
      'file://server/share/KID-Chat-Desktop-sandbox/screenshot.png'
    )
  })
})
