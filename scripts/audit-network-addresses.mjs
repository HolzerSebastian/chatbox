import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'

// Offline inventory: no DNS lookups, requests, dependency installation or symlink traversal.
const root = process.cwd()
const saved = process.argv.includes('--normalize-saved') ? JSON.parse(fs.readFileSync('docs/network-addresses.json', 'utf8')) : undefined
const files = saved ? [] : execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
const headBlobs = new Map()
if (process.argv.includes('--head')) {
  const batch = execFileSync('git', ['cat-file', '--batch'], {
    input: files.map(file => `HEAD:${file}\n`).join(''), maxBuffer: 512 * 1024 * 1024,
  })
  let offset = 0
  for (const file of files) {
    const end = batch.indexOf(10, offset)
    const header = batch.subarray(offset, end).toString('utf8')
    offset = end + 1
    if (header.endsWith(' missing')) continue
    const size = Number(header.split(' ').at(-1))
    headBlobs.set(file, batch.subarray(offset, offset + size))
    offset += size + 1
  }
}
const records = saved?.records ?? []
const skipped = saved?.skipped ?? []
let textFiles = saved?.textFiles ?? 0
for (const file of files) {
  if (file.startsWith('docs/network-addresses.') || file === 'scripts/audit-network-addresses.mjs') continue
  let bytes = headBlobs.get(file)
  if (!process.argv.includes('--head')) {
    let safe = true
    let current = root
    for (const segment of file.split('/')) {
      current = path.join(current, segment)
      try {
        if (fs.lstatSync(current).isSymbolicLink()) { safe = false; break }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
        safe = false
        break
      }
    }
    if (!safe) { skipped.push({ file, reason: 'missing file or symlink' }); continue }
    bytes = fs.readFileSync(current)
  }
  if (!bytes) { skipped.push({ file, reason: 'missing Git object' }); continue }
  if (bytes.includes(0)) { skipped.push({ file, reason: 'binary' }); continue }
  textFiles++
  const lines = bytes.toString('utf8').split(/\r?\n/)
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const found = new Map()
    for (const match of line.matchAll(/[a-z][a-z0-9+.-]*:(?:\/\/|\\\/\\\/)([^\s/\\'"<>`{}?#]+)/gi)) {
      const authority = match[1].replace(/^[^@]*@/, '').replace(/[),;]+$/, '')
      const host = authority.startsWith('[') ? authority.slice(1, authority.indexOf(']')) : authority.split(':')[0]
      if (host) found.set(host.toLowerCase(), 'URL authority')
    }
    for (const match of line.matchAll(/['"`]\s*\/\/([^\s/\\'"<>`{}?#]+)/g)) {
      const authority = match[1].replace(/^[^@]*@/, '')
      const host = authority.startsWith('[') ? authority.slice(1, authority.indexOf(']')) : authority.split(':')[0]
      if (host) found.set(host.toLowerCase(), 'protocol-relative URL authority')
    }
    for (const match of line.matchAll(/\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|org|net|app|ai|io|dev|xyz|cloud|cn|co|uk|de|at|run|sh|tech|site|online|me|tv|edu|gov|us|jp|fr|ru|info|biz|gg|live|pro|ly|cc|eu|ch|it|nl|ca|au|in|so|fun|zip|company|systems|services|digital|network|tools|wiki|world|today)\b/gi)) {
      const host = match[0].toLowerCase()
      if (!found.has(host)) found.set(host, 'bare domain/email/comment candidate')
    }
    // Also capture quoted DNS-shaped literals with any TLD (including private DNS).
    // These may be filenames or dotted identifiers, so do not label them confirmed destinations.
    for (const match of line.matchAll(/['"`]((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62})(?=['"`/:?#])/gi)) {
      const host = match[1].toLowerCase()
      if (!found.has(host)) found.set(host, 'quoted DNS-shaped literal (may be a filename)')
    }
    for (const match of line.matchAll(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g)) {
      if (net.isIP(match[0])) found.set(match[0], 'IPv4 candidate (may be a version)')
    }
    for (const match of line.matchAll(/\[([0-9a-f:]+)\]|['"]([0-9a-f]*:[0-9a-f:]+)['"]/gi)) {
      const host = match[1] || match[2]
      if (net.isIP(host) === 6) found.set(host, 'IPv6')
    }
    for (const match of line.matchAll(/(?:[0-9a-f]{0,4}:){2,}[0-9a-f]{0,4}(?:%[a-z0-9_-]+)?/gi)) {
      if (net.isIP(match[0]) === 6) found.set(match[0], 'IPv6')
    }
    for (const [host, kind] of found) records.push({ host, file, line: index + 1, kind })
  }
}
const normalized = new Map()
for (const record of records) {
  const host = record.host.split(/[?#]/)[0].replace(/\.+$/, '')
  if (!net.isIP(host) && !/^(?:[a-z0-9-]+\.)*[a-z0-9-]+$/i.test(host)) continue
  const key = `${host}\n${record.file}\n${record.line}`
  if (!normalized.has(key) || record.kind === 'URL authority') normalized.set(key, { ...record, host })
}
records.splice(0, records.length, ...normalized.values())
records.sort((a, b) => a.host.localeCompare(b.host) || a.file.localeCompare(b.file) || a.line - b.line)
const hosts = [...new Set(records.map(record => record.host))]
fs.writeFileSync('docs/network-addresses.json', `${JSON.stringify({ textFiles, skipped, records }, null, 2)}\n`)
let report = '# Offline network address inventory\n\n'
report += `Scanned ${textFiles} tracked text files; ${hosts.length} distinct literal host/IP candidates and ${records.length} file/line occurrences. Binary files and symlinks are listed in the JSON inventory. Generated artifacts, installed dependencies and user configuration are separate from tracked source.\n\n`
report += 'A domain occurrence is not proof of a request. Entries include links, email addresses, comments, test fixtures, package registries, schema identifiers, filenames and possible version-number false positives. The JSON records each location and match kind. Dynamically constructed or user-configured destinations also require request-sink review. Bare-domain matching is a heuristic; URL authorities and quoted DNS-shaped literals are collected regardless of their top-level domain.\n\n'
report += '| Host/IP candidate | Occurrences | Source locations (first 6) |\n| --- | ---: | --- |\n'
for (const host of hosts) {
  const matching = records.filter(record => record.host === host)
  const locations = [...new Set(matching.map(record => `${record.file}:${record.line}`))]
  report += `| \`${host}\` | ${matching.length} | ${locations.slice(0, 6).map(location => `\`${location}\``).join(', ')}${locations.length > 6 ? ', …' : ''} |\n`
}
fs.writeFileSync('docs/network-addresses.md', report)
console.log(`Scanned ${textFiles} text files: ${hosts.length} host/IP candidates, ${records.length} occurrences; ${skipped.length} skipped binary/symlink files.`)
