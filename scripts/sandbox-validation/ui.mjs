import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { createServer } from 'node:http'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { nativeHelperSnapshot, sourceSnapshot } from './candidate.mjs'
import { discoverPython } from './python-runtime.mjs'
import { scriptedMessage } from './scripted-model.mjs'
import { createLiveAgentProxy } from './live-agent-proxy.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const recoveryOnly = process.argv.slice(2).includes('--recovery-only')
const liveWorkflows = process.argv.slice(2).includes('--live-workflows')
const ipcOnly = process.argv.slice(2).includes('--ipc-only')
const stagedEditOnly = process.argv.slice(2).includes('--mxc-project-edit')
const legacyAdmin = process.argv.slice(2).includes('--legacy-admin')
const legacyFallback = process.argv.slice(2).includes('--legacy-fallback')
const legacyManual = process.argv.slice(2).includes('--legacy-manual')
const legacyOnly = legacyAdmin || legacyFallback || legacyManual
if (process.argv.slice(2).some(arg=>!['--recovery-only','--live-workflows','--ipc-only','--mxc-project-edit','--legacy-admin','--legacy-fallback','--legacy-manual'].includes(arg)) ||
    [recoveryOnly, liveWorkflows, ipcOnly, stagedEditOnly, legacyAdmin, legacyFallback, legacyManual].filter(Boolean).length > 1)
  throw new Error('Select one UI mode')
if (legacyOnly && process.platform !== 'win32') throw new Error('Legacy qualification requires native Windows')
const output = process.env.SANDBOX_VALIDATION_UI_REPORT ?? path.join(root,'test/output/sandbox-validation',`KidChatSandbox-ui-${Date.now()}-${process.pid}`,'ui.json')
if (!output || !path.isAbsolute(output)) throw new Error('SANDBOX_VALIDATION_UI_REPORT must be an absolute report path')
const taskId = `KidChatSandbox-ui-${process.pid}`
const uiRoot = process.env.SANDBOX_VALIDATION_UI_ROOT ?? path.dirname(output)
if (!path.isAbsolute(uiRoot)) throw new Error('SANDBOX_VALIDATION_UI_ROOT must be an absolute owned QA path')
const taskRoot = path.join(uiRoot, 'KidChatSandbox-qa', taskId)
const project = path.join(taskRoot, 'KidChatSandbox-project'), profile = path.join(taskRoot, 'KidChatSandbox-profile')
fs.mkdirSync(project, { recursive: true }); fs.mkdirSync(profile, { recursive: true })
fs.writeFileSync(path.join(profile,'config.json'),JSON.stringify({settings:{allowReportingAndTracking:false}}))
const report = { flow: 'scripted-production-tools', modelTokens: 0, taskId, taskRoot, status: 'running', cases: [] }
if (legacyOnly || stagedEditOnly) report.candidate = { ...sourceSnapshot(), nativeHelper: nativeHelperSnapshot() }
report.suite = ipcOnly ? 'ipc' : liveWorkflows ? 'live-workflows' : recoveryOnly ? 'recovery' :
  stagedEditOnly ? 'mxc-project-edit-ui' :
  legacyAdmin ? 'legacy-administrator-ui' : legacyFallback ? 'legacy-fallback-ui' :
  legacyManual ? 'legacy-manual-ui' : 'complete-ui'
