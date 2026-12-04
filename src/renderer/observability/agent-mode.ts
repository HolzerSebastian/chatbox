function sanitizeProviderTag(provider: string): string {
  return provider.startsWith('custom-provider-') ? 'custom' : provider
}

function sanitizeToolNameTag(toolName: string): string {
  const parts = toolName.split('__')
  return parts[0] === 'mcp' && parts.length >= 3 ? `mcp__${parts.slice(2).join('__')}` : toolName
}

export function captureAgentModeException(
  error: unknown,
  context: {
    operation:
      | 'suggestion'
      | 'suggestion_model'
      | 'generation'
      | 'tool_pause_continue'
      | 'tool_retry'
      | 'full_access_bypass'
    provider?: string
    model?: string
    agentMode?: string
    fullAccess?: boolean
    toolName?: string
    pauseType?: string
    operationType?: string
  }
) {}
