import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { build } from 'esbuild'

// No UI, no writes to the user's profile. Live mode uses the existing provider
// factory and Electron session transport; logs never include keys or document text.
const args = process.argv.slice(2)
const option = name => args[args.indexOf(name) + 1]
if (!args.includes('--document')) throw new Error('--document PATH is required')
const root = process.cwd()
const baseline = args.includes('--baseline-ref') ? option('--baseline-ref') : undefined
const live = args.includes('--live')
if (live && !args.includes('--settings')) throw new Error('Live mode requires --settings CONFIG_PATH')
const output = path.resolve(args.includes('--output') ? option('--output') : 'indexing-benchmark.json')
fs.mkdirSync(path.join(root, 'tmp'), { recursive: true })
fs.mkdirSync(path.dirname(output), { recursive: true })
const directory = fs.mkdtempSync(path.join(root, 'tmp', 'indexing-benchmark-'))
const settingsPath = live ? path.resolve(option('--settings')) : undefined
const documentPath = path.resolve(option('--document'))
const sourceRef = execFileSync('git', ['rev-parse', baseline ?? 'HEAD'], { encoding: 'utf8' }).trim()
const entry = path.join(directory, 'entry.ts')
fs.writeFileSync(entry, `
import fs from 'node:fs'; import path from 'node:path'; import { performance } from 'node:perf_hooks';
import { app } from 'electron';
app.setPath('userData', process.env.INDEXING_BENCH_PROFILE);
// Discard provider/worker logs, which can contain endpoint and model identities.
// Only the allowlisted numeric benchmark summary is emitted.
const emitBenchmark = console.info.bind(console);
console.info = () => {}; console.warn = () => {}; console.error = () => {}; console.log = () => {};
app.whenReady().then(async () => {
  globalThis.__benchSettings = process.env.INDEXING_BENCH_SETTINGS ? JSON.parse(fs.readFileSync(process.env.INDEXING_BENCH_SETTINGS, 'utf8')) : { settings: {} };
  const db = await import(${JSON.stringify(path.join(root, 'src/main/session-attachment-rag/db.ts'))});
  const worker = await import(${JSON.stringify(path.join(root, 'src/main/session-attachment-rag/file-loaders.ts'))});
  const parser = await import(${JSON.stringify(path.join(root, 'src/main/file-parser.ts'))});
  const chunker = await import(${JSON.stringify(path.join(root, 'src/main/session-attachment-rag/chunking.ts'))});
  const providers = await import(${JSON.stringify(path.join(root, 'src/main/session-attachment-rag/model-providers.ts'))});
  await db.initializeDatabase();
  let parseStart = performance.now();
  const content = await parser.parseFile(process.env.INDEXING_BENCH_DOCUMENT);
  const parsingMs = performance.now() - parseStart;
  globalThis.__benchContent = content;
  const filename = path.basename(process.env.INDEXING_BENCH_DOCUMENT);
  const bytes = fs.statSync(process.env.INDEXING_BENCH_DOCUMENT).size;
  parseStart = performance.now();
  const chunked = await chunker.buildAttachmentChunks(content, filename);
  const chunkingSampleMs = performance.now() - parseStart;
  let requestCount = 0, embeddingMs = 0, vectorMs = 0, sqlCalls = 0, sqlMs = 0;
  const batchSizes = []; const requestLatenciesMs = [];
  const originalFetch = globalThis.__benchFetch;
  globalThis.__benchFetch = async (url, init) => {
    const parsedUrl = new URL(String(url));
    if (parsedUrl.pathname.includes('rerank')) throw new Error('Reranking during indexing is forbidden');
    requestCount++; batchSizes.push(JSON.parse(String(init?.body ?? '{}')).input?.length ?? 0);
    const start = performance.now();
    try { return await originalFetch(url, init); }
    finally { const ms = performance.now() - start; requestLatenciesMs.push(ms); embeddingMs += ms; }
  };
  const store = db.getVectorStore(); const upsert = store.upsert.bind(store);
  store.upsert = async args => { const start = performance.now(); try { return await upsert(args); } finally { vectorMs += performance.now() - start; } };
  const client = db.getDatabase(); const execute = client.execute.bind(client);
  client.execute = async (...args) => { const start = performance.now(); try { return await execute(...args); } finally { sqlCalls++; sqlMs += performance.now() - start; } };
  const dependencies = ${live ? 'undefined' : `{
    getContent: async () => content,
    resolveEmbeddingProvider: async () => ({ provider: { modelId: 'benchmark', provider: 'benchmark', maxEmbeddingsPerCall: 2048, supportsParallelCalls: true }, modelString: 'benchmark:fixed', source: 'default-embedding-model' }),
    embedValues: async (_model, values) => {
      requestCount++; batchSizes.push(values.length); const start = performance.now();
      await new Promise(resolve => setTimeout(resolve, 250));
      const ms = performance.now() - start; embeddingMs += ms; requestLatenciesMs.push(ms);
      return values.map(text => { let seed = 2166136261;
        for (const char of text) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
        return Array.from({ length: 1024 }, () => { seed = Math.imul(seed, 1664525) + 1013904223 | 0; return seed / 2147483648; });
      });
    }
  }`};
  const reports = [];
  for (let run = 0; run < ${args.includes('--repeat') ? 2 : 1}; run++) {
    requestCount = 0; embeddingMs = 0; vectorMs = 0; sqlCalls = 0; sqlMs = 0; batchSizes.length = 0; requestLatenciesMs.length = 0;
    const id = await db.createSessionAttachment({ sessionId: 'benchmark', messageId: 'benchmark-' + run, attachmentStorageKey: 'fixture', filename, mimeType: 'text/plain', fileSize: bytes, tokenEstimate: content.length / 4 });
    const start = performance.now();
    await worker.processPendingAttachmentsOnce(dependencies);
    const totalMs = performance.now() - start;
    const record = await db.getSessionAttachment(id);
    if (record?.status !== 'ready') throw new Error('Indexing did not finish: ' + record?.status);
    // A retrieval smoke check through the unchanged exact-cosine query path.
    const chunks = await db.listSessionAttachmentChunks(id);
    const vector = await store.turso.execute('SELECT vector_extract(embedding) AS vector FROM sa_' + id + ' LIMIT 1');
    const results = await store.query({ indexName: 'sa_' + id, queryVector: JSON.parse(String(vector.rows[0].vector)), topK: 5 });
    if (!results.length || chunks.length !== record.totalChunks) throw new Error('Retrieval smoke check failed');
    const report = { baselineRef: ${JSON.stringify(baseline ?? null)}, sourceRef: ${JSON.stringify(sourceRef)}, live: ${live}, run,
      bytes, chunks: record.totalChunks, dimension: record.embeddingDimension,
      parsingMs, chunkingSampleMs, requestCount, batchSizes: [...batchSizes], requestLatenciesMs: [...requestLatenciesMs], embeddingMs, vectorMs, sqlCalls, sqlMs, totalMs };
    reports.push(report); fs.writeFileSync(process.env.INDEXING_BENCH_OUTPUT, JSON.stringify(reports, null, 2));
    emitBenchmark('[BENCHMARK]', JSON.stringify(report));
  }
  client.close(); store.turso.close(); app.exit(0);
}).catch(() => { emitBenchmark('[BENCHMARK FAILED]'); app.exit(1); });
`)
fs.mkdirSync(path.join(directory, 'profile'))
await build({ entryPoints: [entry], outfile: path.join(directory, 'runner.cjs'), platform: 'node', format: 'cjs', bundle: true,
  packages: 'external', plugins: [{ name: 'isolated-indexing', setup(builder) {
    builder.onResolve({ filter: /^@chatbox\// }, ({ path: requested }) => {
      const [namespace, name, ...suffix] = requested.split('/')
      const packageRoot = path.join(root, 'packages', `chatbox-${name}`)
      const manifest = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'))
      const target = manifest.exports?.[suffix.length ? './' + suffix.join('/') : '.'] ?? manifest.main
      return { path: path.resolve(packageRoot, typeof target === 'string' ? target : target.import) }
    })
    builder.onLoad({ filter: /src[\\/]main[\\/]store-node\.ts$/ }, () => ({ loader: 'ts', contents: `
      export const getSettings = () => globalThis.__benchSettings.settings;
      export const getConfig = () => globalThis.__benchSettings.configs ?? {};
      export const getStoreBlob = async () => globalThis.__benchContent;
      export const store = { get: key => key.split('.').reduce((value, part) => value?.[part], globalThis.__benchSettings) };
    ` }))
    builder.onLoad({ filter: /src[\\/]main[\\/]util\.ts$/ }, () => ({ loader: 'ts', contents: `
      export const getLogger = () => ({ debug() {}, info() {}, warn() {}, error() {} });
    ` }))
    builder.onLoad({ filter: /src[\\/]main[\\/]adapters[\\/]index\.ts$/ }, () => ({ loader: 'ts', resolveDir: path.join(root, 'src/main/adapters'), contents: `
      import { getModel } from '../../shared/models';
      import { desktopSessionFetch } from '../main-fetch';
      import { getSettings, getConfig } from '../store-node';
      globalThis.__benchFetch = desktopSessionFetch;
      export const createModelDependencies = async () => ({
        readPersistentInstructions: () => '', storage: {}, sentry: { captureException() {} },
        request: { apiRequest: options => globalThis.__benchFetch(options.url, { method: options.method ?? 'GET', headers: options.headers, body: options.body, signal: options.signal }),
          fetchWithOptions: (url, init) => globalThis.__benchFetch(url, init) },
        getRemoteConfig: () => ({}),
      });
      export const createModel = async settings => getModel(settings, getSettings(), getConfig(), await createModelDependencies());
    ` }))
    if (baseline) builder.onLoad({ filter: /src[\\/]main[\\/](session-attachment-rag[\\/](file-loaders|db)|knowledge-base[\\/]model-providers)\.ts$/ }, ({ path: file }) => ({
      loader: 'ts', resolveDir: path.dirname(file), contents: execFileSync('git', ['show', `${baseline}:${path.relative(root, file).replaceAll('\\', '/')}`], { encoding: 'utf8' }),
    }))
  } }], logLevel: 'warning' })
