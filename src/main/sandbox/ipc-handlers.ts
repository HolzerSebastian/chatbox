import path from 'node:path'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { z } from 'zod'
import { assessFileCommand } from '../../shared/folder-trust'
import { MXC_PROJECT_PATH_NOTICE, type SandboxExecLanguage } from '../../shared/sandbox-provider'
import type { RequireAppSender } from '../app-ipc-sender'
import { getSettings } from '../store-node'
import { getChatboxQaPreflight } from '../qa-runtime'
import { getLogger } from '../util'
import { fetchApprovedWorkUrl, workUrlApprovals } from '../work-network'
import { describeCommandIdentity, reviewedProjectEdit } from './command-identity'
import { describeFileAccess, fileAccessApprovals } from './file-access'
import { sandboxRequests } from './ipc-requests'
import {
  checkAvailability,
  copyBlobToSandbox,
  copyFileToSandbox,
  editFile,
  execCode,
  exportFileFromSandbox,
  findFiles,
  getSandboxAllowedRoots,
  getSessionWorkingDirectory,
  getStatus,
  initSandboxWithTempDir,
  isSessionFilePathAuthorized,
  killRunningCommand,
  listDir,
  normalizeWindowsShellPath,
  readFile,
  resetSandbox,
  resolveSandboxWorkingDir,
  runSandboxCommand,
  searchFiles,
  seedBlobsToSandbox,
  writeFile,
} from './manager'
import { classifyPowerShell, isLocalWindowsPath } from './mxc'
import { hasSessionArtifacts, persistSandboxArtifact, removeSessionArtifacts } from './persist-artifact'
import {
  configureSandboxPreferences,
  effectiveSandboxBackend,
  getManagedWorkPolicy,
  getSandboxBackendStatus,
} from './preferences'
import { createSandboxHtmlPreviewUrl, revokeSandboxHtmlPreviews } from './preview-server'
import { bufferToArrayBuffer, readSandboxFileBase64, readSandboxFileBytes } from './read-file-base64'
import { trustedFileAccess, validateTrustedFolder } from './trusted-folders'

const log = getLogger('sandbox:ipc-handlers')

