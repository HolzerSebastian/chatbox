import { readFileSync } from 'node:fs'

const { version: upstreamVersion } = JSON.parse(
  readFileSync(new URL('../release/app/package.json', import.meta.url), 'utf8'),
)
const tag = process.env.GITHUB_REF_NAME
const match = /^release\/((?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2})\/(?:\1\.)?([1-9]\d*)$/.exec(tag ?? '')

if (!match) {
  throw new Error('Expected a release tag in the form release/<upstream>/<N> or release/<upstream>/<upstream>.<N>')
}

const [, base, revision] = match
if (base !== upstreamVersion) {
  throw new Error(`Release tag base ${base} does not match release/app/package.json version ${upstreamVersion}`)
}

const version = `${base}.${revision}`
// Windows stores each part of the native version as an unsigned 16-bit integer.
if (version.split('.').some((part) => Number(part) > 65535)) {
  throw new Error(`Release version ${version} exceeds the Windows limit of 65535 per component`)
}

console.log(`version=${version}\nbase=${base}\nrevision=${revision}`)
