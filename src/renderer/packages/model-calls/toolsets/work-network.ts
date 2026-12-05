import type { SandboxProvider } from '@shared/sandbox-provider'
import type { AppActionApprovalDetails } from '@shared/types'
import { validatedToolSchema } from '@shared/validated-tool-schema'
import { sameFileAccessCapability } from '@shared/work-mode-policy'
import type { ToolSet } from 'ai'
import { AppActionApprovalPausedError } from '@/packages/app-action-approval'
import platform from '@/platform'
import { toTextModelOutput } from './model-output'

export function buildWorkNetworkTool(context: {
  sessionId: string
  provider?: SandboxProvider
  backend?: 'mxc' | 'legacy' | 'srt'
}): ToolSet[string] | undefined {
  if (!platform.sandboxApproveUrl || !platform.sandboxFetchUrl) return undefined
  return {
    description: `Fetch a public or administrator-authorized HTTP/S URL through the controlled network broker. The full URL requires explicit Allow Once consent because its path/query may transmit information. No credentials, cookies, request body or custom headers are sent. Redirects are returned for another request and approval. ${context.backend === 'legacy' ? 'Legacy processes have no OS network isolation; use this broker for approved requests.' : 'Arbitrary sandbox processes are offline.'} Use write_file to save returned content to an authorized destination.`,
    inputSchema: validatedToolSchema({
      type: 'object',
      properties: {
        url: { type: 'string', maxLength: 8192 },
        download_to: {
          type: 'string',
          description:
            'Optional destination for a bounded binary or text download. Its write permission is reviewed in the same once-only dialog.',
        },
      },
      required: ['url'],
      additionalProperties: false,
    }),
    execute: async (input, options) => {
      const { url, download_to } = input as { url: string; download_to?: string }
      const parsed = new URL(url)
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password)
        return { error: 'Only credential-free HTTP/S URLs are supported' }
      let destination: Awaited<ReturnType<NonNullable<typeof platform.sandboxPlanFileAccess>>> | undefined
      if (download_to !== undefined) {
        if (!download_to.trim() || !context.provider || !platform.sandboxPlanFileAccess)
          throw new Error('Download destination requires an active local sandbox')
        const setup = await context.provider.init(context.sessionId)
        if (!setup.success) throw new Error(setup.error ?? 'Sandbox is unavailable')
        destination = await platform.sandboxPlanFileAccess({
          sessionId: context.sessionId,
          path: download_to,
          access: 'write',
        })
      }
      const details: AppActionApprovalDetails = {
        type: 'network_request',
        url,
        ...(destination ? { destination: destination.capability } : {}),
      }
      const approval = options as { approved?: boolean; approvalDetails?: AppActionApprovalDetails }
      const reviewed = approval.approvalDetails
      if (
        !approval.approved ||
        reviewed?.type !== 'network_request' ||
        reviewed.url !== url ||
        (destination
          ? !sameFileAccessCapability(reviewed.destination, destination.capability)
          : reviewed.destination !== undefined)
      )
        throw new AppActionApprovalPausedError(
          options.toolCallId,
          'network.fetch',
          'Network request',
          `GET ${url}\nThis URL, including its path and query, is sent to the destination.${destination ? `\nWrite download to: ${destination.capability.canonicalPath}\nThis grants only this download operation.` : ''}`,
          details,
          'once'
        )
      options.abortSignal?.throwIfAborted()
      if (!platform.sandboxApproveUrl || !platform.sandboxFetchUrl)
        throw new Error('Controlled network access is unavailable')
      const invocation = { url, sessionId: context.sessionId, toolCallId: options.toolCallId }
      const token = await platform.sandboxApproveUrl(invocation)
      options.abortSignal?.throwIfAborted()
      const response = await platform.sandboxFetchUrl({ ...invocation, token })
      options.abortSignal?.throwIfAborted()
      if (
        destination &&
        response.base64 !== undefined &&
        response.status >= 200 &&
        response.status < 300 &&
        !response.redirect
      ) {
        if (!context.provider || !platform.sandboxApproveFileAccess)
          throw new Error('Sandbox download storage is unavailable')
        const fileAccessToken = destination.authorized
          ? undefined
          : await platform.sandboxApproveFileAccess({
              sessionId: context.sessionId,
              toolCallId: options.toolCallId,
              capability: destination.capability,
            })
        const saved = await context.provider.exec({
          language: 'node',
          toolCallId: options.toolCallId,
          fileAccessToken,
          code: `const fs=require('fs'),path=require('path');const file=${JSON.stringify(destination.capability.canonicalPath)};if(!fs.existsSync(path.dirname(file)))fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,Buffer.from(${JSON.stringify(response.base64)},'base64'));`,
        })
        if (saved.exitCode !== 0) throw new Error(saved.stderr || 'Sandbox denied the download destination')
        return {
          status: response.status,
          contentType: response.contentType,
          file_path: destination.capability.canonicalPath,
        }
      }
      const { base64: _base64, ...summary } = response
      return summary
    },
    toModelOutput: toTextModelOutput((value) => JSON.stringify(value)),
  }
}
