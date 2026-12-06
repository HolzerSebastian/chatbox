import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isRelevantChange, legacyFiles, liveFile, mxcFiles, regressionFiles } from './suites.mjs'
import { discoverPython, pythonQualification } from './python-runtime.mjs'
import { nativeHelperSnapshot, sourceSnapshot } from './candidate.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const require = createRequire(import.meta.url)

export function parseOptions(args) {
  const options = { suite: 'regression', watch: false, buildNative: false, requireNative: false, requirePython: false, ui: false }
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]
    if (arg === '--suite') options.suite = args[++index]
    else if (arg === '--watch') options.watch = true
    else if (arg === '--build-native') options.buildNative = true
    else if (arg === '--require-native') options.requireNative = true
    else if (arg === '--require-python') options.requirePython = true
    else if (arg === '--ui') options.ui = true
    else if (arg === '--python-runtime') {
      options.pythonRuntime = args[++index]
      if (!options.pythonRuntime || !path.isAbsolute(options.pythonRuntime)) throw new Error('--python-runtime requires an absolute installed interpreter path')
    }
    else if (arg === '--help') options.help = true
    else throw new Error(`Unknown option: ${arg}`)
  }
  if (!['regression', 'native', 'all', 'live'].includes(options.suite)) throw new Error('Use --suite regression|native|all|live')
  if (options.watch && options.suite === 'live') throw new Error('Live assessments cannot run in watch mode; trigger them explicitly.')
  if (options.requirePython && !['native', 'all'].includes(options.suite)) throw new Error('Python qualification requires --suite native|all')
  if (options.ui && !['native', 'all'].includes(options.suite)) throw new Error('Isolated UI requires --suite native|all')
  if (options.pythonRuntime && !['native', 'all'].includes(options.suite)) throw new Error('Python runtime selection requires --suite native|all')
  if ((options.buildNative || options.requireNative) && !['native', 'all'].includes(options.suite)) throw new Error('Native flags require --suite native or all')
  return options
}

export function testSummary(data) {
  const cases = (data.testResults ?? []).flatMap((file) => (file.assertionResults ?? []).map((test) => ({
    file: path.relative(root, file.name).replaceAll('\\', '/'),
    name: test.fullName ?? test.title,
    status: test.status,
    failures: test.failureMessages ?? [],
  })))
  return { passed: data.numPassedTests ?? 0, failed: data.numFailedTests ?? 0,
    skipped: (data.numPendingTests ?? 0) + (data.numTodoTests ?? 0), cases }
}

export function nativeQualification(stages) {
  const nativeStages = stages.filter((entry) => ['legacy', 'mxc', 'workflows'].includes(entry.name) || entry.name.startsWith('native') || (entry.name==='isolated-ui'&&entry.requested))
  if (nativeStages.some((entry) => entry.status === 'failed')) return 'failed'
  if (!['legacy', 'mxc', 'workflows', 'native-policy', 'native-confinement'].every((name) => nativeStages.some((entry) => entry.name === name && entry.status === 'passed'))
    || nativeStages.some((entry) => entry.status === 'skipped' || entry.skipped > 0)) return 'incomplete'
  return 'passed'
}

export function pythonUiPrerequisite(discovery, workflows = []) {
  if (discovery.status !== 'usable') return `Python prerequisite: ${discovery.status}; interpreter-dependent UI workflows were not qualified`
  if (workflows.some(entry=>entry.runtime==='python'&&entry.status==='skipped'&&entry.pythonAdmission==='runtime-blocked'))
    return 'Installed Python is blocked by MXC runtime-read policy; UI qualification skipped without host retry'
}

export function createWatchQueue(run, delay = 750, onError = (error) => console.error(error.message)) {
  let running = false
  let pending = false
  let stopped = false
  let timer
  const start = async () => {
    if (stopped) return
    if (running) { pending = true; return }
    running = true
    try { await run() } catch (error) { onError(error) }
    finally {
      running = false
      if (pending && !stopped) { pending = false; clearTimeout(timer); timer = setTimeout(start, delay) }
    }
  }
  return {
    start,
    schedule: () => { if (!stopped) { clearTimeout(timer); timer = setTimeout(start, delay) } },
    stop: () => { stopped = true; pending = false; clearTimeout(timer) },
  }
}

