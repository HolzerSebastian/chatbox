import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createServer } from 'node:http'
import { PassThrough } from 'node:stream'
import test from 'node:test'
import { createWindowsFetch, windowsRequestConfig } from './windows-http.mjs'

const options = { method: 'POST', redirect: 'error', headers: { Authorization: 'Bearer fake-private-fixture-key' },
  body: JSON.stringify({ text: 'quote " and slash \\ and newline\n', model: 'fixture' }) }

function simulatedCurl(output, code = 0, inspect = () => {}) {
  return (binary, args, spawnOptions) => {
    const child = new EventEmitter()
    child.stdin = new PassThrough()
    child.stdout = new PassThrough()
    child.stderr = new PassThrough()
    inspect(binary, args, spawnOptions)
    child.stdin.on('finish', () => { child.stdout.end(output); child.stderr.end('untrusted diagnostic'); setImmediate(() => child.emit('close', code)) })
    return child
  }
}

test('Windows TLS transport excludes credentials from arguments and disables curl configuration', async () => {
  const fetch = createWindowsFetch({ run: simulatedCurl('{"result":"ok"}\n200', 0, (binary, args, spawnOptions) => {
    assert.match(binary, /System32\\curl\.exe$/)
    assert.equal(args[0], '--disable')
    assert.ok(!args.some((arg) => arg.includes('fake-private-fixture-key')))
    for (const unsafe of ['--insecure', '-k', '--location', '-L']) assert.ok(!args.includes(unsafe))
    assert.equal(spawnOptions.windowsHide, true)
  }) })
  const response = await fetch('https://fixture.invalid', options)
  assert.equal(response.ok, true)
  assert.deepEqual(await response.json(), { result: 'ok' })
})
test('Windows transport rejects redirect, certificate failure and header injection', async () => {
  await assert.rejects(createWindowsFetch({ run: simulatedCurl('{}\n302') })('https://fixture.invalid', options), /redirect refused/)
  await assert.rejects(createWindowsFetch({ run: simulatedCurl('', 60) })('https://fixture.invalid', options), /certificate verification failed/)
  assert.throws(() => windowsRequestConfig('https://fixture.invalid', { ...options, headers: { Authorization: 'Bearer fake\nurl = "https://other.invalid"' } }), /authorization header/)
  assert.throws(() => windowsRequestConfig('http://other.invalid', options), /HTTPS/)
})
test('native Windows curl preserves JSON quoting and refuses redirects using a local fixture', { skip: process.platform !== 'win32' }, async () => {
  let redirectedHits = 0
  const server = createServer((request, response) => {
    if (request.url === '/redirect') { response.writeHead(302, { Location: '/other' }); response.end(); return }
    if (request.url === '/other') redirectedHits++
    const chunks = []
    request.on('data', (chunk) => chunks.push(chunk))
    request.on('end', () => {
      assert.equal(request.headers.authorization, options.headers.Authorization)
      response.end(JSON.stringify(JSON.parse(Buffer.concat(chunks).toString('utf8'))))
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const endpoint = `http://127.0.0.1:${server.address().port}`
    const fetch = createWindowsFetch()
    assert.deepEqual(await (await fetch(endpoint, options)).json(), JSON.parse(options.body))
    await assert.rejects(fetch(`${endpoint}/redirect`, options), /redirect refused/)
    assert.equal(redirectedHits, 0)
  } finally { await new Promise((resolve) => server.close(resolve)) }
})
