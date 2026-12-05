const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const net = require('node:net')
const { spawn } = require('node:child_process')
const root = process.cwd()
const evidence = path.join(root, 'docs/_build/security-assessment-local')
fs.mkdirSync(evidence, { recursive: true })
fs.writeFileSync(path.join(evidence, '.gitignore'), '*\n')
const taskRoot = fs.mkdtempSync(path.join(evidence, 'KID-Chat-Desktop-QA-'))
// QA requires a literal namespace segment; keep the entire profile in this workspace.
const qaRoot = path.join(taskRoot, 'KID-Chat-Desktop-QA', 'security-smoke')
const profile = path.join(qaRoot, 'profile')
fs.mkdirSync(profile, { recursive: true })
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const report = { checks: {}, externalAttempts: [], fixtureRequests: [] }

async function availablePort() {
  const server = net.createServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  await new Promise(resolve => server.close(resolve))
  return port
}
class Cdp {
  constructor(url) {
    this.pending = new Map()
    this.diagnostics = []
    this.next = 1
    this.socket = new WebSocket(url)
    this.ready = new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true })
      this.socket.addEventListener('error', reject, { once: true })
    })
    this.socket.addEventListener('message', event => {
      const message = JSON.parse(event.data)
      const request = this.pending.get(message.id)
      if (!request) {
        if (['Network.loadingFailed', 'Log.entryAdded'].includes(message.method)) this.diagnostics.push(message)
        return
      }
      this.pending.delete(message.id)
      message.error ? request.reject(new Error(message.error.message)) : request.resolve(message.result)
    })
  }
  async send(method, params = {}) {
    await this.ready
    const id = this.next++
    const result = new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }))
    this.socket.send(JSON.stringify({ id, method, params }))
    return result
  }
  async evaluate(expression) {
    const value = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (value.exceptionDetails) throw new Error(value.exceptionDetails.exception?.description || value.exceptionDetails.text)
    return value.result.value
  }
}

