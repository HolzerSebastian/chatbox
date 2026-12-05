import path from 'node:path'
import { expect, it } from 'vitest'
import { resolveSkillDownloadPath } from './download-path'
const root = path.join(process.cwd(), 'skill-download-destination')
it.each([
  '../secret',
  'a/../../secret',
  'a\\..\\..\\secret',
  'C:/Windows/payload',
  '//server/share',
  '/absolute',
  '.. /secret',
  'file:stream',
  'nul.txt',
  'dir/',
  'dir./file',
])('rejects hostile remote path %s', (input) => {
  expect(() => resolveSkillDownloadPath(root, input)).toThrow()
})
it('keeps ordinary downloaded instructions and scripts within their destination', () => {
  expect(resolveSkillDownloadPath(root, 'scripts/run.py')).toBe(path.join(root, 'scripts', 'run.py'))
  expect(resolveSkillDownloadPath(root, 'SKILL.md')).toBe(path.join(root, 'SKILL.md'))
})
