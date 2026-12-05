import { SystemProviders } from '@shared/defaults'
import { ProviderSettingsSchema, type Settings, SettingsSchema } from '@shared/types'
import { isChatboxAIConfigured } from './chatbox-ai-configured'

export type AdminPathSegment = string | { key: 'id' | 'modelId'; value: string }
export interface AdminSettingOperation {
  path: AdminPathSegment[]
  value?: unknown
  unset?: true
}
export interface AdminSettingsPatch {
  format: 'kidchat-admin-settings'
  version: 1
  operations: AdminSettingOperation[]
}
export interface AdminSettingNode {
  id: string
  label: string
  children?: AdminSettingNode[]
  operation?: AdminSettingOperation
  unavailable?: boolean
}

type Group = [page: string, section: string, fields: [path: string, label: string][]]
export const ADMIN_SETTINGS_GROUPS: Group[] = [
  [
    'Default Models',
    'Text models',
    [
      ['defaultChatModel', 'Chat Model'],
      ['threadNamingModel', 'Fast Model'],
      ['searchTermConstructionModel', 'Search Term Construction Model'],
      ['ocrModel', 'OCR Model'],
      ['defaultEmbeddingModel', 'Embedding Model'],
      ['defaultRerankModel', 'Rerank Model'],
    ],
  ],
  [
    'Web Search',
    'Search Provider',
    [
      ['extension.webSearch.provider', 'Search Provider'],
      ['extension.webSearch.searxngBaseUrl', 'SearXNG Instance URL'],
      ['extension.webSearch.tavilyApiKey', 'Tavily API Key'],
      ['extension.webSearch.bochaApiKey', 'BoCha API Key'],
      ['extension.webSearch.queritApiKey', 'Querit API Key'],
    ],
  ],
  [
    'Web Search',
    'Querit Search Options',
    [
      ['extension.webSearch.queritMaxResults', 'Max Results'],
      ['extension.webSearch.queritTimeRange', 'Time Range'],
    ],
  ],
  [
    'Document Parser',
    'Parser',
    [
      ['extension.documentParser.type', 'Parser Type'],
      ['extension.documentParser.mineru.apiToken', 'MinerU API Token'],
    ],
  ],
  ['Knowledge Base', 'Models', [['extension.knowledgeBase.models', 'Models']]],
  [
    'MCP',
    'Servers',
    [
      ['mcp.servers', 'Servers'],
      ['mcp.enabledBuiltinServers', 'Built-in Servers'],
    ],
  ],
  [
    'Skills',
    'Built-in Skills',
    [
      ['skills', 'Skill preferences'],
      ['mobileSkillPreferences', 'Mobile skills'],
    ],
  ],
  ['Agent', 'Behavior', [['memoryEnabled', 'Memory']]],
  [
    'Chat',
    'New chat defaults',
    [
      ['defaultPrompt', 'System prompt'],
      ['maxContextMessageCount', 'Context message limit'],
      ['temperature', 'Temperature'],
      ['topP', 'Top P'],
      ['maxTokens', 'Reply token limit'],
      ['stream', 'Stream output'],
      ['webBrowsing', 'Web Search'],
    ],
  ],
  [
    'Chat',
    'Message display',
    [
      ['messageLayout', 'Message layout'],
      ['showModelName', 'Model name'],
      ['showWordCount', 'Word count'],
      ['showTokenCount', 'Token count'],
      ['showTokenUsed', 'Token usage'],
      ['showMessageTimestamp', 'Timestamp'],
      ['showFirstTokenLatency', 'First token latency'],
      ['showAvatar', 'Show Avatar'],
      ['hideSystemPromptMessage', 'Hide system prompt'],
      ['autoScrollNewMessagesToTop', 'Auto-scroll new messages to top'],
    ],
  ],
  [
    'Chat',
    'Input & rendering',
    [
      ['autoGenerateTitle', 'Auto-Generate Chat Titles'],
      ['pauseOnToolCallLimit', 'Pause after tool step limit'],
      ['spellCheck', 'Spell Check'],
      ['pasteLongTextAsAFile', 'Paste long text as a file'],
      ['injectDefaultMetadata', 'Inject default metadata'],
      ['enableMarkdownRendering', 'Markdown Rendering'],
      ['enableLaTeXRendering', 'LaTeX Rendering'],
      ['enableMermaidRendering', 'Mermaid Diagrams & Charts Rendering'],
      ['autoCollapseCodeBlock', 'Auto-collapse code blocks'],
      ['autoPreviewArtifacts', 'Auto-preview artifacts'],
    ],
  ],
  [
    'Context & Compaction',
    'Compaction',
    [
      ['autoCompaction', 'Auto Compaction'],
      ['compactionThreshold', 'Compaction Threshold'],
      ['compactionPrompt', 'Compaction Prompt'],
    ],
  ],
  [
    'Appearance',
    'Appearance',
    [
      ['theme', 'Theme'],
      ['language', 'Language'],
      ['interfaceColors', 'Theme color'],
      ['interfaceColorPresets', 'Custom color presets'],
      ['fontSize', 'Font Size'],
      ['startupPage', 'Startup Page'],
      ['userAvatarKey', 'User Avatar reference'],
      ['defaultAssistantAvatarKey', 'Default Assistant Avatar reference'],
      ['backgroundImageKey', 'Background Image reference'],
      ['backgroundImageOpacity', 'Background Image Opacity'],
    ],
  ],
  ['Keyboard Shortcuts', 'Shortcuts', [['shortcuts', 'Keyboard Shortcuts']]],
  ['Advanced', 'Network', [['proxy', 'Network Proxy']]],
  ['About & Updates', 'Startup & updates', [['autoLaunch', 'Launch at system startup']]],
  [
    'Chatbox AI',
    'Account',
    [
      ['licenseKey', 'License Key'],
      ['memorizedManualLicenseKey', 'Remembered License Key'],
    ],
  ],
]

