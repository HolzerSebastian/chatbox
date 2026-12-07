import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createDefaultSettings, getDefaultDocumentParser } from '@chatbox/core/domain/settings'
import { expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { buildInstallerDefaultSettings } = require('../../scripts/build-installer-default-settings.cjs') as {
  buildInstallerDefaultSettings(): Promise<string>
}

it('embeds current desktop defaults including the bundled prompt and nested feature settings', async () => {
  const target = await buildInstallerDefaultSettings()
  const defaults = createDefaultSettings()
  defaults.extension.documentParser = getDefaultDocumentParser({ isDesktopLike: true })
  expect(JSON.parse(readFileSync(target, 'utf8'))).toEqual(JSON.parse(JSON.stringify(defaults)))
  expect(readFileSync('.erb/scripts/ensure-app-deps.cjs', 'utf8')).toContain(
    "await require('../../scripts/build-installer-default-settings.cjs').buildInstallerDefaultSettings()"
  )
})
