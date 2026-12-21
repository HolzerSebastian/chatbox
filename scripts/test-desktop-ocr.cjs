/* Run with Electron and pass --ocr-resources=<directory> to test a packaged build. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { createRequire } = require('node:module')
const os = require('node:os')
const path = require('node:path')
const { app, utilityProcess } = require('electron')
const { drawScan, makePdf } = require('./ocr-test-fixtures.cjs')

const repo = path.resolve(__dirname, '..')
const resourcesArg = process.argv.find((arg) => arg.startsWith('--ocr-resources='))
const resources = resourcesArg && path.resolve(resourcesArg.slice('--ocr-resources='.length))
const bundle = resources ? path.join(resources, 'app.asar') : path.join(repo, 'release', 'app')
const modelDir = resources ? path.join(resources, 'assets', 'ocr') : path.join(repo, 'assets', 'ocr')
const pdfResources = resources ? path.join(resources, 'ocr-pdfjs') : path.join(repo, 'node_modules', 'pdfjs-dist')
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'chatbox-ocr-test-'))
app.setPath('userData', scratch)
app.disableHardwareAcceleration()

function recognize(child, input, overrides = {}, suppliedModels = modelDir) {
  return new Promise((resolve, reject) => {
    const updates = []
    const timer = setTimeout(() => complete(new Error('OCR timed out')), 60_000)
    const onExit = (code) => complete(new Error(`OCR worker exited with code ${code}`))
    const onMessage = (message) => {
      if (message.type === 'progress') updates.push(message.progress)
      else complete(message.type === 'error' ? new Error(message.message) : undefined, message.result)
    }
    function complete(error, result) {
      clearTimeout(timer)
      child.removeListener('exit', onExit)
      child.removeListener('message', onMessage)
      if (error) reject(error)
      else resolve({ ...result, updates })
    }
    child.once('exit', onExit)
    child.on('message', onMessage)
    child.postMessage({
      input, modelDir: suppliedModels, pdfResources,
      config: { provider: 'built-in', mode: 'automatic', language: 'latin', pdfDpi: 180, maxWorkers: 1, ...overrides },
    })
  })
}

app.whenReady().then(async () => {
  const { createCanvas, GlobalFonts } = createRequire(path.join(bundle, 'package.json'))('@napi-rs/canvas')
  const font = 'OCR Smoke Test'
  const fontPath = path.join(pdfResources, 'standard_fonts', 'LiberationSans-Regular.ttf')
  assert.ok(GlobalFonts.registerFromPath(fontPath, font))
  const scan = (lines) => drawScan(createCanvas, lines, `"${font}"`)
  const canvas = scan(['Überprüfung für Köln', 'Invoice total EUR 123.45'])
  const image = { kind: 'image', bytes: new Uint8Array(canvas.toBuffer('image/png')) }
  // Fail if this test's utility process attempts Node networking, in addition to
  // any external network isolation applied to the packaged smoke test.
  const networkGuard = path.join(scratch, 'deny-network.cjs')
  fs.writeFileSync(networkGuard, `
    const deny = () => { throw new Error('OCR attempted network access') }
    globalThis.fetch = deny
    for (const protocol of ['http', 'https']) {
      const mod = require('node:' + protocol)
      mod.request = mod.get = deny
    }
    require('node:net').Socket.prototype.connect = deny
    require('node:dns').lookup = deny
    require('node:dgram').createSocket = deny
    require('node:child_process').spawn = require('node:child_process').execFile = deny
  `)
  const child = utilityProcess.fork(path.join(bundle, 'dist', 'main', 'built-in-ocr-worker.js'), [], {
    stdio: 'pipe', execArgv: ['--require', networkGuard],
  })
  child.stdout.pipe(process.stdout)
  child.stderr.pipe(process.stderr)
  try {
    const rapid = await recognize(child, image)
    assert.equal(rapid.text, 'Überprüfung für Köln\nInvoice total EUR 123.45')
    const rotated = createCanvas(canvas.width, canvas.height)
    const inverted = rotated.getContext('2d')
    inverted.translate(canvas.width, canvas.height)
    inverted.rotate(Math.PI)
    inverted.drawImage(scan(['Invoice total EUR 123.45']), 0, 0)
    const rotatedResult = await recognize(child, { kind: 'image', bytes: new Uint8Array(rotated.toBuffer('image/png')) })
    assert.equal(rotatedResult.text, 'Invoice total EUR 123.45')
    const tesseract = { provider: 'tesseract' }
    const bilingual = await recognize(child, image, tesseract)
    assert.deepEqual(bilingual.updates, [{ completed: 0, total: 1 }, { completed: 1, total: 1 }])
    assert.equal(bilingual.text, rapid.text)
    assert.deepEqual((await recognize(child, image)).updates, [{ completed: 1, total: 1 }])
    assert.deepEqual((await recognize(child, image, tesseract)).updates, [{ completed: 1, total: 1 }])

    for (const [name, language, lines] of [
      ['german', 'de', ['Überprüfung für Köln', 'Grüße aus München']],
      ['english', 'en', ['Invoice total EUR 123.45', 'Payment due in 30 days']],
    ]) {
      const filePath = path.join(scratch, `${name}.pdf`)
      fs.writeFileSync(filePath, makePdf(scan(lines).toBuffer('image/jpeg'), 'scan'))
      const recognized = await recognize(child, { kind: 'pdf', filePath }, { ...tesseract, language })
      assert.equal(recognized.text, ['==== Page 1 ====', '', ...lines].join('\n'))
      if (language === 'de') {
        const rapidGerman = await recognize(child, { kind: 'pdf', filePath }, { language })
        assert.match(rapidGerman.text, /Überprüfung für Köln/)
      }
    }

    const noModels = path.join(scratch, 'unavailable-models')
    await assert.rejects(recognize(child, image, tesseract, noModels), /Tesseract language file is unavailable/)
    fs.mkdirSync(path.join(noModels, 'tesseract'), { recursive: true })
    fs.writeFileSync(path.join(noModels, 'tesseract', 'eng.traineddata'), 'corrupt')
    await assert.rejects(recognize(child, image, tesseract, noModels), /Tesseract language file is corrupt/)

    const textPdf = path.join(scratch, 'native.pdf')
    fs.writeFileSync(textPdf, makePdf(canvas.toBuffer('image/jpeg'), 'text'))
    assert.equal((await recognize(child, { kind: 'pdf', filePath: textPdf }, tesseract, noModels)).text,
      '==== Page 1 ====\n\nBorn digital page')
    await assert.rejects(recognize(child, { kind: 'pdf', filePath: textPdf }, { ...tesseract, mode: 'forced' }, noModels),
      /PDF page 1: Tesseract language file is corrupt/)

    for (const [provider, result] of [['built-in', rapid], ['tesseract', bilingual]]) {
      assert.equal(result.lines.length, 2)
      assert.ok(result.lines.every((line) => line.box.length === 4 && line.confidence >= 0.8 && line.confidence <= 1))
      assert.match((await recognize(child, image, { provider, language: 'en' })).text, /Invoice total EUR 123\.45/)

      for (const kind of ['scan', 'mixed']) {
        const mixed = kind === 'mixed'
        const filePath = path.join(scratch, `${kind}.pdf`)
        fs.writeFileSync(filePath, makePdf(canvas.toBuffer('image/jpeg'), kind))
        const input = { kind: 'pdf', filePath }
        const recognized = await recognize(child, input, { provider })
        assert.match(recognized.text, /==== Page 1 ====/)
        assert.match(recognized.text, /Überprüfung für Köln/)
        assert.equal(recognized.pages[0].page, mixed ? 2 : 1)
        assert.equal(recognized.pages[0].lines[0].box.length, 4)
        assert.equal(recognized.updates.at(-1).total, mixed ? 2 : 1)
        if (mixed) {
          assert.deepEqual((await recognize(child, input, { provider })).updates, [{ completed: 2, total: 2 }])
          assert.match(recognized.text, /Born digital page[\s\S]+==== Page 2 ====/)
          assert.equal(recognized.text.match(/Native heading/g)?.length, 1)
          const forced = await recognize(child, input, { provider, mode: 'forced' })
          assert.equal(forced.text.match(/Born digital page/g)?.length, 1)
        }
      }
    }
    console.log('RapidOCR and Tesseract passed offline image, PDF, provider-switching, cache and resource-error checks.')
  } finally {
    child.kill()
  }
}).then(() => app.quit(), (error) => { console.error(error); app.exit(1) })