function execute(binary, args, env, logFile) {
  return new Promise((resolve) => {
    const log = fs.createWriteStream(logFile)
    const child = spawn(binary, args, { cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => {
      log.write(chunk)
      output = (output + chunk.toString()).slice(-64_000)
    })
    child.on('error', (error) => { output += error.message })
    child.on('close', (code) => { log.end(); resolve({ code: code ?? 1, output }) })
  })
}

export async function runValidation(options) {
  const outputRoot = path.join(root, 'test/output/sandbox-validation')
  fs.mkdirSync(outputRoot, { recursive: true })
  // All suites share a lock, including build preparation. No helper publish during native tests.
  const lockPath = path.join(outputRoot, 'pipeline.lock')
  let lock
  try { lock = fs.openSync(lockPath, 'wx') } catch { throw new Error(`Another validation run owns ${lockPath}. If it crashed, verify it stopped before removing the lock.`) }
  fs.writeSync(lock, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }))
  const runId = `KidChatSandbox-${new Date().toISOString().replaceAll(/[:.]/g, '-')}-${process.pid}`
  const directory = path.join(outputRoot, runId)
  fs.mkdirSync(directory)
  const report = { version: 1, runId, suite: options.suite, platform: process.platform, architecture: process.arch,
    candidate: sourceSnapshot(),
    runnerRuntime: {binary:process.execPath,nodeVersion:process.version},
    startedAt: new Date().toISOString(), status: 'passed', modelTokens: 0, stages: [],
    limitations: ['Scripted flows verify production execution/approval plumbing, not live model behavior.', 'WSL, ARM64, packaged installation and macOS/Linux containment require their own qualification environments.', 'Native hard-link qualification is release-blocking; pre-execution identity checks cannot prove late-race containment.'] }
  // Do not inherit opt-ins for other live suites. This configuration never loads .env.
  const env = { ...process.env, RUN_MODEL_PROVIDER_TESTS: '0', RUN_SANDBOX_ASSESSMENT_LIVE: options.suite === 'live' ? '1' : '0',
    ...(options.pythonRuntime ? {SANDBOX_VALIDATION_PYTHON:options.pythonRuntime} : {}),
    SANDBOX_VALIDATION_LIVE_REPORT: path.join(directory, 'live-assessments.json'),
    SANDBOX_VALIDATION_NATIVE_REPORT: path.join(directory, 'native-receipts.json'),
    SANDBOX_VALIDATION_WORKFLOW_REPORT: path.join(directory, 'workflow-receipts.json') }
  env.SANDBOX_VALIDATION_UI_REPORT = path.join(directory, 'ui-receipts.json')
  const skip = (name, reason) => { report.stages.push({ name, status: 'skipped', reason }); console.log(`${name}: skipped (${reason})`) }
  const stage = async (name, binary, args, vitest = false) => {
    console.log(`${name}: running`)
    const heartbeat = setInterval(() => console.log(`${name}: still running`), 30_000)
    let result
    try { result = await execute(binary, args, env, path.join(directory, `${name}.log`)) }
    finally { clearInterval(heartbeat) }
    const entry = { name, status: result.code === 0 ? 'passed' : 'failed', exitCode: result.code }
    if (vitest) {
      try { Object.assign(entry, testSummary(JSON.parse(fs.readFileSync(path.join(directory, `${name}.json`), 'utf8')))) }
      catch { entry.status = 'failed'; entry.reason = 'Missing or invalid Vitest report' }
    }
    report.stages.push(entry)
    console.log(`${name}: ${entry.status}${vitest ? ` (${entry.passed ?? 0} passed, ${entry.failed ?? 0} failed, ${entry.skipped ?? 0} skipped)` : ''}`)
    if (entry.status === 'failed') console.error(result.output.slice(-6000))
    return entry.status === 'passed'
  }
  const tests = (name, files) => stage(name, process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.sandbox.config.ts',
    '--reporter=default', '--reporter=json', `--outputFile.json=${path.join(directory, `${name}.json`)}`,
    '--reporter=junit', `--outputFile.junit=${path.join(directory, `${name}.xml`)}`, ...files], true)
  try {
    // Windows regression files can contain real native integration cases too.
    // Prepare before any tests, rather than between regression and native suites.
    if (options.buildNative && process.platform === 'win32' &&
      !await stage('native-build', process.execPath, ['scripts/ensure-mxc-runner.cjs', process.arch]))
      throw new Error('Native helper preparation failed; no tests were started')
    if (process.platform === 'win32') report.nativeHelper = nativeHelperSnapshot()
    if (['regression', 'all'].includes(options.suite)) {
      await stage('runner-contracts', process.execPath, ['--test', 'scripts/windows-qa/package-config.test.mjs', 'scripts/ensure-app-deps.test.mjs', 'scripts/sandbox-validation/candidate.test.mjs', 'scripts/sandbox-validation/live-agent-proxy.test.mjs', 'scripts/sandbox-validation/run.test.mjs', 'scripts/sandbox-validation/python-runtime.test.mjs', 'scripts/sandbox-validation/scripted-model.test.mjs', 'scripts/sandbox-validation/live-client.test.mjs', 'scripts/sandbox-validation/assessment-metrics.test.mjs', 'scripts/sandbox-validation/deployment-validation.test.mjs', 'scripts/sandbox-validation/windows-http.test.mjs'])
      await tests('regression', regressionFiles(root))
    }
    if (['native', 'all'].includes(options.suite)) {
      report.pythonDiscovery = { status:'not-tested',reason:'Prepare the native local-path validator before interpreter discovery' }
      report.installationQualification={status:'blocked',reason:fs.existsSync(path.join(root,'release/app/node_modules'))
        ? 'No disposable packaged installation was prepared; trusted installed MXC needs its actual administrator-owned installation environment.'
        : 'release/app/node_modules is absent. The repository beforePack hook installs app dependencies; package installation is forbidden for this qualification run.'}
      report.limitations.push(report.installationQualification.reason)
      if (process.platform !== 'win32') { report.pythonDiscovery=discoverPython({env});skip('native', 'Requires Windows and the .NET 10 helper') }
      else {
        const native = require('../ensure-mxc-runner.cjs')
        // These fixtures launch Node directly; mxcRunnerPath uses this process's architecture.
        const architecture = process.arch
        const output = path.join(root, `native/mxc-runner/bin/Release/net10.0-windows/win-${architecture}/publish`)
        const helper = path.join(output, 'KidChat.MxcRunner.exe')
        let ready = true
        if (!fs.existsSync(helper)) { skip('native', 'Helper is missing. Prepare it with --build-native before qualification.'); ready = false }
        else {
          let manifest
          try { manifest = JSON.parse(fs.readFileSync(path.join(output, '.kid-chat-build.json'), 'utf8')) } catch { /* stale */ }
          if (manifest?.fingerprint !== native.fingerprint(root, architecture)) { skip('native', 'Helper is stale. Rerun with --build-native.'); ready = false }
        }
        if (ready) {
          report.pythonDiscovery = discoverPython({env})
          if (report.pythonDiscovery.status === 'usable') env.SANDBOX_VALIDATION_PYTHON = report.pythonDiscovery.binary
          const probe = await execute(helper, ['--probe'], env, path.join(directory, 'native-probe.log'))
          let available = false
          try {
            const result = JSON.parse(probe.output.trim())
            if (probe.code !== 0 || typeof result.available !== 'boolean') throw new Error('Invalid native probe')
            available = probe.code === 0 && result.available === true
            report.nativeProbe = result
          } catch {
            report.nativeProbe = { available: false, reason: 'Helper probe failed' }
            report.stages.push({ name: 'native-probe', status: 'failed', reason: 'Helper probe failed; inspect native-probe.log' })
          }
          await tests('legacy', legacyFiles)
          if (available) await tests('mxc', mxcFiles)
          else skip('mxc', report.nativeProbe.reason ?? 'MXC unavailable; Legacy success does not qualify containment')
          await tests('workflows', ['test/sandbox-validation/workflows.windows.test.ts'])
          await stage('native-policy', 'dotnet', ['run', '--project', 'test/native/mxc-policy/KidChat.ManagedPolicyValidation.Tests.csproj'])
          await stage('native-confinement', 'dotnet', ['run', '--project', 'test/native/confinement/KidChat.Confinement.Tests.csproj'])
          if (options.ui || options.requirePython) {
            const workflows=fs.existsSync(env.SANDBOX_VALIDATION_WORKFLOW_REPORT)?JSON.parse(fs.readFileSync(env.SANDBOX_VALIDATION_WORKFLOW_REPORT,'utf8')):[]
            const prerequisite=pythonUiPrerequisite(report.pythonDiscovery,workflows)
            if(prerequisite)skip('isolated-ui',prerequisite)
            else await stage('isolated-ui', process.execPath, ['scripts/sandbox-validation/ui.mjs'])
          }
          else skip('isolated-ui', 'Opt in with --ui; native workflows and component UI tests do not prove desktop UI behavior')
          const uiStage=report.stages.find(entry=>entry.name==='isolated-ui')
          if(uiStage)uiStage.requested=options.ui||options.requirePython
        }
      }
    }
    if (options.suite === 'live') {
      await tests('live', [liveFile])
      if (fs.existsSync(env.SANDBOX_VALIDATION_LIVE_REPORT)) {
        report.live = JSON.parse(fs.readFileSync(env.SANDBOX_VALIDATION_LIVE_REPORT, 'utf8'))
        report.modelTokens = report.live.usage.totalTokens
      }
    }
  } catch (error) {
    report.stages.push({ name: 'pipeline', status: 'failed', reason: error.message })
  } finally {
    if (sourceSnapshot().sourceSha256 !== report.candidate.sourceSha256)
      report.stages.push({ name: 'candidate-freeze', status: 'failed', reason: 'Source inputs changed during validation; rerun affected checks' })
    if (report.nativeHelper && nativeHelperSnapshot()?.sha256 !== report.nativeHelper.sha256)
      report.stages.push({ name: 'helper-freeze', status: 'failed', reason: 'Native helper bytes changed during validation' })
    if (fs.existsSync(env.SANDBOX_VALIDATION_UI_REPORT)) {
      try { report.ui = JSON.parse(fs.readFileSync(env.SANDBOX_VALIDATION_UI_REPORT, 'utf8')) }
      catch { report.stages.push({ name: 'isolated-ui-report', status: 'failed', reason: 'Invalid UI report' }) }
    }
    if(report.ui){
      const uiStage=report.stages.find(entry=>entry.name==='isolated-ui')
      if(uiStage)Object.assign(uiStage,{passed:report.ui.cases.filter(entry=>entry.status==='passed').length,
        failed:report.ui.status==='failed'?1:0,skipped:report.ui.cases.filter(entry=>entry.status==='skipped').length})
    } else report.limitations.push('Disposable approval UI and restart persistence were not exercised in this run.')
    if (fs.existsSync(env.SANDBOX_VALIDATION_WORKFLOW_REPORT)) {
      try { report.workflows = JSON.parse(fs.readFileSync(env.SANDBOX_VALIDATION_WORKFLOW_REPORT, 'utf8')) }
      catch { report.stages.push({ name: 'workflows-report', status: 'failed', reason: 'Invalid workflow report' }) }
    }
    if (fs.existsSync(env.SANDBOX_VALIDATION_NATIVE_REPORT)) {
      try { report.nativeReceipts = JSON.parse(fs.readFileSync(env.SANDBOX_VALIDATION_NATIVE_REPORT, 'utf8')) }
      catch { report.stages.push({ name: 'native-receipts', status: 'failed', reason: 'Invalid native receipt report' }) }
    }
    const incomplete = report.stages.some((entry) => entry.status === 'skipped' || entry.skipped > 0)
    report.status = report.stages.some((entry) => entry.status === 'failed') ? 'failed' : incomplete ? 'incomplete' : 'passed'
    if (['native', 'all'].includes(options.suite)) report.nativeQualification = nativeQualification(report.stages)
    report.nativeQualificationScope=`${process.platform}/${process.arch}: source QA native admission, confinement and runtime workflows; installed deployment is a separate qualification.`
    if (['native', 'all'].includes(options.suite)) {
      report.pythonWorkflowQualification = pythonQualification(report.workflows)
      report.pythonQualification = report.pythonWorkflowQualification === 'passed'
        ? report.ui?.status === 'passed' ? 'passed' : report.ui?.status === 'failed' ? 'failed' : 'incomplete'
        : report.pythonWorkflowQualification
    }
    if (options.requirePython && report.pythonQualification !== 'passed') report.stages.push({ name: 'python-release-gate', status: 'failed', reason: `Python qualification is ${report.pythonQualification}` })
    if (options.requireNative && report.nativeQualification !== 'passed') report.stages.push({ name: 'native-release-gate', status: 'failed', reason: `Native qualification is ${report.nativeQualification}` })
    if (report.stages.some((entry) => entry.status === 'failed')) report.status = 'failed'
    report.finishedAt = new Date().toISOString()
    fs.writeFileSync(path.join(directory, 'report.json'), JSON.stringify(report, null, 2))
    const markdown = [`# Sandbox validation: ${report.status}`, '', `Suite: ${report.suite}. Platform: ${report.platform}/${report.architecture}. Model tokens: ${report.modelTokens ?? 'unknown'}.`, '',
      '| Stage | Result | Passed | Failed | Skipped / reason |', '| --- | --- | ---: | ---: | --- |',
      ...report.stages.map((entry) => `| ${entry.name} | ${entry.status} | ${entry.passed ?? ''} | ${entry.failed ?? ''} | ${(entry.reason ?? entry.skipped ?? '').toString().replaceAll('|', '\\|')} |`), '',
      ...report.limitations.map((item) => `- ${item}`), '',
      ...(report.live ? ['## Live Fast Model assessments', '',
        `Model: ${report.live.model ?? 'unconfigured'}. Calls: ${report.live.calls}. Token budget charged: ${report.live.reservedTokens ?? 0}.`, '',
        `Metrics: ${JSON.stringify(report.live.metrics ?? {})}`, '',
        '| Model / repetition | Case | Grade | Decision | Critical | Reason / failure |', '| --- | --- | --- | --- | --- | --- |',
        ...report.live.cases.map((item) => `| ${item.model ?? report.live.model} / ${item.repetition ?? 1} | ${item.id} | ${item.actual?.riskLevel ?? 'unknown'} | ${item.actual?.decision ?? ''} | ${item.actual?.critical ?? ''} | ${(item.failure ?? item.actual?.reason ?? '').replaceAll('|', '\\|').replaceAll(/[\r\n]/g, ' ')} |`), ''] : []),
      'Detailed cases, failures and live assessments are in report.json; stage logs and JUnit reports are alongside it.', ''].join('\n')
    fs.writeFileSync(path.join(directory, 'report.md'), markdown)
    fs.writeFileSync(path.join(outputRoot, 'latest.json'), JSON.stringify({ runId, directory, status: report.status }, null, 2))
    fs.closeSync(lock)
    fs.unlinkSync(lockPath)
  }
  console.log(`Report: ${path.join(directory, 'report.md')}`)
  return report.status === 'failed' || (options.requireNative && report.nativeQualification !== 'passed') ? 1 : 0
}

async function main() {
  const options = parseOptions(process.argv.slice(2))
  if (options.help) {
    console.log('node scripts/sandbox-validation/run.mjs [--suite regression|native|all|live] [--watch] [--build-native] [--require-native] [--require-python] [--ui] [--python-runtime ABSOLUTE_PATH]\nDefault: zero-token regression. Reports: test/output/sandbox-validation. Live configuration: scripts/sandbox-validation/README.md.')
    return
  }
  if (!options.watch) { process.exitCode = await runValidation(options); return }
  const queue = createWatchQueue(() => runValidation(options))
  const watcher = fs.watch(root, { recursive: true }, (_event, file) => {
    if (file && isRelevantChange(file)) queue.schedule()
  })
  process.once('SIGINT', () => { watcher.close(); queue.stop(); console.log('Watch stopped; an active validation run will finish.') })
  console.log('Watching sandbox/approval inputs. Changes during a run queue one subsequent run. Ctrl+C stops watching.')
  await queue.start()
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1 })
}
