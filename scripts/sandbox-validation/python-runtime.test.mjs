import assert from 'node:assert/strict'
import test from 'node:test'
import { discoverPython, pythonExecutionStatus, pythonQualification } from './python-runtime.mjs'

test('Python discovery skips Store aliases without launching them, and reports absence separately', () => {
  let calls = 0
  const options = { platform: 'win32', isLocalPath:()=>true, exists: () => true, spawn: () => { calls++; throw new Error('must not launch') } }
  assert.equal(discoverPython({ ...options, env: { SANDBOX_VALIDATION_PYTHON: 'C:/Users/qa/AppData/Local/Microsoft/WindowsApps/python.exe' } }).status, 'store-alias')
  assert.equal(calls, 0)
  assert.equal(discoverPython({ ...options, exists: () => false, env: {} }).status, 'missing')
})
test('Python discovery records a real executable/version and uses no shell or installer', () => {
  const result = discoverPython({ platform:'win32',isLocalPath:()=>true,env: { SANDBOX_VALIDATION_PYTHON: 'C:/Python/python.exe' }, exists: () => true,
    spawn: (binary, args, options) => {
      assert.equal(binary, 'C:/Python/python.exe')
      assert.equal(options.shell, false)
      assert.deepEqual(args.slice(0, 3), ['-I', '-B', '-c'])
      return { status: 0, stdout: JSON.stringify({ executable: binary, version: '3.12', major: 3 }) }
    } })
  assert.equal(result.status, 'usable')
  assert.equal(result.version, '3.12')
})
test('successful interpreter admission with a failed script cannot be classified as blocked runtime', () => {
  assert.equal(pythonExecutionStatus({ stdout: 'KID_PYTHON_LAUNCHED', stderr: 'PermissionError in workload', exitCode: 7 }), 'script-failed')
  assert.equal(pythonExecutionStatus({ stdout: '', stderr: 'Access is denied', exitCode: 1 }), 'runtime-blocked')
  assert.equal(pythonExecutionStatus({ stdout: '', stderr: 'Access is denied', exitCode: 125, policyRefused: true }), 'policy-refused')
  assert.equal(pythonExecutionStatus({ stdout: '', stderr: '', exitCode: 125, errorCode: 'CONFINEMENT_SCOPE_REFUSED' }), 'policy-refused')
  assert.equal(pythonExecutionStatus({ stdout: '', stderr: 'quoting error', exitCode: 1 }), 'launch-failed')
})
test('classic Windows launcher discovery lists registrations without requesting installation', () => {
  const result = discoverPython({ platform: 'win32', isLocalPath:()=>true,env: { SystemRoot: 'C:/Windows', PYLAUNCHER_ALLOW_INSTALL: '1' }, exists: () => true,
    spawn: (binary,args,options) => {
      assert.equal(options.shell,false)
      if (args[0]==='-0p') {
        assert.equal(options.env.PYLAUNCHER_ALLOW_INSTALL,undefined)
        assert.deepEqual(args,['-0p'])
        return { status:0, stdout:' -V:3.12 * C:\\Program Files\\Python312\\python.exe\r\n' }
      }
      assert.ok(binary.endsWith('python.exe'))
      return { status:0, stdout:JSON.stringify({executable:binary,version:'3.12',major:3}) }
    } })
  assert.equal(result.status,'usable')
  assert.equal(result.binary,'C:\\Program Files\\Python312\\python.exe')
})
test('unverified mapped or remote PATH entries are rejected before filesystem reads or launch',()=>{
  const result=discoverPython({platform:'win32',env:{PATH:'Z:/remote'},isLocalPath:()=>false,
    exists:()=>{throw new Error('No network filesystem read')},spawn:()=>{throw new Error('No runtime launch')} })
  assert.equal(result.status,'unverified-paths')
})
test('strict Python qualification requires complete workflows in all three modes', () => {
  const receipts = ['mxc', 'administrator-legacy', 'fallback-legacy'].map((scenario) => ({ scenario, runtime: 'python', status: 'passed' }))
  assert.equal(pythonQualification(receipts), 'passed')
  assert.equal(pythonQualification([]), 'incomplete')
  assert.equal(pythonQualification(receipts.slice(1)), 'incomplete')
  assert.equal(pythonQualification([...receipts, { runtime: 'python', status: 'skipped' }]), 'incomplete')
  assert.equal(pythonQualification([...receipts, { runtime: 'python', status: 'failed' }]), 'failed')
})
