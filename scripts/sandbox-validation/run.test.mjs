import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { createWatchQueue, nativeQualification, parseOptions, pythonUiPrerequisite, testSummary } from './run.mjs'
import { isRelevantChange, legacyFiles, mxcFiles, regressionFiles } from './suites.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
test('default is deterministic; live cannot be triggered by watching', () => {
  assert.equal(parseOptions([]).suite, 'regression')
  assert.throws(() => parseOptions(['--suite', 'live', '--watch']), /Live assessments/)
  assert.throws(() => parseOptions(['--suite']), /Use --suite/)
  assert.throws(() => parseOptions(['--build-native']), /Native flags/)
  assert.throws(() => parseOptions(['--require-python']), /Python qualification/)
  assert.equal(parseOptions(['--suite', 'all', '--require-python']).requirePython, true)
  assert.throws(() => parseOptions(['--suite','native','--python-runtime','relative']), /absolute installed/)
  assert.equal(parseOptions(['--suite','native','--python-runtime',path.join(root,'KidChatSandbox-python.exe')]).pythonRuntime,path.join(root,'KidChatSandbox-python.exe'))
  assert.match(pythonUiPrerequisite({status:'missing'}),/Python prerequisite: missing/)
  assert.match(pythonUiPrerequisite({status:'usable'},[{runtime:'python',status:'skipped',pythonAdmission:'runtime-blocked'}]),/runtime-read policy/)
  assert.equal(pythonUiPrerequisite({status:'usable'},[{runtime:'python',status:'failed',pythonAdmission:'script-failed'}]),undefined)
})
test('selected suites exist and zero-token regression excludes live/native launches', () => {
  const files = regressionFiles(root)
  for (const file of [...files, ...legacyFiles, ...mxcFiles]) assert.ok(fs.existsSync(path.join(root, file)), file)
  assert.ok(files.every((file) => !file.includes('.windows.') && !file.includes('.live.')))
  assert.ok(files.includes('src/renderer/packages/model-calls/command-explanation.test.ts'))
})
test('watch ignores its artifacts and helper build outputs but includes approval changes', () => {
  for (const file of ['src/main/sandbox/manager.ts', 'native/mxc-runner/Program.cs', 'package.json', 'src/renderer/packages/model-calls/command-explanation.ts', 'src/renderer/packages/tool-recovery.ts', 'src/renderer/stores/session/tools-builder.ts', 'src/shared/models/persistent-tool-call-pause.ts', 'scripts/deploy-work-mode-policy.ps1']) assert.equal(isRelevantChange(file), true, file)
  for (const file of ['test/output/sandbox-validation/latest.json', 'native/mxc-runner/bin/test.dll', '.git/index', 'src/renderer/routeTree.gen.ts']) assert.equal(isRelevantChange(file), false, file)
})
test('reports preserve skipped cases and individual failure evidence', () => {
  const summary = testSummary({ numPassedTests: 1, numFailedTests: 1, numPendingTests: 1, numTodoTests: 1,
    testResults: [{ name: path.join(root, 'fixture.test.ts'), assertionResults: [{ fullName: 'scope rejection', status: 'failed', failureMessages: ['unexpected authorization'] }] }] })
  assert.equal(summary.skipped, 2)
  assert.deepEqual(summary.cases[0], { file: 'fixture.test.ts', name: 'scope rejection', status: 'failed', failures: ['unexpected authorization'] })
})
test('strict native qualification ignores unrelated regression skips but fails unavailable or failed MXC', () => {
  const stages = [{ name: 'regression', status: 'passed', skipped: 14 },
    ...['legacy', 'mxc', 'workflows', 'native-policy', 'native-confinement'].map((name) => ({ name, status: 'passed', skipped: 0 }))]
  assert.equal(nativeQualification(stages), 'passed')
  assert.equal(nativeQualification(stages.filter((entry) => entry.name !== 'mxc')), 'incomplete')
  assert.equal(nativeQualification(stages.filter((entry) => entry.name !== 'native-confinement')), 'incomplete')
  assert.equal(nativeQualification(stages.map((entry) => entry.name === 'workflows' ? { ...entry, skipped: 1 } : entry)), 'incomplete')
  assert.equal(nativeQualification([...stages,{name:'isolated-ui',requested:true,status:'skipped'}]),'incomplete')
  assert.equal(nativeQualification([...stages, { name: 'native-probe', status: 'failed' }]), 'failed')
  assert.equal(nativeQualification(stages.map((entry) => entry.name === 'mxc' ? { ...entry, status: 'skipped' } : entry)), 'incomplete')
})
test('watch coalesces edits during execution and stopping cancels queued runs', async () => {
  let calls = 0
  let active = 0
  let maximumActive = 0
  let release
  const blocked = new Promise((resolve) => { release = resolve })
  const queue = createWatchQueue(async () => {
    calls++
    active++
    maximumActive = Math.max(maximumActive, active)
    if (calls === 1) await blocked
    active--
  }, 5, (error) => { throw error })
  const first = queue.start()
  queue.schedule()
  queue.schedule()
  await delay(20)
  assert.equal(calls, 1)
  release()
  await first
  await delay(20)
  assert.equal(calls, 2)
  assert.equal(maximumActive, 1)
  queue.schedule()
  queue.stop()
  await delay(20)
  assert.equal(calls, 2)
})
