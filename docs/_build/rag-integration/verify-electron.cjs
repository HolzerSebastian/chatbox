// Read an existing settings file without printing credentials or API response bodies.
// No window is created. Inference uses only short synthetic text.
const { app, net } = require('electron')
const fs = require('node:fs')
const settingsPath = process.argv[2]
app.whenReady().then(async () => {
  try {
    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8')).settings
    for (const type of ['Embedding', 'Rerank']) {
      const selection = settings[`default${type}Model`]
      if (!selection) continue
      const provider = settings.providers[selection.provider]
      const base = provider.apiHost.trim().replace(/\/+$/, '').replace(/\/v1$/, '')
      const inputs = type === 'Embedding' ? [1, 2] : [2]
      for (const count of inputs) {
        const url = `${base}/v1/${type === 'Embedding' ? 'embeddings' : 'rerank'}`
        const documents = ['Paris is the capital of France.', 'Berlin is the capital of Germany.'].slice(0, count)
        const body = type === 'Embedding' ? { model: selection.model, input: documents, encoding_format: 'float' }
          : { model: selection.model, query: 'What is the capital of France?', documents, top_n: count }
        try {
          const response = await net.fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${provider.apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) })
          const data = response.ok ? await response.json() : undefined
          console.log(JSON.stringify({ type, inputs: count, status: response.status, vectors: data?.data?.length, dimension: data?.data?.[0]?.embedding?.length, rerankResults: data?.results?.length, responseKeys: data ? Object.keys(data) : undefined, outputKeys: data?.output ? Object.keys(data.output) : undefined }))
        } catch (error) {
          console.log(JSON.stringify({ type, inputs: count, error: error.code || error.name }))
        }
      }
    }
  } catch (error) { console.log(JSON.stringify({ error: error.code || error.name })); process.exitCode = 1 }
  app.quit()
})