const labels: Record<string, string> = {
  apiHost: 'API Host',
  apiPath: 'API Path',
  apiKey: 'API Key',
  models: 'Models',
  modelGroups: 'Model groups',
  excludedModels: 'Excluded models',
  useProxy: 'Use proxy',
  activeAuthMode: 'Authentication method',
  oauth: 'OAuth credentials',
  endpoint: 'Endpoint',
  deploymentName: 'Deployment name',
  dalleDeploymentName: 'Image deployment name',
  apiVersion: 'API version',
  accessKey: 'Access key',
  secretKey: 'Secret key',
  sessionToken: 'Session token',
  region: 'Region',
}

export function settingNode(label: string, path: AdminPathSegment[], value: unknown): AdminSettingNode {
  const id = JSON.stringify(path)
  if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length) {
    return {
      id,
      label,
      children: Object.entries(value).map(([key, child]) =>
        settingNode(labels[key] ?? humanize(key), [...path, key], child)
      ),
    }
  }
  if (Array.isArray(value) && value.length && value.every((item) => item && typeof item === 'object')) {
    const key = value.every((item) => typeof item.id === 'string')
      ? 'id'
      : value.every((item) => typeof item.modelId === 'string')
        ? 'modelId'
        : undefined
    if (key && new Set(value.map((item) => item[key])).size === value.length) {
      return {
        id,
        label,
        children: value.map((item) =>
          settingNode(item.name ?? item.nickname ?? item[key], [...path, { key, value: item[key] }], item)
        ),
      }
    }
  }
  return { id, label, operation: value === undefined ? { path, unset: true } : { path, value } }
}

function humanize(key: string) {
  return key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (letter) => letter.toUpperCase())
}

