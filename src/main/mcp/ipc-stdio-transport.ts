// 和 renderer/packages/mcp/ipc-stdio-transport.ts 配套的main进程ipc handler

import type { StdioClientTransport, StdioServerParameters } from '@modelcontextprotocol/sdk/client/stdio.js'
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js'
import { ipcMain } from 'electron'
import { getLogger } from '../util'

const logger = getLogger('mcp:stdio-transport')

const transportMap = new Map<string, StdioClientTransport>()

function getTransport(transportId: string) {
  const transport = transportMap.get(transportId)
  if (!transport) {
    throw new Error(`Transport ${transportId} not found`)
  }
  return transport
}

ipcMain.handle('mcp:stdio-transport:create', async (_event, _serverParams: StdioServerParameters) => {
  // A stdio server is an arbitrary local process and can otherwise bypass every Work Mode boundary.
  // Remote HTTP MCP servers keep their own authentication and server-side authorization.
  throw new Error(
    'Local MCP process isolation is unavailable. Configure an authenticated remote MCP endpoint; unrestricted local stdio execution is disabled.'
  )
})

ipcMain.handle('mcp:stdio-transport:start', async (_event, transportId: string) => {
  logger.info('start', transportId)
  const transport = getTransport(transportId)
  await transport.start()
})

ipcMain.handle('mcp:stdio-transport:send', async (_event, transportId: string, message: JSONRPCMessage) => {
  logger.info('send', transportId, message)
  const transport = getTransport(transportId)
  await transport.send(message)
})

ipcMain.handle('mcp:stdio-transport:close', async (_event, transportId: string) => {
  logger.info('close', transportId)
  const transport = getTransport(transportId)
  await transport.close()
  transportMap.delete(transportId)
})

export function closeAllTransports() {
  for (const [id, transport] of transportMap.entries()) {
    transport.close().catch((err) => {
      logger.error('close stdio transport', id, err)
    })
  }
}