export function registerSandboxIPCHandlers(
  requireAppSender: RequireAppSender,
  revokeChatApprovals: (owner: number, sessionId: string) => void
) {
  const pendingChatOperations = new Map<string | undefined, Promise<unknown>>()
  function handle<Channel extends keyof typeof sandboxRequests>(
    channel: Channel,
    listener: (event: IpcMainInvokeEvent, params: z.output<(typeof sandboxRequests)[Channel]>) => unknown,
    chatOperation?: (params: z.output<(typeof sandboxRequests)[Channel]>) => string | undefined
  ) {
    ipcMain.handle(channel, (event, raw: unknown) => {
      requireAppSender(event)
      const params = sandboxRequests[channel].safeParse(raw)
      if (!params.success) throw new Error(`Invalid request for ${channel}`)
      // The channel selects the schema and its matching listener together.
      const request = params.data as z.output<(typeof sandboxRequests)[Channel]>
      if (!chatOperation) return listener(event, request)

      const id = chatOperation(request)
      const previous = pendingChatOperations.get(id) ?? Promise.resolve()
      const dispatch = () => {
        requireAppSender(event)
        return listener(event, request)
      }
      const current = previous.then(dispatch, dispatch)
      pendingChatOperations.set(id, current)
      return current.finally(() => {
        if (pendingChatOperations.get(id) === current) pendingChatOperations.delete(id)
      })
    })
  }

  handle('sandbox:qa-isolation', () => {
    const qa = getChatboxQaPreflight()
    if (!qa.runtime.enabled) throw new Error('This endpoint requires a disposable QA runtime')
    return qa
  })
  handle('sandbox:command-identity', (_event, params: Parameters<typeof describeCommandIdentity>[0]) =>
    describeCommandIdentity(params)
  )
  configureSandboxPreferences(() => getSettings().sandbox)
  handle('sandbox:managed-policy', () => {
    const policy = getManagedWorkPolicy()
    return { policy, ...getSandboxBackendStatus(undefined, policy) }
  })
  handle('sandbox:validate-trusted-folder', (_event, folder: string) => validateTrustedFolder(folder))
  handle(
    'sandbox:plan-command',
    async (_event, params: { command: string; cwd: string; sessionId?: string; shell?: 'bash' | 'powershell' }) => {
      const plan =
        process.platform === 'win32' && params.shell !== 'bash'
          ? classifyPowerShell(
              params.command,
              params.cwd,
              params.sessionId ? (getStatus(params.sessionId).temporaryDirectory ?? undefined) : undefined
            )
          : { unknown: true, operations: [] }
      const operations = await Promise.all(
        plan.operations.map(async (operation) => {
          const workspace = params.sessionId
            ? await isSessionFilePathAuthorized(params.sessionId, operation.path, operation.operation)
            : false
          const trusted = workspace
            ? { trusted: false, automatic: false }
            : trustedFileAccess(operation.path, operation.operation)
          return {
            ...operation,
            tier: workspace ? ('workspace' as const) : trusted.trusted ? ('trusted' as const) : ('regular' as const),
            automatic: workspace || trusted.automatic,
          }
        })
      )
      const backend = effectiveSandboxBackend()
      const project = params.sessionId ? getSessionWorkingDirectory(params.sessionId) : null
      const projectPathNotice = backend === 'mxc' && project &&
        path.relative(project, params.cwd) === '' &&
        params.shell !== 'bash' &&
        (plan.unknown || (operations.every((item) => item.tier === 'workspace') && reviewedProjectEdit(params.command, project, plan)))
          ? MXC_PROJECT_PATH_NOTICE : undefined
      return {
        ...plan,
        operations,
        assessment: assessFileCommand(operations, plan.unknown, params.command),
        backend,
        projectPathNotice,
      }
    }
  )
  handle('sandbox:approve-url', (event, params: { url: string; sessionId: string; toolCallId: string }) =>
    workUrlApprovals.issue(event.sender.id, params)
  )
  handle(
    'sandbox:fetch-url',
    (event, params: { url: string; token: string; sessionId: string; toolCallId: string }) =>
      fetchApprovedWorkUrl(workUrlApprovals.consume(event.sender.id, params))
  )
  handle(
    'sandbox:plan-file-access',
    async (_event, params: { sessionId: string; path: string; access: 'read' | 'write' }) => {
      const root = getSessionWorkingDirectory(params.sessionId)
      if (!root) throw new Error('Initialize the session sandbox before requesting resource access')
      const file = path.resolve(root, normalizeWindowsShellPath(params.path))
      if (process.platform === 'win32' && !isLocalWindowsPath(file))
        throw new Error('Network filesystem access is unavailable through Work Mode')
      const authorized = await isSessionFilePathAuthorized(params.sessionId, file, params.access)
      const capability = describeFileAccess(file, params.access, authorized)
      const trusted = authorized ? { trusted: false, automatic: false } : trustedFileAccess(file, params.access)
      return {
        capability,
        authorized,
        autoAuthorized: trusted.automatic,
        tier: authorized ? 'workspace' : trusted.trusted ? 'trusted' : 'regular',
      }
    }
  )
  handle('sandbox:approve-file-access', (event, params) =>
    fileAccessApprovals.issue(
      event.sender.id,
      params.sessionId,
      params.toolCallId,
      params.capability,
      params.automatic === true
    )
  )
  // Single code-execution entry point for all platforms. The renderer sends raw {code, language};
  // execCode feeds it to the sandboxed process via stdin (macOS/Linux under SRT confinement,
  // Windows under MXC). No host-shell command building.
  handle(
    'sandbox:exec-code',
    async (
      event,
      params: {
        code: string
        commandIdentity?: string
        language: SandboxExecLanguage
        timeout?: number
        sessionId?: string
        toolCallId?: string
        fileAccessToken?: string
        maxOutputBytes?: number
        approvalSource?: import('../../shared/types/user-exec').UserExecApprovalSource
      }
    ) => {
      try {
        log.debug(`sandbox:exec-code language=${params.language} bytes=${params.code.length}`)
        const fileAccess = params.fileAccessToken
          ? fileAccessApprovals.consume(
              event.sender.id,
              params.sessionId ?? '',
              params.toolCallId ?? '',
              params.fileAccessToken
            )
          : undefined
        // Never spread renderer input into privileged internal launch fields.
        return await execCode({
          code: params.code,
          commandIdentity: params.commandIdentity,
          language: params.language,
          timeout: params.timeout,
          sessionId: params.sessionId,
          toolCallId: params.toolCallId,
          fileAccess,
          maxOutputBytes: params.maxOutputBytes,
          approvalSource: params.approvalSource,
        })
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error)
        log.error('sandbox:exec-code failed', msg)
        return { stdout: '', stderr: msg, exitCode: 1 }
      }
    }
  )

  handle(
    'sandbox:run-command',
    async (
      event,
      params: {
        command: string
        commandIdentity?: string
        shell: 'bash' | 'powershell'
        workdir?: string
        timeout?: number
        sessionId?: string
        toolCallId: string
        fileAccessTokens?: string[]
        approvalSource?: import('../../shared/types/user-exec').UserExecApprovalSource
      }
    ) => {
      try {
        log.debug(`sandbox:run-command shell=${params.shell} bytes=${params.command.length}`)
        const fileAccesses = fileAccessApprovals.consumeMany(
          event.sender.id, params.sessionId ?? '', params.toolCallId, params.fileAccessTokens ?? []
        )
        return await runSandboxCommand({
          command: params.command,
          commandIdentity: params.commandIdentity,
          shell: params.shell,
          workdir: params.workdir,
          timeout: params.timeout,
          sessionId: params.sessionId,
          toolCallId: params.toolCallId,
          fileAccesses,
          approvalSource: params.approvalSource,
        })
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error)
        log.error('sandbox:run-command failed', msg)
        return { stdout: '', stderr: msg, exitCode: 1, cwd: params.workdir }
      }
    }
  )

  handle(
    'sandbox:read',
    async (_event, params: { filePath: string; offset?: number; limit?: number; sessionId?: string }) => {
      try {
        log.debug(`sandbox:read path=${params.filePath}`)
        return await readFile(params.filePath, params.sessionId, { offset: params.offset, limit: params.limit })
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error)
        log.error('sandbox:read failed', msg)
        return { success: false, error: msg }
      }
    }
  )

  handle('sandbox:write', async (_event, params: { filePath: string; content: string; sessionId?: string }) => {
    try {
      log.debug(`sandbox:write path=${params.filePath}`)
      return await writeFile(params.filePath, params.content, params.sessionId)
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      log.error('sandbox:write failed', msg)
      return { success: false, error: msg }
    }
  })

  handle(
    'sandbox:edit',
    async (
      _event,
      params: {
        filePath: string
        search?: string
        replace?: string
        edits?: Array<{ search: string; replace: string }>
        sessionId?: string
      }
    ) => {
      try {
        log.debug(`sandbox:edit path=${params.filePath}`)
        return await editFile(params.filePath, params, params.sessionId)
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error)
        log.error('sandbox:edit failed', msg)
        return { success: false, error: msg }
      }
    }
  )

  handle('sandbox:ls', async (_event, params: { dirPath: string; sessionId?: string }) => {
    try {
      log.debug(`sandbox:ls path=${params.dirPath}`)
      return await listDir(params.dirPath, params.sessionId)
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      log.error('sandbox:ls failed', msg)
      return { success: false, error: msg }
    }
  })

  handle(
    'sandbox:search',
    async (
      _event,
      params: { pattern: string; dirPath?: string; regex?: boolean; include?: string; sessionId?: string }
    ) => {
      try {
        log.debug(`sandbox:search pattern=${params.pattern}`)
        return await searchFiles(
          params.pattern,
          params.dirPath,
          { regex: params.regex, include: params.include },
          params.sessionId
        )
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error)
        log.error('sandbox:search failed', msg)
        return { success: false, error: msg }
      }
    }
  )

  handle('sandbox:find', async (_event, params: { dirPath: string; pattern?: string; sessionId?: string }) => {
    try {
      log.debug(`sandbox:find dir=${params.dirPath}`)
      return await findFiles(params.dirPath, params.pattern, params.sessionId)
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      log.error('sandbox:find failed', msg)
      return { success: false, error: msg }
    }
  })

  handle('sandbox:kill', (_event, params?: { sessionId?: string; toolCallId?: string }) => {
    try {
      log.info('sandbox:kill')
      return killRunningCommand(params?.sessionId, params?.toolCallId)
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      log.error('sandbox:kill failed', msg)
      return { killed: false }
    }
  })

  handle('sandbox:reset', async (event, params) => {
    try {
      log.info(`sandbox:reset session=${params?.sessionId || 'default'}`)
      if (params?.sessionId) {
        revokeChatApprovals(event.sender.id, params.sessionId)
        fileAccessApprovals.revokeSession(event.sender.id, params.sessionId)
        workUrlApprovals.revokeSession(event.sender.id, params.sessionId)
        revokeSandboxHtmlPreviews(params.sessionId)
      }
      return await resetSandbox(params?.sessionId)
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      log.error('sandbox:reset failed', msg)
      return { success: false, error: msg }
    }
  }, (params) => params?.sessionId)

  handle('sandbox:status', (_event, params?: { sessionId?: string }) => {
    return getStatus(params?.sessionId)
  })

  handle(
    'sandbox:resolve-working-dir',
    (_event, params: { sessionId: string; workingDirectories?: string[] }) => {
      return { workingDirectory: resolveSandboxWorkingDir(params.sessionId, params.workingDirectories ?? []) }
    }
  )

  handle('sandbox:check-availability', async () => {
    try {
      return await checkAvailability()
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      log.error('sandbox:check-availability failed', msg)
      return { available: false, reason: msg }
    }
  })

  handle('sandbox:init-temp', async (_event, params) => {
    try {
      log.info(`sandbox:init-temp sessionId=${params.sessionId}`)
      return await initSandboxWithTempDir(params.sessionId, params.workingDirectories ?? [])
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      log.error('sandbox:init-temp failed', msg)
      return { success: false, error: msg }
    }
  }, (params) => params.sessionId)

  handle(
    'sandbox:copy-file',
    async (_event, params: { content: string; targetFilename: string; sessionId?: string }) => {
      try {
        log.debug(`sandbox:copy-file target=${params.targetFilename}`)
        return await copyFileToSandbox(params.content, params.targetFilename, params.sessionId)
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error)
        log.error('sandbox:copy-file failed', msg)
        return { success: false, error: msg }
      }
    }
  )

  // Copy a blob from the store directly to the sandbox (avoids sending content through IPC)
  handle(
    'sandbox:copy-blob',
    async (_event, params: { blobKey: string; targetFilename: string; sessionId?: string }) => {
      try {
        log.debug(`sandbox:copy-blob key=${params.blobKey} target=${params.targetFilename}`)
        return await copyBlobToSandbox(params.blobKey, params.targetFilename, params.sessionId)
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error)
        log.error('sandbox:copy-blob failed', msg)
        return { success: false, error: msg }
      }
    }
  )

  handle(
    'sandbox:seed-blobs',
    async (_event, params: { items: Array<{ blobKey: string; targetFilename: string }>; sessionId?: string }) => {
      try {
        log.debug(`sandbox:seed-blobs count=${params.items.length}`)
        return await seedBlobsToSandbox(params.items, params.sessionId)
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error)
        log.error('sandbox:seed-blobs failed', msg)
        return { success: false, error: msg, results: [] }
      }
    }
  )

  handle('sandbox:export-file', async (_event, params) => {
    try {
      log.debug(`sandbox:export-file path=${params.sandboxPath}`)
      return await exportFileFromSandbox(params.sandboxPath, params.sessionId, params.suggestedName)
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      log.error('sandbox:export-file failed', msg)
      return { success: false, error: msg }
    }
  })

  // Persist a generated file to durable storage (userData) so it stays downloadable
  // even after the transient temp working directory is evicted or cleaned up.
  handle(
    'sandbox:persist-artifact',
    async (_event, params) => {
      try {
        log.debug(`sandbox:persist-artifact path=${params.sandboxPath}`)
        return await persistSandboxArtifact(params.sandboxPath, params.sessionId, params.displayName)
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error)
        log.error('sandbox:persist-artifact failed', msg)
        return { success: false, error: msg }
      }
    },
    (params) => params.sessionId
  )

  handle('sandbox:has-artifacts', (_event, params: { sessionId: string }) => {
    return { has: hasSessionArtifacts(params.sessionId) }
  })

  handle('sandbox:remove-artifacts', (_event, params) => {
    try {
      log.debug(`sandbox:remove-artifacts session=${params.sessionId}`)
      revokeSandboxHtmlPreviews(params.sessionId)
      return removeSessionArtifacts(params.sessionId)
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      log.error('sandbox:remove-artifacts failed', msg)
      return { success: false, error: msg }
    }
  }, (params) => params.sessionId)

  // Durable artifacts can be read after restart without initializing a workspace.
  handle('sandbox:read-file-base64', async (_event, params) => {
    try {
      const sandboxRoots = getSandboxAllowedRoots(params.sessionId)
      const filePath = normalizeWindowsShellPath(params.filePath)
      if (!path.isAbsolute(filePath) || (process.platform === 'win32' && !isLocalWindowsPath(filePath)))
        throw new Error('Preview requires an absolute local file path')
      return await readSandboxFileBase64({ ...params, filePath }, sandboxRoots)
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      return { success: false, error: msg }
    }
  })

  // Binary transport for image decoding. Avoids expanding large files into base64 in the
  // main process and synchronously decoding that string again on the renderer main thread.
  handle('sandbox:read-file-bytes', async (_event, params) => {
    try {
      const sandboxRoots = getSandboxAllowedRoots(params.sessionId)
      const filePath = normalizeWindowsShellPath(params.filePath)
      if (!path.isAbsolute(filePath) || (process.platform === 'win32' && !isLocalWindowsPath(filePath)))
        throw new Error('Preview requires an absolute local file path')
      const result = await readSandboxFileBytes({ ...params, filePath }, sandboxRoots)
      if (!result.success) return result
      return { success: true, bytes: bufferToArrayBuffer(result.bytes) }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      return { success: false, error: msg }
    }
  })

  handle('sandbox:create-html-preview', async (_event, params) => {
    return await createSandboxHtmlPreviewUrl(params.filePath, params.sessionId)
  }, (params) => params.sessionId)

  log.info('Sandbox IPC handlers registered')
}
