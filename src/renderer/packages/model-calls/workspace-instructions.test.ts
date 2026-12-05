import type { ModelMessage } from 'ai'
import { describe, expect, it, vi } from 'vitest'
import { buildWorkspaceInstructions, scopeWorkspaceSkillMessages } from './workspace-instructions'

const read = vi.hoisted(() => vi.fn())
vi.mock('@/platform', () => ({ default: { readWorkspaceInstructions: read } }))
describe('workspace request scoping', () => {
  it('uses the native loader and scopes each root while preserving nested guidance', async () => {
    read.mockResolvedValue({
      directories: ['D:/One', 'D:/Two'],
      files: [
        { filePath: 'D:/One/AGENTS.md', content: 'ONE', truncated: false },
        { filePath: 'D:/Two/AGENTS.md', content: 'TWO', truncated: false },
      ],
      budgetExhausted: false,
      skippedDirectoryCount: 0,
    })
    const instructions = await buildWorkspaceInstructions(['D:/One', 'D:/Two'])
    expect(read).toHaveBeenCalledWith(['D:/One', 'D:/Two'])
    for (const marker of ['ONE', 'TWO']) expect(instructions.split(marker)).toHaveLength(2)
    expect(instructions).toContain('closer AGENTS.md applies')
    expect(instructions).toContain('only for files in their scope')
    expect(await buildWorkspaceInstructions([])).toBe('')
  })
  it('removes prior workspace skill instructions from ephemeral tool history after switching', () => {
    const history: ModelMessage[] = [
      {
        role: 'tool',
        content: [
          {
            type: 'tool-result',
            toolCallId: 'one',
            toolName: 'load_skill',
            output: { type: 'text', value: 'Workspace skill scope: "D:/One"\nOLD WORKSPACE INSTRUCTIONS' },
          },
        ],
      },
    ]
    expect(JSON.stringify(scopeWorkspaceSkillMessages(history, ['D:\\One']))).toContain('OLD WORKSPACE INSTRUCTIONS')
    expect(JSON.stringify(scopeWorkspaceSkillMessages(history, ['D:/Two']))).not.toContain('OLD WORKSPACE INSTRUCTIONS')
    expect(JSON.stringify(scopeWorkspaceSkillMessages(history, []))).not.toContain('OLD WORKSPACE INSTRUCTIONS')
    expect(JSON.stringify(history)).toContain('OLD WORKSPACE INSTRUCTIONS')
  })
})
