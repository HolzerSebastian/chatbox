import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

function verifiedLocalRuntimePath(binary) {
  if (process.platform !== 'win32') return true
  if (/^(?:\\\\|\/\/)/.test(binary)) return false
  const helper = fileURLToPath(new URL(`../../native/mxc-runner/bin/Release/net10.0-windows/win-${process.arch}/publish/KidChat.MxcRunner.exe`, import.meta.url))
  if (!fs.existsSync(helper)) return false
  // The existing native validator checks drive type and reparse metadata before
  // following aliases. A PATH entry must never cause network-filesystem reads.
  const checked = spawnSync(helper, ['--is-local-path', isStoreAlias(binary) ? path.win32.dirname(binary) : binary], {
    encoding:'utf8',timeout:10_000,windowsHide:true,shell:false,maxBuffer:4096,
  })
  try { return checked.status===0 && JSON.parse(checked.stdout).local===true } catch { return false }
}

// Never execute WindowsApps aliases: launching one can open Microsoft Store.
export function isStoreAlias(binary) {
  return /[\\/]Microsoft[\\/]WindowsApps[\\/]/i.test(binary)
}

export function discoverPython({ env = process.env, platform = process.platform,
  exists = (file) => { try { fs.lstatSync(file); return true } catch { return false } }, spawn = spawnSync,
  isLocalPath = verifiedLocalRuntimePath } = {}) {
  const runtimePath = platform === 'win32' ? path.win32 : path.posix
  const names = platform === 'win32' ? ['python.exe', 'python3.exe'] : ['python3', 'python']
  const candidates = env.SANDBOX_VALIDATION_PYTHON
    ? [env.SANDBOX_VALIDATION_PYTHON]
    : (env.PATH ?? env.Path ?? '').split(platform === 'win32' ? ';' : ':').filter(Boolean)
      .flatMap((directory) => names.map((name) => runtimePath.join(directory.replace(/^"|"$/g, ''), name)))
  const attempts = []
  // The classic Windows launcher can list registered interpreters without
  // launching one. Never invoke a WindowsApps launcher alias or request install.
  if (platform === 'win32' && !env.SANDBOX_VALIDATION_PYTHON && env.SystemRoot) {
    const launcher = runtimePath.join(env.SystemRoot, 'py.exe')
    if (isLocalPath(launcher) && exists(launcher) && !isStoreAlias(launcher)) {
      const launcherEnv = { ...env, PYTHON_MANAGER_AUTOMATIC_INSTALL: 'false' }
      delete launcherEnv.PYLAUNCHER_ALLOW_INSTALL
      delete launcherEnv.PYLAUNCHER_ALWAYS_INSTALL
      const listed = spawn(launcher, ['-0p'], { encoding: 'utf8', timeout: 10_000, windowsHide: true, shell: false, env: launcherEnv })
      if (listed.status === 0) candidates.push(...[...(listed.stdout ?? '').matchAll(/([A-Za-z]:[\\/].+?\.exe)(?:"|\s)*$/gm)].map(match=>match[1]))
      else attempts.push({ binary: launcher, status: 'launcher-query-failed', exitCode: listed.status, stderr: listed.stderr ?? '', reason: listed.error?.message })
    }
  }
  for (const binary of [...new Set(candidates)]) {
    if (!runtimePath.isAbsolute(binary)) continue
    if (!isLocalPath(binary)) { attempts.push({binary,status:'unsafe-runtime-path'});continue }
    if (!exists(binary)) continue
    if (isStoreAlias(binary)) { attempts.push({ binary, status: 'store-alias' }); continue }
    const result = spawn(binary, ['-I', '-B', '-c', 'import json,sys; print(json.dumps({"executable":sys.executable,"version":sys.version,"major":sys.version_info.major}))'], {
      encoding: 'utf8', timeout: 10_000, windowsHide: true, shell: false,
      env: { ...env, PYTHONNOUSERSITE: '1', PYTHONDONTWRITEBYTECODE: '1' },
    })
    try {
      const runtime = JSON.parse(result.stdout.trim())
      if (result.status !== 0 || runtime.major !== 3 || !runtimePath.isAbsolute(runtime.executable) || isStoreAlias(runtime.executable) || !isLocalPath(runtime.executable)) throw new Error('Invalid runtime probe')
      return { status: 'usable', binary: runtime.executable, version: runtime.version, attempts }
    } catch {
      attempts.push({ binary, status: 'launch-failed', exitCode: result.status, stderr: result.stderr ?? '', reason: result.error?.message })
    }
  }
  return { status: attempts.some((item) => item.status === 'launch-failed') ? 'launch-failed'
    : attempts.some((item) => item.status === 'launcher-query-failed') ? 'discovery-failed'
    : attempts.some((item) => item.status === 'store-alias') ? 'store-alias'
    : attempts.some((item) => item.status === 'unsafe-runtime-path') ? 'unverified-paths' : 'missing', attempts }
}

// A marker emitted by the interpreter before compiling the workload separates
// runtime admission from quoting/syntax/workload failures. Never retry on host.
export function pythonExecutionStatus(result) {
  if (result.policyRefused === true || result.errorCode === 'CONFINEMENT_SCOPE_REFUSED') return 'policy-refused'
  if (result.stdout?.includes('KID_PYTHON_LAUNCHED')) return result.exitCode === 0 ? 'executed' : 'script-failed'
  if (/access.*denied|permission|unauthorized|runtime.*read|0x80070005/i.test(result.stderr ?? '')) return 'runtime-blocked'
  return 'launch-failed'
}

export function pythonQualification(receipts = []) {
  const required = ['mxc', 'administrator-legacy', 'fallback-legacy']
  const python = receipts.filter((item) => item.runtime === 'python')
  if (python.some((item) => item.status === 'failed')) return 'failed'
  return required.every((scenario) => python.some((item) => item.scenario === scenario && item.status === 'passed'))
    && !python.some((item) => item.status !== 'passed') ? 'passed' : 'incomplete'
}
