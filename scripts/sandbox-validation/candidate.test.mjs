import assert from 'node:assert/strict'
import test from 'node:test'
import { checkSourceReport } from './candidate.mjs'

const snapshot = { sourceSha256: 'fixture' }
const report = () => ({ platform: 'win32', architecture: 'x64', suite: 'all', candidate: snapshot,
  nativeQualification: 'passed', pythonQualification: 'passed',
  stages: ['native-build','runner-contracts','regression','legacy','mxc','workflows','native-policy','native-confinement','isolated-ui']
    .map(name=>({ name, status:'passed', skipped: name === 'regression' ? 14 : 0 })) })
test('source gate rejects missing, skipped, failed or mismatched candidate evidence', () => {
  assert.deepEqual(checkSourceReport(report(), snapshot), [])
  for (const field of ['nativeQualification', 'pythonQualification']) {
    const missing = report(); missing[field] = 'incomplete'
    assert.ok(checkSourceReport(missing, snapshot).length)
  }
  for (const name of ['mxc','isolated-ui','native-policy']) {
    const skipped = report(); skipped.stages.find(stage=>stage.name===name).skipped = 1
    assert.ok(checkSourceReport(skipped, snapshot).length)
  }
  assert.ok(checkSourceReport({ ...report(), candidate: {} }, snapshot).length)
  assert.ok(checkSourceReport({ ...report(), architecture: 'arm64' }, snapshot).length)
  const failed = report(); failed.stages.push({name:'native-hardlink',status:'failed'})
  assert.ok(checkSourceReport(failed, snapshot).length)
})