const env = { ...process.env }
env.INDEXING_BENCH_DOCUMENT = documentPath
env.INDEXING_BENCH_SETTINGS = settingsPath ?? ''
env.INDEXING_BENCH_PROFILE = path.join(directory, 'profile')
env.INDEXING_BENCH_OUTPUT = output
for (const name of ['ELECTRON_RUN_AS_NODE', 'ELECTRON_RENDERER_URL', 'NODE_OPTIONS', 'SESSION_ATTACHMENT_RAG_DB_PATH', 'SESSION_ATTACHMENT_RAG_VECTOR_DB_PATH']) delete env[name]
const child = spawn(path.join(root, 'node_modules/electron/dist/electron.exe'), [path.join(directory, 'runner.cjs'), '--disable-gpu'], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
let pending = ''
child.stdout.on('data', chunk => {
  pending += String(chunk)
  const lines = pending.split(/\r?\n/)
  pending = lines.pop() ?? ''
  for (const line of lines) if (line.startsWith('[BENCHMARK] ') || line === '[BENCHMARK FAILED]') process.stdout.write(line + '\n')
})
child.stderr.resume()
const code = await new Promise(resolve => child.once('exit', resolve))
// Only remove the explicitly-created profile inside the workspace's tmp folder.
const temporaryRoot = path.resolve(root, 'tmp') + path.sep
if (!path.resolve(directory).startsWith(temporaryRoot)) throw new Error('Invalid benchmark cleanup directory')
fs.rmSync(directory, { recursive: true, force: true })
if (code !== 0) throw new Error(`Benchmark exited with code ${code}`)
