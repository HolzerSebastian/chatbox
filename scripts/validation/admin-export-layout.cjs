// Isolated, hidden Electron layout validation. Never opens the user's real profile.
const fs = require('node:fs')
const path = require('node:path')
const net = require('node:net')
const { spawn } = require('node:child_process')
const root = process.cwd()
const evidence = path.join(root, 'docs/_build/admin-export-layout')
fs.mkdirSync(evidence, { recursive: true })
fs.writeFileSync(path.join(evidence, '.gitignore'), '*\n')
const taskRoot = path.join(fs.mkdtempSync(path.join(evidence, 'run-')), 'chatbox-qa', 'admin-layout')
const profile = path.join(taskRoot, 'profile')
fs.mkdirSync(profile, { recursive: true })
fs.writeFileSync(path.join(profile, 'config.json'), JSON.stringify({ settings: { __version: 9, language: 'en' } }))
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

class Cdp {
  constructor(url) {
    this.pending = new Map(); this.next = 1
    this.socket = new WebSocket(url)
    this.ready = new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true })
      this.socket.addEventListener('error', reject, { once: true })
    })
    this.socket.addEventListener('message', event => {
      const message = JSON.parse(event.data)
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id)
      message.error ? pending.reject(new Error(message.error.message)) : pending.resolve(message.result)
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
    const result = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
    return result.result.value
  }
}

async function main() {
  const portServer = net.createServer()
  await new Promise(resolve => portServer.listen(0, '127.0.0.1', resolve))
  const port = portServer.address().port
  await new Promise(resolve => portServer.close(resolve))
  const wrapper = path.join(taskRoot, 'wrapper.cjs')
  fs.writeFileSync(wrapper, `
const {app,session,ipcMain}=require('electron');
const trace=require('node:fs');const log=message=>trace.appendFileSync(${JSON.stringify(path.join(taskRoot, 'startup.log'))},String(message)+String.fromCharCode(10));
process.on('uncaughtException',error=>{log(error.stack);app.exit(1)});
process.on('unhandledRejection',error=>log(error?.stack||error));
app.on('ready',()=>log('ready'));
const protect=ses=>ses.webRequest.onBeforeRequest((details,callback)=>callback({cancel:/^https?:/i.test(details.url)}));
app.on('session-created',protect);app.whenReady().then(()=>{
  protect(session.defaultSession);
  // This unpackaged QA harness loads the actual production preload explicitly.
  session.defaultSession.setPreloads([${JSON.stringify(path.join(root, 'release/app/dist/preload/index.js'))}]);
});
app.on('browser-window-created',(_event,window)=>{log('window created');window.show=()=>{};window.showInactive=()=>{};window.webContents.on('did-fail-load',(_event,code,description,url)=>log(JSON.stringify({code,description,url})));});
require(${JSON.stringify(path.join(root, 'release/app/dist/main/main.js'))});
ipcMain.handle('admin-layout:navigate',event=>event.sender.send('navigate-to','/settings/advanced'));
ipcMain.handle('admin-layout:quit',()=>{setTimeout(()=>app.quit(),50);return true});
`)
  const env = { ...process.env, NODE_ENV: 'production', CHATBOX_QA: '1', CHATBOX_QA_TASK_ID: 'admin-layout', CHATBOX_QA_TASK_ROOT: taskRoot, CHATBOX_SKIP_GUIDE: '1' }
  delete env.ELECTRON_RUN_AS_NODE; delete env.ELECTRON_RENDERER_URL; delete env.NODE_OPTIONS
  const child = spawn(path.join(root, 'node_modules/electron/dist/electron.exe'), [wrapper, `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1', '--disable-gpu', '--skip-guide'], { cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  const output = fs.createWriteStream(path.join(taskRoot, 'electron.log'))
  child.stdout.pipe(output, { end: false }); child.stderr.pipe(output, { end: false })
  let cdp
  const report = []
  try {
    let page
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error(`Electron exited ${child.exitCode}; see ${taskRoot}`)
      try { page = (await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json())).find(p => p.type === 'page' && p.url.includes('/renderer/index.html')) } catch {}
      if (page) break
      await sleep(200)
    }
    if (!page) throw new Error('No isolated renderer')
    cdp = new Cdp(page.webSocketDebuggerUrl)
    await cdp.evaluate("window.electronAPI.invoke('admin-layout:navigate')")
    for (let i = 0; i < 100; i++) {
      const opened = await cdp.evaluate("(()=>{const b=Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Admin Settings Export');if(b){b.click();return true}return false})()")
      if (opened) break
      await sleep(200)
    }
    for (const [width, height] of [[1100, 700], [1000, 450], [600, 600]]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
      await sleep(600)
      const result = await cdp.evaluate(`(()=>{
const hierarchy=Array.from(document.querySelectorAll('[data-testid="admin-settings-hierarchy"]')).find(el=>el.getBoundingClientRect().height>0);
const button=label=>Array.from(document.querySelectorAll('button')).find(b=>{const r=b.getBoundingClientRect();return b.textContent.trim()===label&&r.height>0&&r.top>=0&&r.bottom<=innerHeight+1});
const visible=b=>{if(!b)return false;const r=b.getBoundingClientRect();return r.height>0&&r.top>=0&&r.bottom<=innerHeight+1};
const outerScroll=[];for(let el=button('Export JSON')?.parentElement;el;el=el.parentElement){if(/auto|scroll/.test(getComputedStyle(el).overflowY)&&el.scrollHeight>el.clientHeight+1)outerScroll.push(el.className)}
const viewport=hierarchy?.querySelector('.mantine-ScrollArea-viewport');
return {width:innerWidth,height:innerHeight,cancelVisible:visible(button('Cancel')),exportVisible:visible(button('Export JSON')),outerScroll,hierarchyHeight:viewport?.clientHeight??hierarchy?.clientHeight,scrolls:!!viewport&&viewport.scrollHeight>viewport.clientHeight};
})()`)
      report.push(result)
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' })
      fs.writeFileSync(path.join(evidence, `${width}x${height}.png`), Buffer.from(shot.data, 'base64'))
      if (!result.cancelVisible || !result.exportVisible || result.outerScroll.length || !result.hierarchyHeight || !result.scrolls) throw new Error(`Layout check failed: ${JSON.stringify(result)}`)
    }
    console.log(JSON.stringify(report))
  } finally {
    if (cdp) {
      try { await cdp.evaluate("window.electronAPI.invoke('admin-layout:quit')") } catch {}
      cdp.socket.close()
    }
    for (let i = 0; i < 20 && child.exitCode === null; i++) await sleep(100)
    if (child.exitCode === null) child.kill()
    output.end()
    fs.writeFileSync(path.join(evidence, 'result.json'), JSON.stringify(report, null, 2))
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
