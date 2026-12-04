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
