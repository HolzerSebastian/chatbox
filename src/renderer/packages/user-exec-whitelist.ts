import { parse } from 'shell-quote'

export interface CommandSecurityContext {
  executionMode: 'sandbox' | 'host'
  shell: 'bash' | 'powershell'
  workingDirectory: string
  verifiedExecutable?: string
  requiredCapabilities?: { operation: 'read' | 'write'; resource: string; authorized: boolean }[]
}

/** Classification is advisory and is usable only behind an effective OS permission boundary. */
export function isCommandAutoApprovable(command: string, context?: CommandSecurityContext): boolean {
  if (!context || context.executionMode !== 'sandbox' || context.shell !== 'bash' || !context.workingDirectory)
    return false
  try {
    let expanded = false
    const words = parse(command, () => {
      expanded = true
      return '__dynamic__'
    })
    if (expanded || !words.length || words.some((word) => typeof word !== 'string')) return false
    const [name, ...args] = words as string[]
    if (!['pwd', 'true', 'false', 'echo'].includes(name)) return false
    if (name !== 'echo' && args.length) return false
    if (name === 'echo' && args.some((arg) => arg.startsWith('-'))) return false
    // No unknown-executable help/version shortcut, shell compounds, helpers or aliases.
    return context.verifiedExecutable === name
  } catch {
    return false
  }
}
