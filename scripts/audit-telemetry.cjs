const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
const groups = {
  'Reporting, tracking, diagnostics and update candidates': /telemetry|sentry|analytics|plausible|tracking|crashReporter|checkForUpdates|checkNeedUpdate|auto_upgrade|record_usage|share-record|behavior_events/i,
  'Network, remote resources and process execution candidates': /https?:\/\/|\bfetch\s*\(|ofetch|axios|XMLHttpRequest|WebSocket|sendBeacon|net\.request|(?:exec|spawn)(?:File|Sync)?\s*\(/,
}
let scanned = 0
const matches = Object.fromEntries(Object.keys(groups).map(key => [key, []]))
for (const file of files) {
  // Never follow repository symlinks or junctions when reading audit inputs.
  const absolute = path.resolve(file)
  let safe = true
  let current = absolute
  while (current !== process.cwd()) {
    if (!fs.existsSync(current) || fs.lstatSync(current).isSymbolicLink()) { safe = false; break }
    const parent = path.dirname(current)
    if (parent === current) { safe = false; break }
    current = parent
  }
  if (!safe || !fs.statSync(absolute).isFile()) continue
  const buffer = fs.readFileSync(absolute)
  if (buffer.includes(0)) continue
  scanned++
  const lines = buffer.toString('utf8').split(/\r?\n/)
  for (const [group, pattern] of Object.entries(groups)) {
    const numbers = lines.flatMap((line, i) => pattern.test(line) ? [i + 1] : [])
    if (numbers.length) matches[group].push(`- ${file}: ${numbers.join(', ')}`)
  }
}
const output = process.argv[2] || 'docs/telemetry-candidates.md'
fs.writeFileSync(output, `# Repository audit before telemetry removal\n\nScanned ${scanned} tracked text files across application code, workspace packages, tests, build/CI configuration, assets, scripts and documentation. Binary files and symlinks were skipped. Dependencies and generated output are assessed through manifests and integration points; this is a static audit, not a packet capture. Entries include false positives (tests, docs, local diagnostics, explicit network features). Secrets and source line contents are deliberately omitted.\n\n${Object.entries(matches).map(([group, entries]) => `## ${group}\n\n${entries.join('\n')}`).join('\n\n')}\n`)
console.log(`Audited ${scanned} text files; wrote ${output}`)
