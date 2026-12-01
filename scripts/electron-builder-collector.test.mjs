import assert from 'node:assert/strict'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { NodeModulesCollector } = require('app-builder-lib/out/node-module-collector/nodeModulesCollector.js')
const scriptsDir = path.dirname(fileURLToPath(import.meta.url))

function fixture(t) {
  const dir = mkdtempSync(path.join(scriptsDir, '.collector test '))
  t.after(() => {
    assert.equal(path.dirname(dir), scriptsDir)
    rmSync(dir, { recursive: true, force: true })
  })
  const collector = new NodeModulesCollector(dir, {
    getTempFile: async () => path.join(dir, 'package manager wrapper.bat'),
  })
  return { dir, collector, output: path.join(dir, 'dependency tree.json') }
}

test('collects output from a Windows executable whose path contains spaces', {
  skip: process.platform !== 'win32',
}, async (t) => {
  const { dir, collector, output } = fixture(t)
  const executable = path.join(dir, 'package manager.exe')
  copyFileSync(process.execPath, executable)
  const args = ['argument with spaces', 'literal & character', 'quoted "value"']
  await collector.streamCollectorCommandToFile(executable, [
    '-e', 'process.stdout.write(JSON.stringify(process.argv.slice(1)))', ...args,
  ], dir, output)
  assert.deepEqual(JSON.parse(readFileSync(output, 'utf8')), args)
})

test('still reports failure from a Windows executable with spaces in its path', {
  skip: process.platform !== 'win32',
}, async (t) => {
  const { dir, collector, output } = fixture(t)
  const executable = path.join(dir, 'package manager.exe')
  copyFileSync(process.execPath, executable)
  await assert.rejects(collector.streamCollectorCommandToFile(executable, [
    '-e', 'process.stderr.write("collector fixture failed"); process.exit(7)',
  ], dir, output), /exited with code 7:[\s\S]*collector fixture failed/)
})

test('continues to collect output through Windows cmd shims in paths with spaces', {
  skip: process.platform !== 'win32',
}, async (t) => {
  const { dir, collector, output } = fixture(t)
  const command = path.join(dir, 'package manager.cmd')
  const executable = path.join(dir, 'package manager.exe')
  const script = path.join(dir, 'print-tree.cjs')
  copyFileSync(process.execPath, executable)
  writeFileSync(script, 'process.stdout.write(JSON.stringify({ dependencies: {} }))\n')
  writeFileSync(command, `@echo off\r\n"${executable}" "${script}"\r\n`)
  await collector.streamCollectorCommandToFile(command, [], dir, output)
  assert.deepEqual(JSON.parse(readFileSync(output, 'utf8')), { dependencies: {} })
})