async function main() {
  const fixture = http.createServer((req, res) => {
    report.fixtureRequests.push(req.url)
    if (req.url === '/api') {
      res.setHeader('Content-Type', 'application/json')
      res.end('{"fixture":true}')
    } else {
      res.setHeader('Content-Type', 'text/html')
      res.end(`<script>let result={bridge:typeof window.electronAPI};try{result.parentBridge=typeof parent.electronAPI}catch(e){result.parentBlocked=true}parent.postMessage({securityFrame:true,result},'*')</script>`)
    }
  })
  await new Promise(resolve => fixture.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${fixture.address().port}`
  const debugPort = await availablePort()
  const wrapper = path.join(evidence, 'electron-wrapper.cjs')
  const attempts = path.join(evidence, 'external-attempts.log')
  fs.writeFileSync(attempts, '[]')
  fs.writeFileSync(wrapper, `
const fs=require('node:fs');const {app,session,ipcMain}=require('electron');
const attempts=[];const save=()=>fs.writeFileSync(${JSON.stringify(attempts)},JSON.stringify(attempts));
const local=(value)=>{try{return ['localhost','127.0.0.1','[::1]'].includes(new URL(value).hostname)}catch{return false}};
const fetch=globalThis.fetch;globalThis.fetch=(input,init)=>{const url=typeof input==='string'?input:(input.url||input.href);if(/^https?:/i.test(url)&&!local(url)){attempts.push({transport:'node-fetch',url});save();return Promise.reject(Error('External requests blocked by security test'))}return fetch(input,init)};
const protectedSessions=new WeakSet();const protect=(ses)=>{if(protectedSessions.has(ses))return;protectedSessions.add(ses);ses.webRequest.onBeforeRequest((details,callback)=>{if(/^https?:/i.test(details.url)&&!local(details.url)){attempts.push({transport:'chromium',url:details.url});save();callback({cancel:true})}else callback({})})};
app.on('session-created',protect);app.whenReady().then(()=>protect(session.defaultSession));
app.on('browser-window-created',(_event,window)=>{window.show=()=>{};window.showInactive=()=>{}});
require(${JSON.stringify(path.join(root, 'out/main/main.js'))});
ipcMain.handle('security-smoke:quit',()=>{setTimeout(()=>app.quit(),50);return true});
`)
  const env = { ...process.env, CHATBOX_QA: '1', CHATBOX_QA_TASK_ID: 'security-smoke', CHATBOX_QA_TASK_ROOT: qaRoot, CHATBOX_SKIP_GUIDE: '1' }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_RENDERER_URL
  delete env.NODE_OPTIONS
  const executable = path.join(root, 'node_modules/electron/dist/electron.exe')
  const child = spawn(executable, [wrapper, `--user-data-dir=${profile}`, `--remote-debugging-port=${debugPort}`, '--remote-debugging-address=127.0.0.1', '--disable-gpu', '--skip-guide', `--log-net-log=${path.join(evidence, 'chromium-net.log')}`], { cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  const output = fs.createWriteStream(path.join(evidence, 'electron-output.log'))
  child.stdout.pipe(output, { end: false })
  child.stderr.pipe(output, { end: false })
  let cdp
  try {
    let page
    for (let i = 0; i < 120; i++) {
      if (child.exitCode !== null) throw new Error(`Electron exited with ${child.exitCode}`)
      try {
        const pages = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then(res => res.json())
        page = pages.find(item => item.type === 'page' && item.url.startsWith('file:') && item.url.includes('/renderer/index.html'))
        if (page) break
      } catch {}
      await sleep(500)
    }
    if (!page) throw new Error('Isolated renderer did not start; see electron-output.log')
    cdp = new Cdp(page.webSocketDebuggerUrl)
    await cdp.send('Runtime.enable')
    await cdp.send('Network.enable')
    await cdp.send('Log.enable')
    for (let i = 0; i < 80; i++) {
      if (await cdp.evaluate("document.readyState === 'complete'") ) break
      await sleep(100)
    }
    await sleep(1000)
    const appUrl = await cdp.evaluate('location.href')
    report.checks.trustedBridge = typeof await cdp.evaluate("window.electronAPI.invoke('getVersion')") === 'string'
    report.checks.requestedHttpWorksWithCors = await cdp.evaluate(`fetch(${JSON.stringify(origin + '/api')}).then(r=>r.json()).then(r=>r.fixture===true)`)
    const untrustedDocument = "<script>let result={bridge:typeof window.electronAPI};try{result.parentBridge=typeof parent.electronAPI}catch(e){result.parentBlocked=true}parent.postMessage({securityFrame:true,result},'*')</script>"
    await cdp.evaluate(`(()=>{window.__securityFrame=null;window.addEventListener('message',e=>{if(e.origin==='null'&&e.data?.securityFrame)window.__securityFrame=e.data.result});const frame=document.createElement('iframe');frame.id='security-untrusted-frame';frame.sandbox='allow-scripts';frame.srcdoc=${JSON.stringify(untrustedDocument)};document.body.appendChild(frame);return true})()`)
    let frame
    for (let i = 0; i < 40; i++) {
      frame = await cdp.evaluate('window.__securityFrame')
      if (frame) break
      await sleep(100)
    }
    report.checks.untrustedFrameHasNoBridge = frame?.bridge === 'undefined' && frame?.parentBlocked === true
    const previewFile = path.join(qaRoot, 'KID-Chat-Desktop-sandbox', 'artifacts', 'probe', 'index.html')
    fs.mkdirSync(path.dirname(previewFile), { recursive: true })
    fs.writeFileSync(previewFile, `<html><body>fake security probe<script>parent.postMessage({securityPreviewLoaded:true},'*');setTimeout(()=>{location.href=${JSON.stringify(origin + '/leak?marker=fake-probe')}},100)</script><img src="https://invalid.example/automatic-resource"></body></html>`)
    const preview = await cdp.evaluate(`window.electronAPI.invoke('sandbox:create-html-preview',{filePath:${JSON.stringify(previewFile)}})`)
    if (!preview.success) throw new Error(`Could not create isolated preview: ${preview.error}`)
    report.previewUrl = preview.url
    await cdp.evaluate(`(()=>{window.__securityPreviewLoaded=false;window.addEventListener('message',e=>{if(e.data?.securityPreviewLoaded)window.__securityPreviewLoaded=true});const frame=document.createElement('iframe');frame.id='security-local-preview';frame.sandbox='allow-scripts allow-same-origin';frame.src=${JSON.stringify(preview.url)};document.body.appendChild(frame);return true})()`)
    await sleep(1500)
    const frames = await cdp.send('Page.getFrameTree')
    const urls = []
    const visit = node => { urls.push(node.frame.url); for (const child of node.childFrames || []) visit(child) }
    visit(frames.frameTree)
    const targets = await cdp.send('Target.getTargets')
    for (const target of targets.targetInfos) urls.push(target.url)
    report.frameUrls = urls
    report.frameElements = await cdp.evaluate("Array.from(document.querySelectorAll('iframe')).map(frame=>({id:frame.id,src:frame.src}))")
    report.checks.localPreviewLoaded = await cdp.evaluate('window.__securityPreviewLoaded') === true
    report.checks.localPreviewCannotNavigateToUpload = urls.includes(preview.url) && !report.fixtureRequests.some(url => url.startsWith('/leak'))
    report.diagnostics = cdp.diagnostics
    await cdp.evaluate(`location.assign(${JSON.stringify(origin + '/hostile')})`)
    await sleep(300)
    report.checks.mainNavigationBlocked = await cdp.evaluate('location.href') === appUrl
    await sleep(2000)
    report.externalAttempts = JSON.parse(fs.readFileSync(attempts, 'utf8'))
    report.checks.noExternalHttpAttempts = report.externalAttempts.length === 0
    if (Object.values(report.checks).some(passed => !passed)) throw new Error('A live security check failed')
  } finally {
    if (cdp) {
      try { await cdp.evaluate("window.electronAPI.invoke('security-smoke:quit')") } catch {}
      cdp.socket.close()
    }
    for (let i = 0; i < 20 && child.exitCode === null; i++) await sleep(100)
    if (child.exitCode === null) child.kill()
    fixture.closeAllConnections()
    await new Promise(resolve => fixture.close(resolve))
    output.end()
    fs.writeFileSync(path.join(evidence, 'result.log'), JSON.stringify(report, null, 2))
  }
  console.log(JSON.stringify(report.checks))
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