export function buildAdminSettingsTree(settings: Settings, accessToken?: string | null): AdminSettingNode[] {
  const pages: AdminSettingNode[] = []
  const usedPaths = new Set<string>()
  const section = (pageLabel: string, sectionLabel: string) => {
    let page = pages.find((node) => node.label === pageLabel)
    if (!page) {
      page = { id: `page:${pageLabel}`, label: pageLabel, children: [] }
      pages.push(page)
    }
    let group = page.children?.find((node) => node.label === sectionLabel)
    if (!group) {
      group = { id: `${page.id}:${sectionLabel}`, label: sectionLabel, children: [] }
      page.children?.push(group)
    }
    return group.children!
  }
  const baseProviders = [...SystemProviders(), ...(settings.customProviders ?? [])]
  const providerIds = new Set([
    ...Object.keys(settings.providers ?? {}),
    ...(settings.customProviders ?? []).map((p) => p.id),
  ])
  if (isChatboxAIConfigured(settings.licenseKey, accessToken)) providerIds.add('chatbox-ai')
  else providerIds.delete('chatbox-ai')
  for (const id of providerIds) {
    const base = baseProviders.find((provider) => provider.id === id)
    const children = section('Model Provider', base?.name ?? id)
    const resolved = { ...base?.defaultSettings, ...settings.providers?.[id] }
    for (const key of Object.keys(ProviderSettingsSchema.shape)) {
      children.push(
        settingNode(
          labels[key] ?? humanize(key),
          ['settings', 'providers', id, key],
          resolved[key as keyof typeof resolved]
        )
      )
    }
    if (base?.isCustom) {
      children.push(settingNode('Provider details', ['settings', 'customProviders', { key: 'id', value: id }], base))
    }
  }
  if (!providerIds.size) section('Model Provider', 'Providers')
  usedPaths.add('providers')
  usedPaths.add('customProviders')
  for (const [page, group, fields] of ADMIN_SETTINGS_GROUPS) {
    for (const [field, label] of fields) {
      usedPaths.add(field)
      const path = field.split('.')
      let value: unknown = settings
      for (const key of path)
        value = value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined
      section(page, group).push(settingNode(label, ['settings', ...path], value))
    }
  }
  // Keep newly introduced/legacy stored settings visible instead of silently omitting them.
  const addRemaining = (value: Record<string, unknown>, path: string[] = []) => {
    const keys = path.length
      ? Object.keys(value)
      : [...new Set([...Object.keys(SettingsSchema.shape), ...Object.keys(value)])]
    for (const key of keys) {
      const next = [...path, key]
      const field = next.join('.')
      if (usedPaths.has(field)) continue
      if ([...usedPaths].some((used) => used.startsWith(`${field}.`))) {
        addRemaining((value[key] ?? {}) as Record<string, unknown>, next)
      } else {
        section('Advanced', 'Additional stored settings').push(
          settingNode(humanize(field), ['settings', ...next], value[key])
        )
      }
    }
  }
  addRemaining(settings as unknown as Record<string, unknown>)
  for (const [page, group, items] of [
    ['Chat', 'Instructions', ['Personal AGENTS.md']],
    ['Agent', 'Memory', ['Soul', 'Stored memories']],
    ['Skills', 'Installed Skills', ['Installed skill files']],
    ['Default Models', 'Image models', ['Image generation model', 'Image editing model']],
    ['Appearance', 'Files', ['Avatar and background image files', 'Application icon']],
    ['Data & Backup', 'Data', ['Conversations and attachments']],
  ] as [string, string, string[]][]) {
    for (const item of items) section(page, group).push({ id: `external:${item}`, label: item, unavailable: true })
  }
  return pages
}

export function selectableLeaves(node: AdminSettingNode): AdminSettingNode[] {
  return node.operation ? [node] : (node.children ?? []).flatMap(selectableLeaves)
}

export function createAdminSettingsPatch(tree: AdminSettingNode[], selected: ReadonlySet<string>): AdminSettingsPatch {
  return {
    format: 'kidchat-admin-settings',
    version: 1,
    operations: tree
      .flatMap(selectableLeaves)
      .filter((node) => selected.has(node.id))
      .map((node) => {
        const operation = node.operation!
        return operation.path[1] === 'threadNamingModel'
          ? { ...operation, path: ['settings', 'fastModel', ...operation.path.slice(2)] }
          : operation
      }),
  }
}
