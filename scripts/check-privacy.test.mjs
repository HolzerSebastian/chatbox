import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import test from 'node:test'

test('runtime source and build integrations cannot reintroduce telemetry collectors', () => {
  const deleted = new Set(execFileSync('git', ['diff', '--name-only', '--diff-filter=D'], { encoding: 'utf8' }).trim().split('\n'))
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src', 'packages', '.erb/configs'], { encoding: 'utf8' })
    .trim().split('\n').filter(file => /\.(?:tsx?|[cm]?js|html|ejs)$/.test(file) && !/\.(?:test|spec)\.|\.stories\.|\/testing\//.test(file))
  files.push('electron.vite.config.ts')
  for (const file of files) {
    if (deleted.has(file)) continue
    const source = fs.readFileSync(file, 'utf8')
    assert.doesNotMatch(source, /from ['"]@sentry\/|import\(['"]@sentry\/|require\(['"]@sentry\//, file)
    assert.doesNotMatch(source, /googletagmanager\.com|google-analytics\.com|sentry\.midway\.run|plausible\.midway\.run/, file)
    assert.doesNotMatch(source, /\/api\/(?:auto_upgrade|system_copilots\/record_usage|user\/behavior_events\/record|copilots\/share-record|report_content)|\/chatbox_need_update\//, file)
    assert.doesNotMatch(source, /\/api\/(?:provider_models_info|api_origins|auth\/(?:login_status|request_login_ticket))\b|G-B365F44W6E|['"]HTTP-Referer['"]/, file)
    assert.doesNotMatch(source, /cors-proxy\.chatboxai\.app|chatboxapp\.xyz|chatbox-pro\.pages\.dev/, file)
    assert.doesNotMatch(source, /['"]CHATBOX-(?:PLATFORM(?:-TYPE)?|OS|VERSION|CHANNEL)['"]|['"]X-Device-ID['"]|\bdevice_id\s*:|uuid:\s*this\.config\.uuid|['"]chatbox-session-id['"]/, file)
  }
})

test('online account/catalog actions cannot be triggered by merely opening local screens', () => {
  const read = file => fs.readFileSync(file, 'utf8')
  assert.doesNotMatch(read('src/renderer/index.tsx'), /setup\/protect/)
  assert.doesNotMatch(read('packages/chatbox-core/src/utils/chat-export.ts'), /<img[^>]+https?:\/\//)
  assert.doesNotMatch(read('src/renderer/packages/model-setting-utils/base-config.ts'), /getModelManifest|listRemoteProviderModels/)
  assert.doesNotMatch(read('src/renderer/packages/model-calls/toolsets/session-attachment-rag.ts'), /getSessionRagConfig/)
  assert.doesNotMatch(read('src/renderer/stores/sessionHelpers.ts'), /remote\.getSessionRagConfig|allowChatboxAIFallback/)
  assert.match(read('src/renderer/stores/sessionHelpers.ts'), /return options\.forceChatboxAIFallback === true/)
  assert.doesNotMatch(read('src/renderer/packages/translation/service.ts'), /const secondary|await secondary|fallbackTexts/)
  assert.doesNotMatch(read('src/renderer/packages/mcp/oauth-provider.ts'), /clientMetadataUrl|client_uri/)
  assert.doesNotMatch(read('src/renderer/routes/settings/advanced.tsx'), /gstatic\.com|CONNECTIVITY_CHECK_URL/)
  assert.match(read('src/renderer/routes/settings/advanced.tsx'), /useState\(''\)/)
  assert.match(read('src/renderer/routes/settings/provider/chatbox-ai/-components/useLicenseActivation.ts'), /enabled: false/)
  assert.doesNotMatch(read('src/renderer/routes/settings/provider/chatbox-ai/-components/useLicenseActivation.ts'), /prevKeyRef|isUserInput/)
  assert.match(read('src/renderer/hooks/useCopilots.ts'), /enabled = false/)
  assert.match(read('src/renderer/components/ModelSelectorV2/index.tsx'), /onClick=\{\(\) => void refetchChatboxAIModels\(\)\}/)
  assert.match(read('src/renderer/stores/premiumActions.ts'), /instanceName: 'KID-Chat'/)
  const installer = read('assets/installer.nsh')
  assert.doesNotMatch(installer, /inetc::get|vc_redist/)
})

test('reporting SDKs and update/logging transports are absent from direct dependencies', () => {
  const manifest = JSON.parse(fs.readFileSync('package.json', 'utf8'))
  const names = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })
  assert.equal(names.some(name => name.startsWith('@sentry/')), false)
  for (const name of ['electron-updater', 'electron-log', 'web-vitals', '@types/gtag.js']) assert.equal(names.includes(name), false)
  assert.doesNotMatch(fs.readFileSync('pnpm-lock.yaml', 'utf8'), /@sentry\//)
  assert.match(fs.readFileSync('electron-builder.yml', 'utf8'), /publish: null/)
  assert.match(manifest.scripts.storybook, /--disable-telemetry/)
  assert.match(manifest.scripts.storybook, /--no-version-updates/)
  assert.match(manifest.scripts['build-storybook'], /--disable-telemetry/)
  assert.match(fs.readFileSync('.storybook/main.ts', 'utf8'), /disableTelemetry: true/)
  assert.doesNotMatch(fs.readFileSync('src/renderer/packages/initial_data.ts', 'utf8'), /https?:\/\//)
})

test('startup and restored content retain on-demand network guards', () => {
  const read = file => fs.readFileSync(file, 'utf8')
  const catalog = read('src/renderer/hooks/useChatboxAIModels.ts')
  assert.match(catalog, /enabled = false/)
  assert.match(catalog, /refetchInterval: false/)
  assert.match(catalog, /refetchType: 'none'/)
  assert.doesNotMatch(read('src/renderer/routes/__root.tsx'), /premiumActions\.useAutoValidate\(/)
  const home = read('src/renderer/routes/index.tsx')
  assert.match(home, /useRemoteCopilotsByCursor\(\{ limit: 10 \}, false\)/)
  assert.match(home, /useRemoteCopilotsByCursor\(undefined, false\)/)
  assert.match(read('src/renderer/hooks/useSkillTranslation.ts'), /useState\(false\)/)
  assert.doesNotMatch(read('src/renderer/packages/toast.ts'), /translateTexts|translateText|translateError/)
  assert.doesNotMatch(read('src/renderer/hooks/useOAuth.ts'), /setInterval\(|oauthRefresh\(/)
  const mcp = read('packages/chatbox-core/src/mcp/controller.ts')
  const bootstrap = mcp.slice(mcp.indexOf('bootstrap(serverConfigs:'), mcp.indexOf('registerServer(serverConfig:'))
  assert.match(bootstrap, /this\.registerServer\(config\)/)
  assert.doesNotMatch(bootstrap, /\.start\(|startServer\(/)
  const approval = read('src/renderer/components/InputBox/PendingActionBar.tsx')
  assert.match(approval, /enabled: false/)
  assert.match(approval, /Check image cost/)
  assert.match(read('src/renderer/components/OnDemandImage.tsx'), /requested !== requestKey/)
  for (const file of ['Markdown.tsx', 'Image.tsx', 'chat/PictureGallery.tsx', 'NotificationMarkdown.tsx']) {
    assert.match(read(`src/renderer/components/${file}`), /OnDemandImage/, file)
  }
  const artifact = read('src/renderer/components/Artifact.tsx')
  assert.doesNotMatch(artifact, /artifact-preview\.chatboxai\.app/)
  assert.match(artifact, /Content-Security-Policy/)
  assert.match(artifact, /allowExternalResources\s*\? 'allow-scripts allow-forms'\s*:\s*''/)
  assert.match(artifact, /=== 'refresh'\) meta\.remove\(\)/)
  assert.match(read('src/main/knowledge-base/db.ts'), /args: \['paused', 'processing', 'pending'\]/)
  assert.match(read('src/main/session-attachment-rag/db.ts'), /args: \['failed', 'indexing', 'pending'\]/)
})

test('repeat audit prevents implicit Chatbox requests and browser pings', () => {
  const read = file => fs.readFileSync(file, 'utf8')
  const links = read('src/renderer/stores/sessionHelpers.ts').split('async function preprocessLinkAccepted')[1]
  assert.doesNotMatch(links, /parseUserLinkPro|isPro\(/)
  assert.match(read('src/renderer/routes/guide/-utils/guideApi.ts'), /if \(!accessToken \|\| !refreshToken\)/)
  assert.doesNotMatch(read('src/renderer/pages/RemoteDialogWindow.tsx'), /setInterval|remote\.|getDialogConfig/)
  assert.match(read('src/renderer/routes/image-creator/-components/HistoryItem.tsx'), /isRemoteResource\(firstThumbnail\)/)
  const images = read('src/renderer/packages/image-model-catalog.ts').split('export async function getAvailableImageModels')[1]
  assert.doesNotMatch(images, /loadRemoteModels|fetchQuery/)
  for (const file of [
    'src/renderer/hooks/useCopilots.ts',
    'src/renderer/routes/settings/provider/chatbox-ai/-components/LoggedInView.tsx',
    'packages/chatbox-react/src/copilots/copilot-query-options.ts',
  ]) {
    assert.match(read(file), /refetchOnReconnect: false/, file)
    assert.match(read(file), /refetchOnWindowFocus: false/, file)
  }
  assert.match(read('packages/chatbox-react/src/copilots/copilot-hooks.ts'), /enabled = false/)
  for (const file of [
    'src/renderer/routes/copilots/featured.tsx',
    'src/renderer/routes/copilots/-components/FeaturedCopilotList.tsx',
  ]) {
    assert.match(read(file), /useRemoteCopilotTags\(loadOnline\)/, file)
    assert.match(read(file), /onClick=\{\(\) => setLoadOnline\(true\)\}/, file)
  }
  assert.doesNotMatch(read('src/renderer/routes/settings/provider/$providerId.tsx'), /forceRefreshRegistry/)
  const publishing = read('src/main/skills/builtin/vibedrop.ts')
  assert.doesNotMatch(publishing, /share, deploy, publish, or preview|host, or preview/)
  assert.match(publishing, /does not authorize an upload/)
  assert.match(publishing, /explicitly chooses VibeDrop/)
  assert.match(read('src/shared/types/skills.ts'), /DEFAULT_ENABLED_BUILTIN_SKILL_NAMES: readonly string\[\] = \[\]/)
  assert.match(read('src/shared/skills/chatbox-product-info.ts'), /Use local settings, cached account details/)
  for (const file of ['src/main/proxy.ts', 'src/main/built-in-browser/controller.ts']) {
    assert.match(read(file), /mode: 'direct'/, file)
  }
  const main = read('src/main/main.ts')
  assert.match(read('src/main/qa-runtime.ts'), /startAppUpdater: false/)
  assert.match(read('packages/chatbox-core/src/domain/settings/settings-schema.ts'), /autoUpdate: z\.boolean\(\)\.default\(false\)/)
  for (const flag of ['disable-background-networking', 'disable-component-update', 'disable-domain-reliability', 'no-pings']) {
    assert.ok(main.includes(`'${flag}'`), flag)
  }
  const startup = main.split('.whenReady()')[1]
  assert.ok(startup.indexOf('await proxy.init()') < startup.indexOf('await createWindow()'))
})
