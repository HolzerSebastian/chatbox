import { desktopDirectRequest } from '../utils/desktop-direct-request'

// Keep browser origin security enabled. Requested desktop HTTP operations use the
// app-owned transport instead of disabling origin checks for the whole renderer.
const browserFetch = globalThis.fetch.bind(globalThis)
if (typeof window !== 'undefined' && window.electronAPI) {
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init)
    if (!['http:', 'https:'].includes(new URL(request.url).protocol)) return browserFetch(input, init)
    const body = request.body ? await request.arrayBuffer() : undefined
    return desktopDirectRequest(window.electronAPI, request.url, request.method, request.headers, body, request.signal)
  }
}
