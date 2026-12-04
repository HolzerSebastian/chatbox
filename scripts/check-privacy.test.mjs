import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import test from 'node:test'

test('runtime source and build integrations cannot reintroduce telemetry collectors', () => {
  const files = execFileSync('git', ['ls-files', 'src', 'packages', '.erb/configs'], { encoding: 'utf8' })
    .trim().split('\n').filter(file => /\.(?:tsx?|[cm]?js|html|ejs)$/.test(file) && !/\.(?:test|spec)\.|\.stories\.|\/testing\//.test(file))
  files.push('electron.vite.config.ts')
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8')
    assert.doesNotMatch(source, /from ['"]@sentry\/|import\(['"]@sentry\/|require\(['"]@sentry\//, file)
    assert.doesNotMatch(source, /googletagmanager\.com|google-analytics\.com|sentry\.midway\.run|plausible\.midway\.run/, file)
    assert.doesNotMatch(source, /\/api\/(?:auto_upgrade|system_copilots\/record_usage|user\/behavior_events\/record|copilots\/share-record|report_content)|\/chatbox_need_update\//, file)
  }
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
