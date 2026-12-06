import { settings as defaults } from '@shared/defaults'
import { describe, expect, it } from 'vitest'
import { buildAdminSettingsTree, createAdminSettingsPatch, selectableLeaves } from './admin-settings-export'

describe('admin settings export', () => {
  it('exports Fast Model using its deployment-facing name while keeping the app storage key', () => {
    const tree = buildAdminSettingsTree({ ...defaults(), threadNamingModel: { provider: 'mine', model: 'fast' } })
    const page = tree.find((node) => node.label === 'Default Models')!
    const fast = page.children?.flatMap((node) => node.children ?? []).find((node) => node.label === 'Fast Model')!
    const patch = createAdminSettingsPatch(tree, new Set(selectableLeaves(fast).map((node) => node.id)))
    expect(patch.operations).toEqual([
      { path: ['settings', 'fastModel', 'provider'], value: 'mine' },
      { path: ['settings', 'fastModel', 'model'], value: 'fast' },
    ])
  })
  it('exports nothing when no checkboxes are selected', () => {
    expect(createAdminSettingsPatch(buildAdminSettingsTree(defaults()), new Set()).operations).toEqual([])
  })
  it('exports only the selected nested field without siblings or defaults', () => {
    const tree = buildAdminSettingsTree({
      ...defaults(),
      extension: { webSearch: { provider: 'tavily', tavilyApiKey: 'private-key' } },
    })
    const node = tree.flatMap(selectableLeaves).find((node) => node.label === 'Search Provider')!
    expect(createAdminSettingsPatch(tree, new Set([node.id])).operations).toEqual([
      { path: ['settings', 'extension', 'webSearch', 'provider'], value: 'tavily' },
    ])
  })
  it('addresses individual models by ID and records unset, false and empty array values', () => {
    const tree = buildAdminSettingsTree({
      ...defaults(),
      providers: {
        mine: {
          models: [
            { modelId: 'a', nickname: 'A' },
            { modelId: 'b', nickname: 'B' },
          ],
          useProxy: false,
          excludedModels: [],
        },
      },
    })
    const leaves = tree.flatMap(selectableLeaves)
    const nickname = leaves.find((node) => node.operation?.value === 'A')!
    expect(nickname.operation).toEqual({
      path: ['settings', 'providers', 'mine', 'models', { key: 'modelId', value: 'a' }, 'nickname'],
      value: 'A',
    })
    expect(leaves.find((node) => node.label === 'Use proxy')?.operation?.value).toBe(false)
    expect(leaves.find((node) => node.label === 'Excluded models')?.operation?.value).toEqual([])
    expect(leaves.find((node) => node.label === 'API Key')?.operation).toEqual({
      path: ['settings', 'providers', 'mine', 'apiKey'],
      unset: true,
    })
  })
  it('includes every stored settings field exactly once and excludes external data', () => {
    const settings = { ...defaults(), customFutureSetting: 'future' }
    const tree = buildAdminSettingsTree(settings)
    const leaves = tree.flatMap(selectableLeaves)
    expect(new Set(leaves.map((node) => node.id)).size).toBe(leaves.length)
    for (const key of Object.keys(settings)) {
      if (key === 'providers' || key === 'customProviders') continue
      expect(
        leaves.some((node) => node.operation?.path[1] === key),
        key
      ).toBe(true)
    }
    expect(leaves.some((node) => node.label.includes('AGENTS.md'))).toBe(false)
    expect(tree.find((node) => node.label === 'Data & Backup')).toBeDefined()
  })
})
