import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getDefaultPrompt, settings } from './defaults'
import { DEFAULT_PERSONAL_AGENT_INSTRUCTIONS, DEFAULT_USER_SYSTEM_PROMPT } from './kid-defaults'

describe('bundled instruction defaults', () => {
  it('uses the supplied text assets directly without divergent embedded copies', () => {
    expect(DEFAULT_USER_SYSTEM_PROMPT).toBe(readFileSync('src/shared/kid-defaults/SystemPrompt.txt', 'utf8'))
    expect(getDefaultPrompt()).toBe(DEFAULT_USER_SYSTEM_PROMPT)
    expect(settings().defaultPrompt).toBe(DEFAULT_USER_SYSTEM_PROMPT)
    expect(DEFAULT_PERSONAL_AGENT_INSTRUCTIONS).toBe(readFileSync('src/shared/kid-defaults/Personal-Agents.md', 'utf8'))
    expect(readFileSync('src/shared/kid-defaults/System-Agents.md', 'utf8')).toContain(
      '# Company-wide Agent Instructions'
    )
  })
})
