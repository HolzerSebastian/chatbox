import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim()
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
export function sourceSnapshot() {
  const files = git('ls-files', '-c', '-o', '--exclude-standard', '-z').split('\0').filter(Boolean)
    .filter(file => /^(src\/|packages\/|native\/|scripts\/|test\/sandbox-validation\/|test\/native\/|\.erb\/|\.github\/workflows\/|release\/app\/package(?:-lock)?\.json$|assets\/|(?:custom_win_sign\.js|\.npmrc|package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|electron-builder\.yml|electron\.vite\.config\.ts|vitest\.sandbox\.config\.ts|tsconfig[^/]*\.json|global\.json)$)/.test(file))
    .filter(file => !/(^|\/)(?:\.env(?:\.[^/]*)?|\.aws|\.codex|\.agents|node_modules|bin|obj|output)(\/|$)/.test(file))
    .filter(file => fs.existsSync(path.join(root, file)) && fs.lstatSync(path.join(root, file)).isFile()).sort()
  const inputs = files.map(file => ({ path: file, sha256: hash(fs.readFileSync(path.join(root, file))) }))
  return { version: 1, commit: git('rev-parse', 'HEAD'), branch: git('branch', '--show-current'),
    intendedMergeTarget: git('symbolic-ref', 'refs/remotes/origin/HEAD'),
    sourceSha256: hash(JSON.stringify(inputs)), inputs }
}
export function nativeHelperSnapshot(architecture = process.arch) {
  const directory = path.join(root, `native/mxc-runner/bin/Release/net10.0-windows/win-${architecture}/publish`)
  if (!fs.existsSync(directory)) return null
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name)
    return entry.isDirectory() ? walk(file) : entry.isFile() ? [file] : []
  })
  const files = walk(directory).sort().map(file=>({ path:path.relative(directory,file).replaceAll('\\','/'), sha256:hash(fs.readFileSync(file)) }))
  return { architecture, sha256:hash(JSON.stringify(files)), files }
}
export function checkSourceReport(report, snapshot) {
  const reasons = []
  if (report.platform !== 'win32' || report.architecture !== 'x64') reasons.push('This gate requires actual Windows/x64 source evidence')
  if (report.suite !== 'all') reasons.push('Full pipeline required')
  if (report.nativeQualification !== 'passed' || report.pythonQualification !== 'passed') reasons.push('Native and Python qualification must both pass')
  for (const name of ['native-build', 'runner-contracts', 'regression', 'legacy', 'mxc', 'workflows', 'native-policy', 'native-confinement', 'isolated-ui']) {
    const stage = report.stages?.find(entry => entry.name === name)
    if (!stage || stage.status !== 'passed' || stage.failed > 0 || (name !== 'regression' && stage.skipped > 0)) reasons.push(`Missing, failed or incomplete stage: ${name}`)
  }
  if (!snapshot || report.candidate?.sourceSha256 !== snapshot.sourceSha256) reasons.push('Report does not identify this exact source snapshot')
  if (report.stages?.some(stage => stage.status === 'failed')) reasons.push('Report contains failure evidence')
  return reasons
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [operation, file, reportFile] = process.argv.slice(2)
  if (!file || !['snapshot', 'verify', 'source-gate'].includes(operation)) throw new Error('Use candidate.mjs snapshot|verify|source-gate MANIFEST [REPORT]')
  if (operation === 'snapshot') {
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(sourceSnapshot(), null, 2))
    console.log(`Source snapshot retained: ${file}`)
  } else {
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
    const current = sourceSnapshot()
    const reasons = manifest.sourceSha256 === current.sourceSha256 && manifest.commit === current.commit ? [] : ['Candidate source changed; rerun affected checks']
    if (operation === 'source-gate') reasons.push(...checkSourceReport(JSON.parse(fs.readFileSync(reportFile, 'utf8')), manifest))
    if (reasons.length) { console.error(reasons.join('\n')); process.exitCode = 1 }
    else console.log('Exact source candidate verified. This is not packaged/platform release qualification.')
  }
}