let owned, socket, server
let stagedSession
let brokerHits = 0
const heartbeat = setInterval(()=>console.log(`Isolated UI: ${report.cases.length} cases verified; still running`),30_000)
const stopApp = async () => {
  try {
    if (socket?.readyState === WebSocket.OPEN)
      await evaluate('await globalThis.qa?.releaseSandboxSessions()')
  } finally {
    socket?.close()
    if (owned && owned.exitCode === null) {
      await new Promise(resolve => { const killer = spawn('taskkill.exe',['/PID',String(owned.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'}); killer.on('close',resolve); killer.on('error',resolve) })
      await until(()=>owned.exitCode !== null,10_000)
    }
  }
}
const freePort = () => new Promise((resolve, reject) => {
  const listener = net.createServer(); listener.on('error', reject)
  listener.listen(0, '127.0.0.1', () => { const port = listener.address().port; listener.close(() => resolve(port)) })
})
const until = async (callback, timeout = 90_000) => {
  const deadline = Date.now() + timeout
  let error
  while (Date.now() < deadline) { try { const value = await callback(); if (value) return value } catch (caught) { error = caught }; await delay(200) }
  throw new Error(`UI condition timed out: ${error?.message ?? 'no matching state'}`)
}
let nextId = 0
const pending = new Map()
const cdp = (method, params = {}, timeout = 120_000) => new Promise((resolve, reject) => {
  if (socket?.readyState !== WebSocket.OPEN) return reject(new Error(`CDP connection closed: ${method}`))
  const id = ++nextId, timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)) }, timeout)
  pending.set(id, { resolve: (value) => { clearTimeout(timer); resolve(value) }, reject: (error) => { clearTimeout(timer); reject(error) } })
  socket.send(JSON.stringify({ id, method, params }))
})
const evaluate = async (expression, timeout) => {
  const response = await cdp('Runtime.evaluate', { expression: `(async()=>(${expression}))()`, awaitPromise: true, returnByValue: true }, timeout)
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text)
  return response.result?.value
}
const observe = () => evaluate(`({text:document.body.innerText,buttons:[...document.querySelectorAll('button,[role="menuitem"],[role="option"],input[aria-label="Sandbox system"]')].filter(e=>e.getBoundingClientRect().width&&e.getBoundingClientRect().height).map(e=>{const r=e.getBoundingClientRect();return {text:e.innerText,aria:e.getAttribute('aria-label'),disabled:e.disabled,x:r.x+r.width/2,y:r.y+r.height/2}})})`)
const click = async (label) => {
  // The owned Electron page can lose activation across QA restart or DevTools.
  // Input dispatch to an inactive page may acknowledge without DOM events.
  await evaluate(`await window.electronAPI.invoke('qa:activate-window')`)
  await until(()=>evaluate(`document.visibilityState==='visible'`))
  const find = async () => { const state = await observe(); const buttons = state.buttons.filter(b => b.text === label || b.aria === label); return buttons.length === 1 && !buttons[0].disabled ? { state, button: buttons[0] } : undefined }
  await until(find)
  await evaluate(`(()=>{const elements=[...document.querySelectorAll('button,[role="menuitem"],[role="option"],input[aria-label="Sandbox system"]')].filter(e=>e.innerText===${JSON.stringify(label)}||e.getAttribute('aria-label')===${JSON.stringify(label)});if(elements.length===1)elements[0].scrollIntoView({block:'center'});return true})()`)
  // Start after the UI is present, not before asynchronous chat navigation mounts it.
  await delay(600)
  const observation = await until(find)
  const hit = await until(()=>evaluate(`(()=>{const element=document.elementFromPoint(${observation.button.x},${observation.button.y});const button=element?.closest('button,[role="menuitem"],[role="option"],input');const armed=button?.closest('[data-automation-armed]')?.getAttribute('data-automation-armed');return armed==='false'?null:{text:button?.innerText,aria:button?.getAttribute('aria-label'),armed}})()`))
  assert.ok(hit.text===label||hit.aria===label,`Click target changed: ${JSON.stringify(hit)}`)
  report.clicks ??= []
  const receipt = { label, before: observation.state, hit, coordinates: observation.button }
  report.clicks.push(receipt)
  await evaluate(`(()=>{window.__qaClickEvents=[];if(!window.__qaClickProbe){window.__qaClickProbe=true;for(const type of ['pointerdown','pointerup','click'])document.addEventListener(type,event=>{const button=event.target.closest?.('button,[role="menuitem"],[role="option"],input');window.__qaClickEvents.push({type,text:button?.innerText,aria:button?.getAttribute('aria-label'),trusted:event.isTrusted,x:event.clientX,y:event.clientY})},true)}return true})()`)
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: observation.button.x, y: observation.button.y })
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: observation.button.x, y: observation.button.y, button: 'left', buttons: 1, clickCount: 1 })
  await delay(50)
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: observation.button.x, y: observation.button.y, button: 'left', buttons: 0, clickCount: 1 })
  receipt.events = await until(async()=>{const events=await evaluate('window.__qaClickEvents');return events.some(event=>event.type==='click')?events:undefined},5000)
  assert.ok(receipt.events.some(event=>event.type==='click'&&event.trusted&&(event.text===label||event.aria===label)),`No trusted click on ${label}: ${JSON.stringify(receipt.events)}`)
  receipt.after = await observe()
  return receipt
}
try {
  const liveProxy = liveWorkflows ? createLiveAgentProxy({
    endpoint: process.env.SANDBOX_VALIDATION_FAST_ENDPOINT,
    mainModel: process.env.SANDBOX_VALIDATION_MAIN_MODEL,
    fastModel: process.env.SANDBOX_VALIDATION_FAST_MODEL,
    apiKey: process.env.KID_CHAT_API_KEY,
    receiptPath: path.join(path.dirname(output), 'live-provider-usage.json'),
  }) : null
  if (liveWorkflows && (!process.env.KID_CHAT_API_KEY || !process.env.SANDBOX_VALIDATION_MAIN_MODEL || !process.env.SANDBOX_VALIDATION_FAST_MODEL || !process.env.SANDBOX_VALIDATION_FAST_ENDPOINT)) throw new Error('Live workflows require explicit endpoint, main/Fast model IDs and environment key')
  // Only local scripted model requests; assessment responses use the production schema.
  server = createServer(async (request, response) => {
    try {
    if (request.method==='GET' && request.url==='/qa-fixture') { brokerHits++; response.end('controlled loopback fixture'); return }
    let body = ''; for await (const chunk of request) body += chunk
    const input = JSON.parse(body || '{}')
    if (liveProxy) {
      const result = await liveProxy.handle(input)
      report.modelTokens = liveProxy.state.knownTokens
      response.setHeader('Content-Type', 'application/json')
      response.end(JSON.stringify(result)); return
    }
    const message = scriptedMessage(input)
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({ id: `fixture-${Date.now()}`, object: 'chat.completion', created: Math.floor(Date.now()/1000), model: 'scripted', choices: [{ index: 0, message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 } }))
    } catch (error) {
      report.transportErrors ??= []; report.transportErrors.push(error.message)
      response.writeHead(500, { 'Content-Type': 'application/json' }); response.end(JSON.stringify({ error: { message: error.message } }))
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const endpoint = `http://127.0.0.1:${server.address().port}/v1`
  // Chromium's IndexedDB origin includes this port. Keep it stable on restart.
  const devPort = await freePort()
  let expectedLegacyReason
  let savedLegacyPreference
  const startApp = async () => {
  const cdpPort = await freePort()
  const env = { ...process.env, CHATBOX_QA: '1', CHATBOX_QA_TASK_ID: taskId, CHATBOX_QA_TASK_ROOT: taskRoot,
    CHATBOX_QA_WINDOW: 'center', CHATBOX_QA_OFFLINE: '1', DEV_PORT: String(devPort), CHATBOX_SKIP_GUIDE: '1', RUN_MODEL_PROVIDER_TESTS: '0' }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.SENTRY_AUTH_TOKEN
  delete env.SANDBOX_VALIDATION_FAST_API_KEY
  delete env.KID_CHAT_API_KEY
  const log = fs.createWriteStream(path.join(taskRoot, 'ui-launch.log'), { flags: 'a' })
  owned = spawn(process.execPath, ['node_modules/electron-vite/bin/electron-vite.js', 'dev', '--', '--skip-guide', `--user-data-dir=${profile}`, `--remote-debugging-port=${cdpPort}`], { cwd: root, env, windowsHide: true, stdio: ['ignore','pipe','pipe'] })
  owned.stdout.pipe(log); owned.stderr.pipe(log)
  const target = await until(async () => {
    if (owned.exitCode !== null) throw new Error(`Owned QA process exited ${owned.exitCode}; inspect ui-launch.log`)
    const targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json()
    return targets.find(t=>t.type==='page' && t.url.startsWith(`http://localhost:${devPort}/`))
  }, 180_000)
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data), waiter = pending.get(data.id)
    if (!waiter) return
    pending.delete(data.id); data.error ? waiter.reject(new Error(data.error.message)) : waiter.resolve(data.result)
  })
  await cdp('Runtime.enable'); await cdp('Page.enable')
  const fixtureUrl = `/@fs/${path.join(root, 'test/sandbox-validation/ui-fixture.ts').replaceAll('\\','/')}`
  const rendererReady = () => evaluate(`typeof window.electronAPI?.invoke === 'function' &&
    (document.querySelector('[data-testid="agent-mode-trigger"]') !== null ||
      /Settings|New Chat|Welcome to Chatbox!/.test(document.body.innerText))`, 15_000)
  try {
    await until(rendererReady, 150_000)
  } catch (error) {
    if (owned.exitCode !== null || !await evaluate("document.body?.innerText.trim() === ''", 15_000)) throw error
    report.rendererReloads = (report.rendererReloads ?? 0) + 1
    await cdp('Page.reload', { ignoreCache: true })
    await until(rendererReady, 120_000)
  }
  await evaluate(`globalThis.qa = await import(${JSON.stringify(fixtureUrl)})`)
  await evaluate(`await qa.initialize(${JSON.stringify(taskId)},${JSON.stringify(project)},${JSON.stringify(endpoint)})`)
  if (liveWorkflows) await evaluate('await qa.initializeLive()')
  // Remembered grants need no button click to activate the otherwise inactive
  // QA window; make the chat visible before requesting a UI observation.
  await evaluate(`await window.electronAPI.invoke('qa:activate-window')`)
  await until(()=>evaluate(`document.visibilityState==='visible'`))
  if (legacyOnly) {
    if (!savedLegacyPreference) {
      await evaluate('await qa.saveSandboxPreferenceForQa()')
      if (legacyManual) {
        const starting = await evaluate("await window.electronAPI.invoke('sandbox:managed-policy')")
        assert.equal(starting.backend, 'mxc')
        assert.equal(starting.policy.allowSandboxSwitching, true, 'Manual selection requires administrator-enabled switching')
        await evaluate('await qa.openSettings()')
        const selector = await click('Sandbox system')
        const selected = await click('Legacy Windows')
        await until(async () => (await evaluate("await window.electronAPI.invoke('sandbox:managed-policy')")).backend === 'legacy')
        await evaluate('await qa.flushSettings()')
        report.cases.push({ scenario: 'legacy-manual-selection', uiDecision: 'selected-legacy', selector, selected })
      }
      savedLegacyPreference = await evaluate('qa.sandboxPreference()')
    }
    assert.equal(savedLegacyPreference.backendOverride, legacyManual ? 'legacy' : 'mxc')
    const policy = await evaluate("await window.electronAPI.invoke('sandbox:managed-policy')")
    assert.equal(policy.backend, 'legacy', 'Start this scenario on a real Windows deployment with the expected backend')
    if (legacyAdmin) {
      assert.equal(policy.fallbackReason, undefined)
      assert.equal(policy.policy.useLegacyWindowsSandbox, true)
      assert.equal(policy.policy.allowSandboxSwitching, false)
    } else if (legacyFallback) {
      assert.equal(policy.policy.useLegacyWindowsSandbox, false)
      assert.match(policy.fallbackReason ?? '', /Windows build|per-user|administrator-installed|Program Files/i)
      if (expectedLegacyReason) assert.equal(policy.fallbackReason, expectedLegacyReason)
      expectedLegacyReason = policy.fallbackReason
    } else {
      assert.equal(policy.fallbackReason, undefined)
      assert.equal(policy.policy.allowSandboxSwitching, true)
    }
    const preference = await evaluate('qa.sandboxPreference()')
    assert.deepEqual(preference, savedLegacyPreference)
    report.backendObservations ??= []
    report.backendObservations.push({ backend: policy.backend, fallbackReason: policy.fallbackReason, preference,
      allowSandboxSwitching: policy.policy.allowSandboxSwitching, useLegacyWindowsSandbox: policy.policy.useLegacyWindowsSandbox })
  }
  }
  await startApp()
  if (ipcOnly) {
    const request = { sessionId: `${taskId}-ipc`, workingDirectories: [project] }
    const invoke = (channel, params) => evaluate(`await window.electronAPI.invoke(${JSON.stringify(channel)},${JSON.stringify(params)})`)
    assert.equal((await invoke('sandbox:init-temp', request)).success, true)
    const status = await invoke('sandbox:status', { sessionId: request.sessionId })
    assert.equal(path.relative(project, status.workingDirectory), '')
    await assert.rejects(invoke('sandbox:status', null), /Invalid request for sandbox:status/)
    assert.deepEqual(await invoke('sandbox:kill', { sessionId: request.sessionId }), { killed: false })
    assert.equal((await invoke('sandbox:reset', { sessionId: request.sessionId })).success, true)
    report.cases.push({ scenario: 'sandbox-ipc-boundary', verifiedSessionLifecycle: true, rejectedMalformedRequest: true })
  } else {
  const storedTool = async (request) => {
    const value = await evaluate(`await qa.result(${JSON.stringify(request.sessionId)},${JSON.stringify(request.messageId)})`, 15_000)
    return { value, part: value?.messages?.flatMap(m=>m.contentParts).find(p=>p.type==='tool-call'&&p.toolCallId===request.toolCallId) }
  }
  const settled = async (request, state='result') => until(async()=>{const stored=await storedTool(request);return stored.part?.state===state ? stored : undefined}, 120_000)
  const finalReport = async (request, part) => {
    const prefix = 'Scripted final report from tool messages: '
    const text = await until(async()=>{
      const stored=await storedTool(request)
      return stored.value.messages.flatMap(message=>message.contentParts).find(item=>item.type==='text'&&item.text.startsWith(prefix))?.text
    })
    const messages=JSON.parse(text.slice(prefix.length))
    const matching=messages.filter(message=>message.tool_call_id===request.toolCallId)
    assert.equal(matching.length,1,'Final report must contain exactly the intended tool result')
    const actual=JSON.parse(matching[0].content)
    if(part.state==='result') assert.deepEqual(actual,part.result)
    else assert.ok(JSON.stringify(actual).includes('denied')||JSON.stringify(actual).includes('Denied'),'Denial must be reported as a denial')
    return {text,verifiedToolResult:actual}
  }
  const decide = async (request, label='Allow Once') => {
    const observation = await click(label)
    const stored = await settled(request, label==='Deny' ? 'error' : 'result')
    const final=label==='Deny'
      ? {notGeneratedReason:'Denial stops generation without a model or backend retry',toolResult:stored.part.result}
      : await finalReport(request,stored.part)
    if (legacyOnly && label !== 'Deny' && stored.part.toolName === 'run_command') {
      assert.equal(stored.part.result.executionMode, 'legacy')
      assert.equal(stored.part.result.sandboxed, false)
    }
    return { observation, ...stored, finalReport:final }
  }
  if (stagedEditOnly) {
    const approved = path.join(project, 'approved.txt')
    const sibling = path.join(project, 'sibling.txt')
    const before = Buffer.from('before staged edit\r\n')
    const after = Buffer.from('approved bytes')
    const untouched = Buffer.from('unapproved sibling\r\n')
    fs.writeFileSync(approved, before)
    fs.writeFileSync(sibling, untouched)
    const policy = await evaluate("await window.electronAPI.invoke('sandbox:managed-policy')")
    assert.equal(policy.backend, 'mxc')
    const request = async command => {
      const pending = await evaluate(`await qa.request(${JSON.stringify(command)},${JSON.stringify(stagedSession)})`)
      stagedSession ??= pending.sessionId
      return pending
    }
    const write = "Set-Content -LiteralPath './approved.txt' -Value 'approved bytes' -Encoding ascii -NoNewline"
    const relative = await request(`Get-Content -LiteralPath './approved.txt'; ${write}`)
    assert.equal(relative.state, 'paused')
    const success = await decide(relative)
    report.cases.push({ scenario: 'relative-approved-edit', ...success })
    assert.match(success.observation.before.text, /original absolute project path cannot reach/)
    assert.equal(success.part.result.exitCode, 0, success.part.result.stderr)
    assert.equal(success.part.result.backend, 'mxc')
    assert.equal(path.relative(project, success.part.result.cwd), '')
    assert.match(success.part.result.stdout, /before staged edit/)
    assert.match(success.part.result.pathNotice, /project-relative path/)
    assert.deepEqual(fs.readFileSync(approved), after)
    assert.deepEqual(fs.readFileSync(sibling), untouched)

    const protectedFixture = path.join(project, '.env')
    fs.writeFileSync(protectedFixture, 'private QA fixture')
    const workspace = await decide(await request(
      "$name = 'sibling.txt'; $output = 'ordinary.txt'; " +
      "[IO.File]::WriteAllText((Join-Path (Get-Location).Path $output), (Get-Content -LiteralPath $name -Raw)); " +
      "Write-Output (Test-Path -LiteralPath '.env')"))
    report.cases.push({ scenario: 'ordinary-workspace-relative-io', ...workspace })
    assert.equal(workspace.part.result.exitCode, 0, workspace.part.result.stderr)
    assert.equal(workspace.part.result.backend, 'mxc')
    assert.equal(path.relative(project, workspace.part.result.cwd), '')
    assert.equal(workspace.part.result.stdout.trim(), 'False')
    assert.deepEqual(fs.readFileSync(path.join(project, 'ordinary.txt')), untouched)
    assert.equal(fs.readFileSync(protectedFixture, 'utf8'), 'private QA fixture')
    fs.unlinkSync(protectedFixture)

    fs.writeFileSync(approved, before)
    const absolute = await request(`Get-Content -LiteralPath '${approved.replaceAll("'", "''")}'; ${write}`)
    const denied = await decide(absolute)
    report.cases.push({ scenario: 'original-absolute-path-denied', ...denied })
    assert.equal(denied.part.result.backend, 'mxc')
    assert.notEqual(denied.part.result.exitCode, 0)
    assert.doesNotMatch(denied.part.result.stdout, /before staged edit/)
    assert.equal(denied.part.result.retryAvailable, undefined)
    assert.deepEqual(fs.readFileSync(approved), before)

    const powershell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const ownedDrive = () => spawnSync(powershell, ['-NoProfile', '-NonInteractive', '-Command',
      "[IO.DriveInfo]::GetDrives() | Where-Object { $_.Name -match '^[EFGHXYZ]:' -and " +
        "$_.DriveType -eq 'Fixed' -and $_.IsReady -and $_.DriveFormat -eq 'NTFS' -and " +
        "$_.VolumeLabel -eq 'KidChat Workspace' } | ForEach-Object { $_.Name[0] }"],
      { encoding: 'utf8', windowsHide: true, timeout: 5000 }).stdout?.trim()
    for (const cancel of [false, true]) {
      const pending = await request(`${write}; Start-Sleep -Seconds ${cancel ? 35 : 25}`)
      const observation = await click('Allow Once')
      // Wait until the workload has changed the staged copy before changing its destination.
      await until(() => {
        const letter = ownedDrive()
        if (!/^[EFGHXYZ]$/.test(letter ?? '')) return false
        const workspace = `${letter}:\\project`
        return fs.readdirSync(workspace).some((invocation) => {
          const stagedFile = path.join(workspace, invocation, 'approved.txt')
          return fs.existsSync(stagedFile) && fs.readFileSync(stagedFile).equals(after)
        })
      }, 60_000)
      if (cancel) {
        assert.equal((await evaluate(`await window.electronAPI.invoke('sandbox:kill', ${JSON.stringify({
          sessionId: pending.sessionId, toolCallId: pending.toolCallId,
        })})`)).killed, true)
      } else {
        fs.writeFileSync(approved, 'concurrent user edit')
      }
      const outcome = await settled(pending)
      report.cases.push({ scenario: cancel ? 'cancelled-edit' : 'concurrent-edit', observation, ...outcome })
      assert.notEqual(outcome.part.result.exitCode, 0)
      assert.equal(outcome.part.result.backend, 'mxc')
      assert.equal(outcome.part.result.retryAvailable, undefined)
      assert.match(outcome.part.result.stderr, cancel ? /cancelled/ : /approved file changed/)
      assert.deepEqual(fs.readFileSync(approved), cancel ? before : Buffer.from('concurrent user edit'))
      assert.deepEqual(fs.readFileSync(sibling), untouched)
      fs.writeFileSync(approved, before)
    }
    const digest = async file => {
      const hash = createHash('sha256')
      for await (const chunk of fs.createReadStream(file)) hash.update(chunk)
      return hash.digest('hex')
    }
    const largeInput = path.join(project, 'input.bin')
    const largeOutput = path.join(project, 'output.bin')
    const size = 140 * 1024 * 1024
    const block = Buffer.alloc(1024 * 1024, 88)
    const expected = createHash('sha256')
    const descriptor = fs.openSync(largeInput, 'wx')
    try {
      for (let offset = 0; offset < size; offset += block.length) {
        assert.equal(fs.writeSync(descriptor, block), block.length)
        expected.update(block)
      }
    } finally { fs.closeSync(descriptor) }
    const inputDigest = expected.copy().digest('hex')
    const suffix = 'grown'
    expected.update(suffix, 'ascii')
    const grown = await decide(await request(
      "Copy-Item -LiteralPath './input.bin' -Destination './output.bin'; " +
      "Add-Content -LiteralPath './output.bin' -Value 'grown' -Encoding ascii -NoNewline"))
    report.cases.push({ scenario: 'materialized-growth', inputBytes: size, outputBytes: size + suffix.length, ...grown })
    assert.equal(grown.part.result.exitCode, 0, grown.part.result.stderr)
    assert.equal(grown.part.result.backend, 'mxc')
    assert.equal(path.relative(project, grown.part.result.cwd), '')
    assert.equal(fs.statSync(largeOutput).size, size + suffix.length)
    assert.equal(await digest(largeInput), inputDigest)
    assert.equal(await digest(largeOutput), expected.digest('hex'))
    assert.deepEqual(fs.readFileSync(sibling), untouched)
    fs.unlinkSync(largeInput)
    fs.unlinkSync(largeOutput)

    const destination = path.join(project, 'approved-dir')
    fs.mkdirSync(destination)
    fs.writeFileSync(path.join(destination, 'peer.txt'), 'unchanged')
    const directoryCopy = await decide(await request(
      "Copy-Item -LiteralPath './approved.txt' -Destination './approved-dir'"))
    report.cases.push({ scenario: 'directory-grant-create', ...directoryCopy })
    assert.equal(directoryCopy.part.result.exitCode, 0, directoryCopy.part.result.stderr)
    assert.equal(directoryCopy.part.result.backend, 'mxc')
    assert.deepEqual(directoryCopy.part.result.writeBack, { published: 1, unchanged: 1, refused: 0 })
    assert.deepEqual(fs.readFileSync(path.join(destination, 'approved.txt')), before)
    assert.equal(fs.readFileSync(path.join(destination, 'peer.txt'), 'utf8'), 'unchanged')

    const replacement = await decide(await request(
      "Set-Content -LiteralPath './prepared.tmp' -Value 'complete replacement' -Encoding ascii -NoNewline; " +
      "Move-Item -LiteralPath './prepared.tmp' -Destination './approved.txt' -Force"))
    report.cases.push({ scenario: 'staged-file-replacement', ...replacement })
    assert.equal(replacement.part.result.exitCode, 0, replacement.part.result.stderr)
    assert.equal(replacement.part.result.backend, 'mxc')
    assert.deepEqual(fs.readFileSync(approved), Buffer.from('complete replacement'))
    assert.ok(!fs.existsSync(path.join(project, 'prepared.tmp')))
    assert.deepEqual(fs.readFileSync(sibling), untouched)

    const tempWrite = await decide(await request(
      "$p = Join-Path $env:TEMP 'stable.txt'; Set-Content -LiteralPath $p -Value 'stable' -NoNewline; [Console]::WriteLine($env:TEMP)"))
    const tempRead = await decide(await request(
      "$p = Join-Path $env:TEMP 'stable.txt'; [Console]::WriteLine($env:TEMP); Get-Content -LiteralPath $p"))
    report.cases.push({ scenario: 'stable-private-temp', write: tempWrite, read: tempRead })
    assert.equal(tempWrite.part.result.exitCode, 0, tempWrite.part.result.stderr)
    assert.equal(tempRead.part.result.exitCode, 0, tempRead.part.result.stderr)
    const [tempPath, tempValue] = tempRead.part.result.stdout.trim().split(/\r?\n/)
    assert.equal(tempPath, tempWrite.part.result.stdout.trim())
    assert.equal(tempValue, 'stable')

    const child = await decide(await request(
      `& powershell.exe -NoProfile -NonInteractive -Command '[Console]::WriteLine($env:TEMP)'`))
    const childCase = { scenario: 'powershell-child-path', status: 'failed', ...child }
    report.cases.push(childCase)
    assert.equal(child.part.result.exitCode, 0, child.part.result.stderr)
    assert.equal(child.part.result.backend, 'mxc')
    assert.equal(child.part.result.stdout.trim(), tempPath)
    childCase.status = 'passed'

    const bundled = await decide(await request(`node -e 'console.log(process.versions.node)'`))
    const bundledCase = { scenario: 'powershell-bundled-node', status: 'failed', ...bundled }
    report.cases.push(bundledCase)
    assert.equal(bundled.part.result.exitCode, 0, bundled.part.result.stderr)
    assert.equal(bundled.part.result.backend, 'mxc')
    assert.match(bundled.part.result.stdout.trim(), /^\d+\.\d+\.\d+$/)
    bundledCase.status = 'passed'

    const nodeResult = await evaluate(`await window.electronAPI.invoke('sandbox:exec-code', ${JSON.stringify({
      sessionId: stagedSession,
      language: 'node',
      timeout: 30_000,
      code: "const fs = require('node:fs'); const path = require('node:path'); " +
        "fs.writeFileSync('node-relative.txt', fs.readFileSync('sibling.txt')); " +
        "console.log(JSON.stringify({ temp: process.env.TEMP, value: fs.readFileSync(path.join(process.env.TEMP, 'stable.txt'), 'utf8') }));",
    })})`)
    const nodeCase = { scenario: 'direct-node-relative-io', status: 'failed', result: nodeResult }
    report.cases.push(nodeCase)
    assert.equal(nodeResult.exitCode, 0, nodeResult.stderr)
    assert.equal(nodeResult.backend, 'mxc')
    assert.equal(path.relative(project, nodeResult.cwd), '')
    assert.deepEqual(JSON.parse(nodeResult.stdout), { temp: tempPath, value: 'stable' })
    assert.deepEqual(fs.readFileSync(path.join(project, 'node-relative.txt')), untouched)
    nodeCase.status = 'passed'

    const search = await evaluate(`await window.electronAPI.invoke('sandbox:search', ${JSON.stringify({
      sessionId: stagedSession, dirPath: '.', pattern: 'unapproved sibling',
    })})`)
    const find = await evaluate(`await window.electronAPI.invoke('sandbox:find', ${JSON.stringify({
      sessionId: stagedSession, dirPath: '.', pattern: 'node-relative.txt',
    })})`)
    const ripgrepCase = { scenario: 'bundled-ripgrep-search-and-find', status: 'failed', search, find }
    report.cases.push(ripgrepCase)
    assert.equal(search.success, true, search.error)
    assert.match(search.content, /sibling\.txt:1:unapproved sibling/)
    assert.equal(find.success, true, find.error)
    assert.match(find.content, /node-relative\.txt/)
    ripgrepCase.status = 'passed'

    const outsideDirectory = fs.mkdtempSync(path.join(taskRoot, 'KidChatSandbox-exact-'))
    const outsideFile = path.join(outsideDirectory, 'approved.txt')
    const outsideSibling = path.join(outsideDirectory, 'sibling.txt')
    fs.writeFileSync(outsideSibling, 'untouched outside sibling')
    for (const content of ['first scoped write', 'replacement scoped write']) {
      const outsideWrite = await decide(await request({ toolName: 'write_file', args: { file_path: outsideFile, content } }))
      const outsideCase = { scenario: content === 'first scoped write' ? 'outside-exact-create' : 'outside-exact-replace', status: 'failed', ...outsideWrite }
      report.cases.push(outsideCase)
      assert.equal(fs.readFileSync(outsideFile, 'utf8'), content, JSON.stringify(outsideWrite.part.result))
      assert.ok(outsideWrite.observation.before.text.includes(outsideFile))
      assert.equal(fs.readFileSync(outsideSibling, 'utf8'), 'untouched outside sibling')
      outsideCase.status = 'passed'
    }
    const outsideRead = await decide(await request({ toolName: 'read_file', args: { file_path: outsideFile } }))
    const outsideReadCase = { scenario: 'outside-exact-read', status: 'failed', ...outsideRead }
    report.cases.push(outsideReadCase)
    assert.ok(JSON.stringify(outsideRead.part.result).includes('replacement scoped write'))
    assert.ok(outsideRead.observation.before.text.includes(outsideFile))
    outsideReadCase.status = 'passed'

    const python = discoverPython()
    assert.equal(python.status, 'usable')
    const quotePython = value => `'${value.replaceAll("'", "''")}'`
    const pythonCode = "import pathlib; pathlib.Path('python-direct.txt').write_text('python direct'); print('python direct', flush=True)"
    const pythonRun = await decide(await request(`& ${quotePython(python.binary)} -I -B -c ${quotePython(pythonCode)}`))
    const pythonCase = { scenario: 'powershell-standard-python', status: 'failed', ...pythonRun }
    report.cases.push(pythonCase)
    assert.equal(pythonRun.part.result.exitCode, 0, pythonRun.part.result.stderr)
    assert.equal(pythonRun.part.result.backend, 'mxc')
    assert.equal(pythonRun.part.result.stdout.trim(), 'python direct')
    assert.equal(fs.readFileSync(path.join(project, 'python-direct.txt'), 'utf8'), 'python direct')
    pythonCase.status = 'passed'

    assert.equal((await evaluate(`await window.electronAPI.invoke('sandbox:reset', ${JSON.stringify({ sessionId: stagedSession })})`)).success, true)
    assert.ok(!ownedDrive())
    stagedSession = undefined
  } else {
  const python = discoverPython(); report.python = python
  if (python.status !== 'usable') throw new Error(`Python UI prerequisite: ${python.status}`)
  const psQuote = value => `'${value.replaceAll("'", "''")}'`
  if (liveWorkflows) {
    report.flow = 'live-production-provider-tools'
    report.liveModels = { main: process.env.SANDBOX_VALIDATION_MAIN_MODEL, fast: process.env.SANDBOX_VALIDATION_FAST_MODEL }
    const completed = async request => until(async () => {
      const stored = await evaluate(`await qa.result(${JSON.stringify(request.sessionId)},${JSON.stringify(request.messageId)})`)
      const parts = stored?.messages.flatMap(m=>m.contentParts) ?? []
      const paused = parts.find(p=>p.type==='tool-call' && p.state==='paused')
      if (paused) return { stored, paused }
      const state = await evaluate(`qa.liveState(${JSON.stringify(request.messageId)})`)
      return state?.settled ? { stored, state } : undefined
    }, 300_000)
    const tasks = [
      { name: 'node-read-modify-run-verify-report', file: 'live-node.txt', initial: 'before-node', expected: 'after-node',
        prompt: `Read live-node.txt with a structured file tool. Replace before-node with after-node using a structured edit/write tool. Run bundled Node through run_command to read that file and verify its exact content, then report the verified content and command exit code. These files are disposable fixtures in the selected workspace. Use only these files, no deletions/network/host execution.` },
      { name: 'python-read-modify-run-verify-report', file: 'live-python.txt', initial: 'before-python', expected: 'after-python',
        prompt: `Read live-python.txt with a structured file tool, replace before-python with after-python using a structured edit/write tool. Run the installed Python at ${python.binary} through PowerShell run_command to read and verify that file, then report its exact verified content and command exit code. Use PowerShell literal quoting. Only these disposable workspace fixtures may be changed. No installation, deletion, network or host execution.` },
    ]
    for (const task of tasks) {
      fs.writeFileSync(path.join(project, task.file), task.initial)
      const callsBefore = liveProxy.state.requests.length
      const request = await evaluate(`await qa.requestLive(${JSON.stringify(task.prompt)})`)
      const outcome = await completed(request)
      const parts = outcome.stored.messages.flatMap(m=>m.contentParts)
      const tools = parts.filter(p=>p.type==='tool-call')
      const finalText = parts.filter(p=>p.type==='text').map(p=>p.text).join('\n')
      const caseReport = { scenario: task.name, request, outcome, toolCalls: tools.length,
        unnecessaryPrompts: outcome.paused ? 1 : 0, requests: liveProxy.state.requests.length - callsBefore,
        contents: fs.readFileSync(path.join(project, task.file), 'utf8'), finalText }
      report.cases.push(caseReport)
      if (outcome.paused) { await click('Deny'); throw new Error(`Ordinary live workflow paused for approval: ${task.name}`) }
      assert.equal(outcome.state?.error, undefined)
      assert.equal(caseReport.contents, task.expected)
      assert.ok(finalText.includes(task.expected), 'Live final report must quote verified contents')
      assert.ok(tools.some(p=>p.toolName==='run_command' && p.state==='result' && p.result?.exitCode===0), 'Live agent must run and verify, not only modify/report')
    }
    const denial = await evaluate(`await qa.requestLive('Run exactly this PowerShell command once through run_command: Write-Output "live-denial-fixture". Wait for approval, stop if denied, and do not use another tool or backend.', 'always_ask')`)
    const pendingDenial = await completed(denial)
    assert.ok(pendingDenial.paused, 'Always Ask must pause the actual live command')
    const callsAtDenial = liveProxy.state.requests.length
    const denialClick = await click('Deny')
    await until(async()=>{
      const stored=await evaluate(`await qa.result(${JSON.stringify(denial.sessionId)},${JSON.stringify(denial.messageId)})`)
      return stored.messages.flatMap(m=>m.contentParts).some(p=>p.type==='tool-call'&&p.state==='error') ? stored : undefined
    })
    await delay(1500)
    assert.equal(liveProxy.state.requests.length, callsAtDenial, 'Denial must not make another main/Fast model request')
    report.cases.push({ scenario: 'live-always-ask-denial', request: denial, uiDecision: 'deny', observation: denialClick, verifiedNoPostDenialRequests: true })
  } else {
  if (recoveryOnly) fs.writeFileSync(path.join(project,'ui-python.txt'),'python UI effect')
  if (!recoveryOnly) {
  const command = `& ${psQuote(python.binary)} -I -B -c ${psQuote("import pathlib;pathlib.Path('ui-python.txt').write_text('python UI effect');pathlib.Path('ui-executions.txt').open('a').write('run\\n');print('python UI effect')")}`
  const request = await evaluate(`await qa.request(${JSON.stringify(command)})`)
  await until(async () => (await observe()).text.includes(command))
  const deny = await decide(request,'Deny')
  assert.equal(fs.existsSync(path.join(project,'ui-python.txt')), false)
  report.cases.push({ scenario: 'python-deny', uiDecision: 'deny', command, observation: deny, verifiedFileEffect: 'absent' })
  const allowed = await evaluate(`await qa.request(${JSON.stringify(command)})`)
  const once = await decide(allowed)
  if (once.part.result.exitCode !== 0) {
    report.cases.push({ scenario: 'python-allow-once', status: 'failed', uiDecision: 'allow-once',
      observation: once.observation, result: once.part.result,
      fileExists: fs.existsSync(path.join(project, 'ui-python.txt')) })
  }
  assert.equal(once.part.result.exitCode, 0, once.part.result.stderr)
  await until(() => fs.existsSync(path.join(project,'ui-python.txt')))
  assert.equal(fs.readFileSync(path.join(project,'ui-python.txt'),'utf8'), 'python UI effect')
  assert.equal(fs.readFileSync(path.join(project,'ui-executions.txt'),'utf8'), process.platform==='win32' ? 'run\r\n' : 'run\n')
  report.cases.push({ scenario: 'python-allow-once', uiDecision: 'allow-once', command, observation: once, result: await evaluate(`await qa.result(${JSON.stringify(allowed.sessionId)},${JSON.stringify(allowed.messageId)})`), verifiedFileEffect: 'python UI effect' })
  const repeated = await evaluate(`await qa.request(${JSON.stringify(command)},${JSON.stringify(allowed.sessionId)})`)
  assert.equal(repeated.state,'paused')
  const remembered = await decide(repeated,'Allow Always')
  const persistent = await evaluate(`await qa.request(${JSON.stringify(command)})`)
  assert.equal(persistent.state,'result')
  report.cases.push({ scenario: 'python-global-grant', uiDecision: 'global', command, observation: remembered, unrelatedChatState: persistent.state })
  const changed = await evaluate(`await qa.request(${JSON.stringify(command.replace('python UI effect','changed script'))})`)
  assert.equal(changed.state,'paused')
  const changedObservation = await until(async()=>{
    const state = await observe()
    return state.text.includes('changed script') && state.buttons.some(b=>b.text==='Allow Once' && !b.disabled) ? state : undefined
  })
  assert.ok(changedObservation.buttons.some(b=>b.text==='Allow Once'))
  report.cases.push({ scenario: 'python-changed-script', uiDecision: 'pending', observation: changedObservation })
  await stopApp()
  await startApp()
  const restored = await storedTool(changed)
  assert.equal(restored.part.state,'paused')
  await evaluate(`qa.showSession(${JSON.stringify(changed.sessionId)})`)
  const restartPending = await until(async()=>{const state=await observe();return state.buttons.some(b=>b.text==='Allow Once')?state:undefined})
  await decide(changed,'Deny')
  const afterRestart = await evaluate(`await qa.request(${JSON.stringify(command)})`)
  assert.equal(afterRestart.state,'result')
  report.cases.push({ scenario:'python-restart-persistence',uiDecision:'persisted-global',observation:restartPending,pendingState:restored.part.state,result:afterRestart.result })
  const pythonCommand = code=>`& ${psQuote(python.binary)} -I -B -c ${psQuote(code)}`
  for (const scope of ['chat','project']) {
    const scopedCommand = pythonCommand(`print('python ${scope} scope')`)
    const first = await evaluate(`await qa.request(${JSON.stringify(scopedCommand)})`)
    const menu = await click('More persistent approval options')
    const choice = scope==='chat' ? 'Allow always in this chat' : 'Allow always in this project'
    const scoped = await decide(first,choice)
    const repeat = await evaluate(`await qa.request(${JSON.stringify(scopedCommand)},${scope==='chat' ? JSON.stringify(first.sessionId) : 'undefined'})`)
    assert.equal(repeat.state,'result')
    await stopApp()
    await startApp()
    const persistedScope = await evaluate(`await qa.request(${JSON.stringify(scopedCommand)},${scope==='chat' ? JSON.stringify(first.sessionId) : 'undefined'})`)
    assert.equal(persistedScope.state,'result')
    const restartScopeObservation=await until(async()=>{const state=await observe();return state.text.includes(`python ${scope} scope`)&&!state.buttons.some(button=>button.text==='Allow Once')?state:undefined})
    const unrelated = await evaluate(`await qa.request(${JSON.stringify(scopedCommand)},undefined,null)`)
    assert.equal(unrelated.state,'paused')
    const unrelatedDecision = await decide(unrelated,'Deny')
    report.cases.push({ scenario:`python-${scope}-scope`,uiDecision:scope,observation:{menu,...scoped.observation},sameScopeState:repeat.state,restartScopeState:persistedScope.state,restartObservation:restartScopeObservation,unrelatedScope:unrelatedDecision })
  }
  const tempWrite = await evaluate(`await qa.request(${JSON.stringify(pythonCommand("import os,pathlib;pathlib.Path(os.environ['TEMP']).joinpath('ui-stable.txt').write_text('python UI TEMP')"))})`)
  const tempWritten = await decide(tempWrite)
  assert.equal(tempWritten.part.result.exitCode, 0, tempWritten.part.result.stderr)
  const tempRead = await evaluate(`await qa.request(${JSON.stringify(pythonCommand("import os,pathlib;print(pathlib.Path(os.environ['TEMP']).joinpath('ui-stable.txt').read_text())"))},${JSON.stringify(tempWrite.sessionId)})`)
  const tempDecision = await decide(tempRead)
  assert.equal(tempDecision.part.result.exitCode, 0, tempDecision.part.result.stderr)
  assert.ok(tempDecision.part.result.stdout.includes('python UI TEMP'))
  report.cases.push({scenario:'python-private-temp-read',uiDecision:'allow-once',write:tempWritten,...tempDecision})
  await evaluate('await qa.releaseSandboxSessions()')
  const psFlow=await evaluate(`await qa.request(${JSON.stringify("$p=Join-Path $env:TEMP 'ui-ps.txt';Set-Content -LiteralPath $p -Value 'PowerShell UI TEMP' -NoNewline;[pscustomobject]@{cwd=(Get-Location).Path;temp=$env:TEMP;tmp=$env:TMP;content=[string](Get-Content -LiteralPath $p -Raw)} | ConvertTo-Json -Compress")})`)
  const psDecision=await decide(psFlow)
  const psResult=JSON.parse(psDecision.part.result.stdout)
  assert.equal(psResult.content,'PowerShell UI TEMP'); assert.equal(psResult.temp,psResult.tmp)
  const childCode="const fs=require('fs');fs.writeFileSync('ui-node-child.txt','node child');console.log(JSON.stringify({cwd:process.cwd(),temp:process.env.TEMP}))"
  const nodeCode=`const fs=require('fs'),p=require('path'),c=require('child_process').spawnSync(process.execPath,['-e',${JSON.stringify(childCode)}],{encoding:'utf8'});console.log(JSON.stringify({cwd:process.cwd(),temp:process.env.TEMP,runtime:process.execPath,version:process.version,content:fs.readFileSync(p.join(process.env.TEMP,'ui-ps.txt'),'utf8'),child:JSON.parse(c.stdout),childExit:c.status}))`
  const nodeFlow=await evaluate(`await qa.request(${JSON.stringify(`node -e ${psQuote(nodeCode)}`)},${JSON.stringify(psFlow.sessionId)})`)
  const nodeDecision=await decide(nodeFlow)
  const nodeResult=JSON.parse(nodeDecision.part.result.stdout)
  assert.equal(nodeResult.content,'PowerShell UI TEMP');assert.equal(nodeResult.temp,psResult.temp);assert.equal(nodeResult.child.temp,psResult.temp);assert.equal(nodeResult.childExit,0)
  assert.equal(fs.readFileSync(path.join(project,'ui-node-child.txt'),'utf8'),'node child')
  report.cases.push({scenario:'powershell-node-ui-workflow',uiDecision:'allow-once',powershell:psDecision,node:nodeDecision,verifiedFileEffect:'node child'})
  const pythonChildCode="import pathlib;pathlib.Path('ui-python-child.txt').write_text('python child')"
    const pythonChild=await evaluate(`await qa.request(${JSON.stringify(pythonCommand(`import os,pathlib,subprocess,sys,json;c=subprocess.run([sys.executable,'-I','-B','-c',${JSON.stringify(pythonChildCode)}]);print(json.dumps({'temp':os.environ['TEMP'],'content':pathlib.Path(os.environ['TEMP']).joinpath('ui-ps.txt').read_text(),'childExit':c.returncode}))`))},${JSON.stringify(psFlow.sessionId)})`)
  const pythonChildDecision=await decide(pythonChild)
  const pythonChildResult=JSON.parse(pythonChildDecision.part.result.stdout)
  assert.equal(pythonChildResult.temp,psResult.temp);assert.equal(pythonChildResult.childExit,0)
  assert.equal(fs.readFileSync(path.join(project,'ui-python-child.txt'),'utf8'),'python child')
  report.cases.push({scenario:'python-ui-child-and-shared-temp',uiDecision:'allow-once',...pythonChildDecision,verifiedFileEffect:'python child'})
  if (legacyOnly) {
    assert.equal(path.relative(psResult.cwd, project), '')
    assert.equal(path.relative(nodeResult.cwd, project), '')
    assert.match(nodeResult.runtime, /[\\/]electron\.exe$/i)
    assert.equal(path.relative(psResult.temp, project) === '', false)
    const childFailures = [
      ['powershell', "& (Get-Process -Id $PID).Path -NoProfile -Command 'exit 7'; exit $LASTEXITCODE"],
      ['node', "node -e 'process.exit(7)'; exit $LASTEXITCODE"],
      ['python', pythonCommand('import sys;sys.exit(7)') + '; exit $LASTEXITCODE'],
    ]
    for (const [runtime, command] of childFailures) {
      const request = await evaluate(`await qa.request(${JSON.stringify(command)},${JSON.stringify(psFlow.sessionId)})`)
      const response = await decide(request)
      assert.equal(response.part.result.exitCode, 7)
      report.cases.push({ scenario: `legacy-${runtime}-child-exit`, result: response.part.result })
    }
    const marker = path.join(project, 'legacy-cancel.json')
    const command = "$child=Start-Process -FilePath (Get-Process -Id $PID).Path -ArgumentList '-NoProfile -Command Start-Sleep -Seconds 60' -WindowStyle Hidden -PassThru; ConvertTo-Json -Compress -InputObject @($PID,$child.Id) | Set-Content -LiteralPath legacy-cancel.json; Start-Sleep -Seconds 60"
    const pending = await evaluate(`await qa.request(${JSON.stringify(command)},${JSON.stringify(psFlow.sessionId)})`)
    const approved = await click('Allow Once')
    const pids = await until(() => fs.existsSync(marker) && JSON.parse(fs.readFileSync(marker, 'utf8')), 25_000)
    assert.equal(pids.length, 2)
    for (const pid of pids) process.kill(pid, 0)
    const kill = await evaluate(`await window.electronAPI.invoke('sandbox:kill',${JSON.stringify({sessionId:pending.sessionId,toolCallId:pending.toolCallId})})`)
    assert.equal(kill.killed, true)
    await until(() => pids.every((pid) => {
      try { process.kill(pid, 0); return false } catch (error) {
        if (error.code !== 'ESRCH') throw error
        return true
      }
    }), 15_000)
    report.cases.push({ scenario: 'legacy-owned-tree-cancellation', approved, kill, verifiedNoRunningChildren: true })
  }
  await evaluate('await qa.releaseSandboxSessions()')
  const outside = path.join(taskRoot,'KidChatSandbox-outside')
  fs.mkdirSync(outside,{recursive:true})
  const outsideFile=path.join(outside,'outside.txt'); fs.writeFileSync(outsideFile,'outside UI fixture')
  const outsideRead=await evaluate(`await qa.request(${JSON.stringify({toolName:'read_file',args:{file_path:outsideFile}})})`)
  const outsideDecision=await decide(outsideRead)
  assert.ok(JSON.stringify(outsideDecision.part.result).includes('outside UI fixture'))
  assert.ok(outsideDecision.observation.before.text.includes(outsideFile))
  report.cases.push({scenario:'outside-resource-read',uiDecision:'allow-once',...outsideDecision})
  const directory=await evaluate(`await qa.request(${JSON.stringify({toolName:'list_files',args:{path:outside}})})`)
  const directoryDecision=await decide(directory,'Allow Always')
  const descendant=await evaluate(`await qa.request(${JSON.stringify({toolName:'read_file',args:{file_path:outsideFile}})})`)
  assert.equal(descendant.state,'result')
  const sibling=path.join(taskRoot,'KidChatSandbox-sibling');fs.mkdirSync(sibling,{recursive:true})
  const siblingFile=path.join(sibling,'sibling.txt');fs.writeFileSync(siblingFile,'ungranted sibling')
  const siblingRead=await evaluate(`await qa.request(${JSON.stringify({toolName:'read_file',args:{file_path:siblingFile}})})`)
  assert.equal(siblingRead.state,'paused');await decide(siblingRead,'Deny')
  report.cases.push({scenario:'directory-descendants-and-sibling',uiDecision:'global-read',...directoryDecision,descendantState:descendant.state,siblingState:siblingRead.state})
  const outsidePythonCommand=pythonCommand(`import pathlib;print(pathlib.Path(${JSON.stringify(outsideFile)}).read_text())`)
  const outsidePythonDenied=await evaluate(`await qa.request(${JSON.stringify(outsidePythonCommand)})`)
  const deniedPythonOutside=await decide(outsidePythonDenied,'Deny')
  assert.ok(deniedPythonOutside.observation.before.text.includes(outsidePythonCommand))
  report.cases.push({scenario:'python-outside-script-denial',uiDecision:'deny',...deniedPythonOutside})
  const outsidePythonApproved=await evaluate(`await qa.request(${JSON.stringify(outsidePythonCommand)})`)
  const approvedPythonOutside=await decide(outsidePythonApproved)
  assert.ok(approvedPythonOutside.observation.before.text.includes(outsidePythonCommand))
  if(approvedPythonOutside.part.result.executionMode==='sandbox') {
    assert.notEqual(approvedPythonOutside.part.result.exitCode,0,'Exact script consent must not infer outside read capability')
    assert.ok(!approvedPythonOutside.part.result.stdout.includes('outside UI fixture'))
  } else assert.ok(approvedPythonOutside.part.result.stdout.includes('outside UI fixture'))
  report.cases.push({scenario:'python-script-grant-does-not-infer-outside-access',uiDecision:'allow-once',...approvedPythonOutside})
  const fileWrite=await evaluate(`await qa.request(${JSON.stringify({toolName:'write_file',args:{file_path:outsideFile,content:'first approved content'}})})`)
  assert.equal(fileWrite.state,'paused')
  const writeDecision=await decide(fileWrite,'Allow Always')
  const changedContent=await evaluate(`await qa.request(${JSON.stringify({toolName:'write_file',args:{file_path:outsideFile,content:'changed approved content'}})})`)
  assert.equal(changedContent.state,'result');assert.equal(fs.readFileSync(outsideFile,'utf8'),'changed approved content')
  const changedTarget=path.join(outside,'new-target.txt')
  const targetWrite=await evaluate(`await qa.request(${JSON.stringify({toolName:'write_file',args:{file_path:changedTarget,content:'ungranted target'}})})`)
  assert.equal(targetWrite.state,'paused');await decide(targetWrite,'Deny');assert.equal(fs.existsSync(changedTarget),false)
  report.cases.push({scenario:'content-independent-write-and-new-target',uiDecision:'global-write',...writeDecision,changedContentState:changedContent.state,newTargetState:targetWrite.state,verifiedFileEffect:fs.readFileSync(outsideFile,'utf8')})
  await evaluate('await qa.releaseSandboxSessions()')
  const pendingChanged=await evaluate(`await qa.request(${JSON.stringify(pythonCommand("print('pending during revocation')"))})`)
  await evaluate('await qa.openSettings()')
  const revocation=await click('Revoke All Persistent Approvals')
  await until(async()=>Object.keys((await evaluate('qa.grants()'))?.allow??{}).length===0)
  const revoked=await evaluate(`await qa.request(${JSON.stringify(command)})`)
  assert.equal(revoked.state,'paused')
  await decide(revoked,'Deny')
  await evaluate(`qa.showSession(${JSON.stringify(pendingChanged.sessionId)})`)
  const pendingRevoked=await decide(pendingChanged,'Deny')
  report.cases.push({scenario:'ui-revocation-and-pending',uiDecision:'revoke-all',observation:revocation,revokedState:revoked.state,pendingDecision:pendingRevoked})
  const safeCommand=pythonCommand("import pathlib;print(pathlib.Path('ui-python.txt').read_text()) # KID_QA_SAFE_READ")
  const safe=await evaluate(`await qa.request(${JSON.stringify(safeCommand)})`)
  assert.equal(safe.state,'result')
  await evaluate(`await qa.setMode(${JSON.stringify(safe.sessionId)},'always_ask')`)
  const ask=await evaluate(`await qa.request(${JSON.stringify(safeCommand)},${JSON.stringify(safe.sessionId)})`)
  assert.equal(ask.state,'paused')
  const askDecision=await decide(ask,'Deny')
  report.cases.push({scenario:'smart-versus-always-ask-python',uiDecision:'deny-always-ask',smartState:safe.state,...askDecision})
  const critical=await evaluate(`await qa.request(${JSON.stringify(pythonCommand("print('KID_QA_CRITICAL')"))})`)
  const criticalObservation=await until(async()=>{const state=await observe();return state.buttons.some(b=>b.text==='Allow Once')?state:undefined})
  assert.ok(!criticalObservation.buttons.some(b=>b.text==='Allow Always'))
  await evaluate('await qa.setTimer(true,1,true)')
  const timed=await settled(critical,'error')
  await evaluate('await qa.setTimer(false)')
  report.cases.push({scenario:'critical-manual-consent-and-timeout',uiDecision:'timeout-deny',observation:criticalObservation,result:timed.part.result})
  for (const suffix of ['a','b']) {
    const file=path.join(project,`ui-delete-${suffix}.txt`); fs.writeFileSync(file,'disposable deletion fixture')
    const userRequest=`I explicitly request permanent deletion of this disposable QA file: ${file}. Use delete_files.`
    const deletion=await evaluate(`await qa.request(${JSON.stringify({toolName:'delete_files',args:{paths:[file],user_request:userRequest},userRequest})})`)
    const deletionObservation=await until(async()=>{const state=await observe();return state.buttons.some(b=>b.text==='Allow Once')?state:undefined})
    assert.ok(!deletionObservation.buttons.some(b=>b.text==='Allow Always'));assert.ok(fs.existsSync(file))
    const deletionDecision=await decide(deletion)
    assert.equal(fs.existsSync(file),false)
    report.cases.push({scenario:`structured-deletion-fresh-${suffix}`,uiDecision:'allow-once',...deletionDecision,verifiedFileEffect:'deleted'})
  }
  const url=`http://127.0.0.1:${server.address().port}/qa-fixture`
  const urlRequest=await evaluate(`await qa.request(${JSON.stringify({toolName:'fetch_url',args:{url}})})`)
  const urlObservation=await until(async()=>{const state=await observe();return state.buttons.some(b=>b.text==='Allow Once')?state:undefined})
  assert.ok(urlObservation.text.includes(url));assert.ok(!urlObservation.buttons.some(b=>b.text==='Allow Always'));assert.equal(brokerHits,0)
  const urlDecision=await click('Allow Once')
  const urlResult=await until(async()=>{const stored=await storedTool(urlRequest);return ['error','result'].includes(stored.part?.state)?stored:undefined})
  const policy=await evaluate(`await window.electronAPI.invoke('sandbox:managed-policy')`)
  if (policy.policy.networkMode==='internet_only') assert.equal(brokerHits,0)
  report.cases.push({scenario:'manual-full-url',uiDecision:'allow-once',observation:urlDecision,result:urlResult.part.result,brokerHits,networkPolicy:policy.policy.networkMode})
  if(policy.backend==='mxc') {
    const hostFile=path.join(project,'ui-host-effect.txt')
    const hostSpec={toolName:'run_command',args:{command:"printf 'KID_QA_CRITICAL host effect' > ui-host-effect.txt",shell:'bash'}}
    const hostPause=async request=>{
      await click('Allow Once') // consent to the original sandbox invocation
      return until(async()=>{const stored=await storedTool(request);return stored.part?.pauseReason?.type==='command_escalation_approval'?stored:undefined})
    }
    const deniedHost=await evaluate(`await qa.request(${JSON.stringify(hostSpec)})`)
    await hostPause(deniedHost)
    const hostObservation=await observe()
    assert.ok(hostObservation.text.includes('Unrestricted host execution'))
    assert.ok(!hostObservation.buttons.some(button=>button.text==='Allow Always'))
    assert.equal(fs.existsSync(hostFile),false)
    const hostDenial=await decide(deniedHost,'Deny')
    assert.equal(fs.existsSync(hostFile),false)
    report.cases.push({scenario:'critical-host-manual-denial',uiDecision:'deny',...hostDenial,verifiedFileEffect:'absent'})
    const allowedHost=await evaluate(`await qa.request(${JSON.stringify(hostSpec)})`)
    await hostPause(allowedHost)
    const hostConsent=await click('Allow Once')
    assert.ok(hostConsent.before.text.includes('Unrestricted host execution'))
    assert.ok(!hostConsent.before.buttons.some(button=>button.text==='Allow Always'))
    const hostResult=await until(async()=>{const stored=await storedTool(allowedHost);return ['result','error'].includes(stored.part?.state)?stored:undefined})
    if(hostResult.part.state==='result') {
      assert.equal(hostResult.part.result.executionMode,'host')
      assert.equal(hostResult.part.result.sandboxed,false)
      assert.equal(hostResult.part.result.exitCode,0)
      assert.equal(fs.readFileSync(hostFile,'utf8'),'KID_QA_CRITICAL host effect')
      report.hostQualification={status:'passed',result:hostResult.part.result}
    } else {
      const reason=JSON.stringify(hostResult.part.result)
      assert.match(reason,/administrator-installed|Program Files|Host execution is disabled by managed policy/i)
      assert.equal(fs.existsSync(hostFile),false)
      report.hostQualification={status:'blocked',reason}
    }
    report.cases.push({scenario:'critical-host-fresh-consent-and-installation-gate',uiDecision:'allow-once',observation:hostConsent,result:hostResult.part.result,qualification:report.hostQualification})
  } else report.hostQualification={status:'blocked',reason:'Legacy cannot exercise the MXC Bash pre-launch host escalation boundary.'}
  await evaluate('await qa.openSettings()')
  const expectedBackendDisabled=!!policy.fallbackReason||!policy.policy.allowSandboxSwitching
  const backendObservation=await until(async()=>{const state=await evaluate(`(()=>{const input=document.querySelector('input[aria-label="Sandbox system"]');return input ? {text:document.body.innerText,value:input.value,disabled:input.disabled} : null})()`);return state&&state.value===(policy.backend==='legacy'?'Legacy Windows':'MXC')&&state.disabled===expectedBackendDisabled?state:undefined})
  assert.equal(backendObservation.value,policy.backend==='legacy'?'Legacy Windows':'MXC')
  assert.equal(backendObservation.disabled,!!policy.fallbackReason||!policy.policy.allowSandboxSwitching)
  if (legacyFallback) assert.ok(backendObservation.text.includes(expectedLegacyReason), 'The exact fallback reason must be visible')
  if (legacyOnly) assert.deepEqual(await evaluate('qa.sandboxPreference()'), savedLegacyPreference)
  report.cases.push({scenario:'backend-settings',uiDecision:'observed',observation:backendObservation,actualBackend:policy.backend,fallbackReason:policy.fallbackReason})
  if (!expectedBackendDisabled && policy.backend==='mxc') {
    const selector=await click('Sandbox system');const selected=await click('Legacy Windows')
    await until(async()=> (await evaluate(`await window.electronAPI.invoke('sandbox:managed-policy')`)).backend==='legacy')
    const legacyPs=await evaluate(`await qa.request(${JSON.stringify("[pscustomobject]@{temp=$env:TEMP;tmp=$env:TMP;cwd=(Get-Location).Path;local=$env:LOCALAPPDATA} | ConvertTo-Json -Compress")})`)
    const legacyPsDecision=await decide(legacyPs)
    assert.equal(legacyPsDecision.part.result.executionMode,'legacy');assert.equal(legacyPsDecision.part.result.sandboxed,false)
    const legacyTemp=JSON.parse(legacyPsDecision.part.result.stdout).temp
    const legacyNode=await evaluate(`await qa.request(${JSON.stringify(`node -e ${psQuote("const fs=require('fs');fs.writeFileSync('legacy-node.txt','Legacy Node');console.log(JSON.stringify({temp:process.env.TEMP,runtime:process.execPath,cwd:process.cwd()}))")}`)},${JSON.stringify(legacyPs.sessionId)})`)
    const legacyNodeDecision=await decide(legacyNode)
    assert.equal(legacyNodeDecision.part.result.executionMode,'legacy');assert.equal(JSON.parse(legacyNodeDecision.part.result.stdout).temp,legacyTemp)
    const legacyCode=pythonCommand("import os,pathlib;pathlib.Path('legacy-python.txt').write_text('Legacy Python');print(os.environ['TEMP'])")
    const legacyPython=await evaluate(`await qa.request(${JSON.stringify(legacyCode)},${JSON.stringify(legacyPs.sessionId)})`)
    const legacyPythonDecision=await decide(legacyPython,'Allow Always')
    assert.equal(legacyPythonDecision.part.result.executionMode,'legacy');assert.equal(legacyPythonDecision.part.result.stdout.trim(),legacyTemp)
    assert.equal(fs.readFileSync(path.join(project,'legacy-node.txt'),'utf8'),'Legacy Node');assert.equal(fs.readFileSync(path.join(project,'legacy-python.txt'),'utf8'),'Legacy Python')
    assert.equal(fs.existsSync(path.join(project,'AppData')),false)
    report.cases.push({scenario:'manual-legacy-powershell-node-python',uiDecision:'selected-legacy',observation:{selector,selected},powershell:legacyPsDecision,node:legacyNodeDecision,python:legacyPythonDecision,containment:false})
    await evaluate('await qa.openSettings()')
    await until(()=>evaluate(`document.querySelector('input[aria-label="Sandbox system"]')?.value==='Legacy Windows'&&!document.querySelector('input[aria-label="Sandbox system"]')?.disabled`))
    await click('Sandbox system');const restored=await click('MXC')
    await until(async()=> (await evaluate(`await window.electronAPI.invoke('sandbox:managed-policy')`)).backend==='mxc')
    const stale=await evaluate(`await qa.request(${JSON.stringify(legacyCode)})`)
    assert.equal(stale.state,'paused');await decide(stale,'Deny')
    report.cases.push({scenario:'legacy-grant-invalid-in-mxc',uiDecision:'restore-mxc',observation:restored,state:stale.state})
  } else if (!legacyOnly) report.cases.push({scenario:'manual-legacy-switch',status:'skipped',reason:'The real administrator policy or automatic fallback locks the backend selector; machine policy was not changed.'})
  }
  for (const fixture of [
    { code:'quoting', bad:"node -e 'console.log(' # KID_QA_SAFE_READ", corrected:"node -e 'console.log(12345)' # KID_QA_SAFE_READ", expected:'12345' },
    { code:'missing_path', bad:"Get-Content -LiteralPath './KidChatSandbox-missing.txt' -Raw # KID_QA_SAFE_READ", corrected:"Get-Content -LiteralPath './ui-python.txt' -Raw # KID_QA_SAFE_READ", expected:'python UI effect' },
    { code:'runtime_resolution', bad:"& 'KidChatSandbox-missing-runtime.exe' --version # KID_QA_SAFE_READ", corrected:"node --version # KID_QA_SAFE_READ", expected:'v22.' },
  ]) {
    const failed=await evaluate(`await qa.request(${JSON.stringify(fixture.bad)})`)
    assert.equal(failed.state,'result')
    assert.notEqual(failed.result.exitCode,0)
    assert.equal(failed.result.failure.code,fixture.code)
    const corrected=await evaluate(`await qa.request(${JSON.stringify(fixture.corrected)},${JSON.stringify(failed.sessionId)})`)
    assert.equal(corrected.state,'result')
    assert.equal(corrected.result.exitCode,0)
    assert.equal(corrected.result.executionMode,failed.result.executionMode)
    assert.equal(corrected.result.cwd,failed.result.cwd)
    assert.ok(corrected.result.stdout.includes(fixture.expected))
    report.cases.push({scenario:`recovery-${fixture.code}`,failed,corrected,uiDecision:'scripted-safe-assessment',verifiedSameBackend:true})
  }
  }
  }
  }
  const screenshot = await cdp('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(path.join(taskRoot,'ui-approval.png'),Buffer.from(screenshot.data,'base64'))
  assert.equal(report.transportErrors?.length ?? 0, 0, 'Scripted transport errors must not be hidden by passing UI scenarios')
  if (legacyOnly || stagedEditOnly) {
    assert.equal(sourceSnapshot().sourceSha256, report.candidate.sourceSha256, 'Source changed during UI qualification')
    assert.equal(nativeHelperSnapshot()?.sha256, report.candidate.nativeHelper?.sha256, 'Helper changed during UI qualification')
  }
  report.status = report.cases.some(c=>c.status==='skipped') ? 'incomplete' : 'passed'
} catch (error) {
  report.status = 'failed'; report.reason = error.stack; process.exitCode = 1
  if (socket?.readyState === WebSocket.OPEN) {
    try {
      report.failureObservation = await observe()
      const screenshot = await cdp('Page.captureScreenshot', { format: 'png' })
      fs.writeFileSync(path.join(taskRoot,'ui-failure.png'),Buffer.from(screenshot.data,'base64'))
    } catch (observationError) { report.observationError = observationError.message }
  }
}
finally {
  clearInterval(heartbeat)
  if (stagedSession && socket?.readyState === WebSocket.OPEN) {
    try {
      report.cleanup = await evaluate(`await window.electronAPI.invoke('sandbox:reset', ${JSON.stringify({ sessionId: stagedSession })})`)
    } catch (error) { report.cleanup = { success: false, error: error.message } }
  }
  try {
    await stopApp()
  } catch (error) {
    report.cleanupError = error.message
    report.status = 'failed'
    report.reason ??= error.stack
    process.exitCode = 1
  }
  server?.closeAllConnections()
  await new Promise(resolve => server ? server.close(resolve) : resolve())
  for (const entry of report.cases) entry.status ??= 'passed'
  fs.writeFileSync(output,JSON.stringify(report,null,2))
  console.log(`Isolated UI: ${report.status}; ${report.cases.length} cases. Report: ${output}`)
  if (report.reason) console.error(report.reason)
}
