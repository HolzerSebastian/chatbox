import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
const { getProjectRegistry } = createRequire(import.meta.url)('../.erb/scripts/ensure-app-deps.cjs')

test('packaging honors an explicit root registry without consulting another configuration', () => {
  assert.equal(getProjectRegistry('/owned', { readNpmrc: () => 'registry=https://registry.example.test/\n',
    readEffectiveRegistry: () => { throw new Error('must not replace the configured registry') } }), 'https://registry.example.test/')
})
test('packaging uses effective npm configuration when only workspace options/scoped registries are declared', () => {
  assert.equal(getProjectRegistry('/owned', { readNpmrc: () => 'node-linker=hoisted\n@private:registry=https://scoped.example.test/',
    readEffectiveRegistry: () => 'https://registry.npmjs.org/\n' }), 'https://registry.npmjs.org/')
})
test('missing or malformed effective registry refuses packaging', () => {
  for (const registry of ['', 'undefined', 'file:///unreviewed']) {
    assert.throws(() => getProjectRegistry('/owned', { readNpmrc: () => '', readEffectiveRegistry: () => registry }), /registry.*invalid/)
  }
})
