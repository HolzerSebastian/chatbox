import { describe, expect, it } from 'vitest'
import { getLocalFileName, localFilePathToUrl } from './local-file-url'

describe('getLocalFileName', () => {
  it('extracts a file name from a Windows path', () => {
    expect(getLocalFileName('C:\\Users\\Alice\\KidChatSandbox-sandbox\\artifacts\\screenshot.png')).toBe(
      'screenshot.png'
    )
  })

  it('extracts a file name from a POSIX path', () => {
    expect(getLocalFileName('/tmp/KidChatSandbox-sandbox/artifacts/report.pdf')).toBe('report.pdf')
  })
})

describe('localFilePathToUrl', () => {
  it('creates a valid file URL for a Windows drive path', () => {
    expect(localFilePathToUrl('C:\\Users\\Alice\\KidChatSandbox-sandbox\\screenshot.png')).toBe(
      'file:///C:/Users/Alice/KidChatSandbox-sandbox/screenshot.png'
    )
  })

  it('encodes reserved characters in local file paths', () => {
    expect(localFilePathToUrl('C:\\Users\\Alice Smith\\KidChatSandbox-sandbox\\shot #1.png')).toBe(
      'file:///C:/Users/Alice%20Smith/KidChatSandbox-sandbox/shot%20%231.png'
    )
  })

  it('preserves POSIX file URL behavior', () => {
    expect(localFilePathToUrl('/tmp/KidChatSandbox-sandbox/screenshot.png')).toBe(
      'file:///tmp/KidChatSandbox-sandbox/screenshot.png'
    )
  })

  it('creates a valid file URL for a Windows UNC path', () => {
    expect(localFilePathToUrl('\\\\server\\share\\KidChatSandbox-sandbox\\screenshot.png')).toBe(
      'file://server/share/KidChatSandbox-sandbox/screenshot.png'
    )
  })
})
