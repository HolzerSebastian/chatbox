// @vitest-environment jsdom

import { MantineProvider } from '@mantine/core'
import { TestId } from '@shared/automation/testids'
import type { Message, MessageToolCallPart, Session } from '@shared/types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const rowReads = vi.hoisted(() => ({ message: undefined as Message | undefined }))
const settings = vi.hoisted(() => ({
  licenseKey: 'license-a',
  language: 'en',
  smartApprovalPolicy: { autoResponseTimer: true, timeoutSeconds: 180, approveOnTimeout: false },
}))
const approvalMode = vi.hoisted(() => ({ value: 'smart' as 'smart' | 'always_ask' | 'full_access' }))
const projectState = vi.hoisted(() => ({ folderId: undefined as string | undefined, folders: [] as { id: string }[] }))
vi.mock('@/packages/approval-response-runtime', async () => {
  const { ApprovalResponseTimers } = await import('@/packages/approval-response-timers')
  const { currentGenerationService } = await import('@/adapters/CurrentGenerationService')
  return {
    approvalResponseTimers: new ApprovalResponseTimers(
      async (sessionId, interaction, policy) => {
        if (policy.approveOnTimeout)
          await currentGenerationService.continuePausedToolCall(
            sessionId,
            interaction.messageId,
            interaction.toolCallId
          )
        else
          await currentGenerationService.stopPausedToolCall(sessionId, interaction.messageId, interaction.toolCallId, {
            denyReason: 'timeout',
          })
      },
      () => {}
    ),
  }
})
vi.mock('@/packages/approval-project', () => ({
  getApprovalProjectId: (session: { folderId?: string } | undefined, folders: { id: string }[]) =>
    session?.folderId && folders.some((folder) => folder.id === session.folderId) ? session.folderId : undefined,
  resolveApprovalProjectId: vi.fn(async () =>
    projectState.folders.some((folder) => folder.id === projectState.folderId) ? projectState.folderId : undefined
  ),
}))
vi.mock('@/stores/session/session-settings', () => ({
  useSessionSettings: () => ({ sessionSettings: { commandApprovalMode: approvalMode.value } }),
}))
vi.mock('@/packages/remembered-approvals', () => ({ rememberToolApproval: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/stores/settingsStore', () => ({
  settingsStore: { getState: () => settings },
  useSettingsStore: (selector: (state: typeof settings) => unknown) => selector(settings),
}))
vi.mock('@/packages/image-points-billing', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/packages/image-points-billing')>()
  return {
    withImagePointsApproval: vi.fn((_params, _license, _always, resume: () => Promise<void>) => resume()),
    refreshImageLicense: vi.fn(),
    hasImagePointsConsent: vi.fn().mockResolvedValue(false),
    remainingImageQuota: actual.remainingImageQuota,
    imagePointsChargeNeeded: actual.imagePointsChargeNeeded,
    getImagePointsCharge: actual.getImagePointsCharge,
  }
})
vi.mock('@/packages/remote', () => ({
  buildChatboxUrl: (path: string) => `https://chatboxai.app${path}`,
  getChatboxAIModelList: vi.fn(),
}))
vi.mock('@/components/common/Link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}))
vi.mock('@/app/renderer-application', () => ({
  rendererApplication: {
    sessionHooks: {
      useSessionHeader: (sessionId: string) => ({ session: { id: sessionId, folderId: projectState.folderId } }),
      useSessionFolders: () => ({ folders: projectState.folders }),
      useSessionMessage: (_sessionId: string, messageId: string | null) => ({
        message: rowReads.message?.id === messageId ? rowReads.message : null,
      }),
    },
  },
}))

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string>) =>
      key.startsWith('Image quota remaining:') ||
      key.startsWith('Compute points remaining:') ||
      key.startsWith('This request will use ') ||
      key.startsWith('This request will consume ')
        ? key.replace(/\{\{(\w+)\}\}/g, (_, name: string) => values?.[name] ?? '')
        : key,
    i18n: { language: 'en' },
  }),
}))

vi.mock('@/platform', () => ({
  default: { appLog: vi.fn().mockResolvedValue(undefined) },
}))

vi.mock('@/adapters/CurrentGenerationService', () => ({
  currentGenerationService: {
    continuePausedToolCall: vi.fn().mockResolvedValue(undefined),
    stopPausedToolCall: vi.fn().mockResolvedValue(undefined),
    disableToolCallLimitPauseAndContinue: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/stores/approvalAttentionStore', () => ({
  revealPausedStep: vi.fn().mockResolvedValue(undefined),
  usePendingActionBarPulseToken: () => 0,
  pulsePendingActionBar: vi.fn(),
}))

vi.mock('@/stores/toastActions', () => ({ add: vi.fn() }))

import { APPROVAL_RESPONSE_TIMEOUT_MS, DELETE_APPROVAL_RESPONSE_TIMEOUT_MS } from '@chatbox/core/message-approval'
import { currentGenerationService } from '@/adapters/CurrentGenerationService'
import { resolveApprovalProjectId } from '@/packages/approval-project'
import { approvalResponseTimers } from '@/packages/approval-response-runtime'
import { hasImagePointsConsent, refreshImageLicense, withImagePointsApproval } from '@/packages/image-points-billing'
import { rememberToolApproval } from '@/packages/remembered-approvals'
import { getChatboxAIModelList } from '@/packages/remote'
import { pulsePendingActionBar } from '@/stores/approvalAttentionStore'
import RowPendingActionBar, { PENDING_ACTION_ARMING_MS } from './PendingActionBar'

Object.defineProperty(globalThis, 'ResizeObserver', {
  writable: true,
  value: class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
})

function pausedPart(overrides: Partial<MessageToolCallPart>): MessageToolCallPart {
  return {
    type: 'tool-call',
    state: 'paused',
    toolCallId: 'tc-1',
    toolName: 'run_command',
    args: {},
    ...overrides,
  } as MessageToolCallPart
}

function makeSession(
  parts: MessageToolCallPart[],
  { sessionId = 'session-1', messageId = 'msg-1' }: { sessionId?: string; messageId?: string } = {}
): Session {
  const message = { id: messageId, role: 'assistant', contentParts: parts } as unknown as Message
  return { id: sessionId, type: 'chat', name: 'test', messages: [message] } as unknown as Session
}

function PendingActionBar({ session }: { session: Session }) {
  rowReads.message = session.messages[0]
  return (
    <RowPendingActionBar
      sessionId={session.id}
      activeThreadId={session.messages[0]?.id ?? 'active'}
      messageIds={session.messages.map((message) => message.id)}
    />
  )
}

function renderBar(session: Session) {
  const queryClient = new QueryClient()
  return render(<PendingActionBar session={session} />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <MantineProvider>{children}</MantineProvider>
      </QueryClientProvider>
    ),
  })
}

/** Let the input-protection window elapse so decision clicks register. */
function armBar() {
  vi.advanceTimersByTime(PENDING_ACTION_ARMING_MS)
}

function withForkPosition(session: Session, pivotMessageId: string, position: number): Session {
  return {
    ...session,
    messageForksHash: {
      [pivotMessageId]: {
        position,
        lists: [
          { id: 'fork-0', messages: [] },
          { id: 'fork-1', messages: [] },
        ],
        createdAt: 1,
      },
    },
  }
}

const commandApproval = pausedPart({
  toolCallId: 'tc-cmd',
  pauseReason: {
    type: 'user_exec_approval',
    approvalPolicy: 'rememberable',
    command: 'rm -rf build',
    workdir: '/repo',
  },
})

const fileApproval = pausedPart({
  toolCallId: 'tc-file',
  toolName: 'edit_file',
  pauseReason: {
    type: 'file_mutation_approval',
    title: 'Edit config.ts',
    preview: '  const config = {\n- retries: 3,\n+ retries: 5,\n  }',
    stats: { mode: 'edit', edits: 1, addedLines: 1, removedLines: 1 },
  },
})

const limitPause = pausedPart({
  toolCallId: 'tc-limit',
  toolName: 'sandbox_bash',
  pauseReason: { type: 'tool_call_limit', maxToolCalls: 25 },
})

const imageApproval = pausedPart({
  toolCallId: 'tc-image',
  toolName: 'chatbox_cli',
  pauseReason: {
    type: 'app_action_approval',
    action: 'image.generate',
    title: 'Generate image',
    preview: 'cat',
    details: {
      type: 'image_generation',
      provider: 'chatbox-ai',
      modelId: 'image',
      prompt: 'cat',
      count: 1,
      billing: 'chatbox_quota',
      imageQuota: { remaining: 0, total: 100 },
    },
  },
})
const alwaysAllowLabel = 'Always allow this license to use compute points for images on this device'
const chargeLine =
  'This request will use 1 image quota first, then charge 2 × 27,000 points/image = 54,000 points. Approving confirms this charge.'
const quotaOnlyLine = 'This request will consume 1 image quota.'
const pointsFallbackLine =
  'This request may use remaining image quota first, with any additional images charged in compute points.'
const realtimeQuota = {
  plan: 'pro',
  image_total_quota: 200,
  image_used_count: 195,
  unified_token_limit: 100000,
  unified_token_usage: 70000,
  unified_token_usage_details: [{ type: 'plan', token_limit: 100000, token_usage: 70000 }],
  expansion_pack_limit: 50000,
  expansion_pack_usage: 0,
} as Awaited<ReturnType<typeof refreshImageLicense>>
/** One image left, three requested: two images are charged in compute points. */
const chargedQuota = { ...realtimeQuota, image_used_count: 199 }

function withImageCount(count: number): MessageToolCallPart {
  if (
    imageApproval.pauseReason?.type !== 'app_action_approval' ||
    imageApproval.pauseReason.details?.type !== 'image_generation'
  ) {
    throw new Error('Image approval fixture is missing')
  }
  return {
    ...imageApproval,
    pauseReason: { ...imageApproval.pauseReason, details: { ...imageApproval.pauseReason.details, count } },
  }
}
const chargedImageApproval = withImageCount(3)

describe('PendingActionBar', () => {
  it('shows assessed summary and emoji risk before the exact command and keeps reason below', () => {
    const part = pausedPart({
      toolName: 'run_command',
      pauseReason: {
        type: 'user_exec_approval',
        command: 'custom-command',
        workdir: '/repo',
        approvalPolicy: 'rememberable',
        commandIdentity: 'a'.repeat(64),
        assessment: {
          summary: 'Creates the requested fixture.',
          reason: 'A reversible project write.',
          riskLevel: 'medium',
          critical: false,
          decision: 'review',
          provider: 'openai',
          model: 'fast',
        },
      },
    })
    renderBar(makeSession([part]))
    const summary = screen.getByText('Creates the requested fixture.')
    const command = screen.getByText('custom-command')
    const reason = screen.getByText('A reversible project write.')
    expect(summary.compareDocumentPosition(command) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(command.compareDocumentPosition(reason) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText('🟡 Medium risk')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /Allow/ }).length).toBeGreaterThan(0)
  })
  beforeAll(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    })
  })

  beforeEach(() => {
    approvalResponseTimers.dispose()
    vi.clearAllMocks()
    settings.smartApprovalPolicy = { autoResponseTimer: true, timeoutSeconds: 180, approveOnTimeout: false }
    approvalMode.value = 'smart'
    projectState.folderId = undefined
    projectState.folders = []
    // These English billing fixtures use comma separators regardless of the host's locale.
    const formatNumber = Number.prototype.toLocaleString
    vi.spyOn(Number.prototype, 'toLocaleString').mockImplementation(function (this: number, locales, options) {
      return formatNumber.call(this, locales ?? 'en-US', options)
    })
    settings.licenseKey = 'license-a'
    vi.mocked(hasImagePointsConsent).mockResolvedValue(false)
    vi.mocked(refreshImageLicense).mockResolvedValue(realtimeQuota)
    vi.mocked(getChatboxAIModelList).mockResolvedValue({
      imageModels: [{ modelId: 'image', points_per_image: 27000 }],
    } as Awaited<ReturnType<typeof getChatboxAIModelList>>)
    // Only Date is faked: the arming guard compares timestamps, while real timers
    // keep Mantine and Testing Library behavior untouched.
    vi.useFakeTimers({ toFake: ['Date'] })
  })
  afterEach(() => {
    cleanup()
    approvalResponseTimers.dispose()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('tints the payload block inside the glass action bar', () => {
    renderBar(makeSession([commandApproval]))
    expect(screen.getByText('rm -rf build').closest('.chatbox-glass-tint')).not.toBeNull()
  })

  it('renders nothing without pending interactions', () => {
    renderBar(makeSession([pausedPart({ state: 'result', pauseReason: undefined })]))
    expect(screen.queryByTestId(TestId.toolCall.actionBar)).toBeNull()
  })

  it.each([false, true])(
    'approves the reviewed image and its points together, always allow: %s',
    async (alwaysAllow) => {
      vi.mocked(refreshImageLicense).mockResolvedValue(chargedQuota)
      renderBar(makeSession([chargedImageApproval]))
      await waitFor(() =>
        expect((screen.getByTestId(TestId.toolCall.approve) as HTMLButtonElement).disabled).toBe(false)
      )
      expect(screen.getByText(chargeLine)).toBeTruthy()
      expect(screen.getByText('Compute points remaining: 80,000')).toBeTruthy()
      expect(getChatboxAIModelList).toHaveBeenCalledWith(
        { licenseKey: 'license-a', language: 'en' },
        expect.any(AbortSignal)
      )
      expect(screen.getByRole('link', { name: 'Model pricing' }).getAttribute('href')).toBe(
        'https://chatboxai.app/en/model-pricing#image-models'
      )
      if (alwaysAllow) fireEvent.click(screen.getByRole('checkbox', { name: alwaysAllowLabel }))
      expect(withImagePointsApproval).not.toHaveBeenCalled()
      expect(pulsePendingActionBar).not.toHaveBeenCalled()
      armBar()
      fireEvent.click(screen.getByRole('button', { name: 'Allow Once' }))
      expect(withImagePointsApproval).toHaveBeenCalledWith(
        {
          prompt: 'cat',
          referenceImages: [],
          model: { provider: 'chatbox-ai', modelId: 'image' },
          imageGenerateNum: 3,
          source: { type: 'chatbox_cli', sessionId: 'session-1', toolCallId: 'tc-image' },
          aspectRatio: undefined,
          dalleStyle: undefined,
        },
        'license-a',
        alwaysAllow,
        expect.any(Function)
      )
      expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledWith('session-1', 'msg-1', 'tc-image')
    }
  )

  it.each([199, 200])(
    'shows saved points permission with %s images used while still requiring approval',
    async (used) => {
      vi.mocked(hasImagePointsConsent).mockResolvedValue(true)
      vi.mocked(refreshImageLicense).mockResolvedValue({
        ...chargedQuota,
        image_used_count: used,
        expansion_pack_limit: 100000,
      })
      renderBar(makeSession([chargedImageApproval]))
      await screen.findByText(/Already allowed to use compute points/)
      expect(screen.queryByRole('checkbox', { name: alwaysAllowLabel })).toBeNull()
      expect(screen.queryByText(/Approving confirms this charge/)).toBeNull()
      expect(screen.getByText(used === 199 ? /54,000 points/ : /81,000 points/)).toBeTruthy()
      expect(hasImagePointsConsent).toHaveBeenCalledWith('license-a')
      expect(currentGenerationService.continuePausedToolCall).not.toHaveBeenCalled()
      armBar()
      fireEvent.click(screen.getByRole('button', { name: 'Allow Once' }))
      expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledOnce()
    }
  )

  it('loads the saved permission for each license', async () => {
    vi.mocked(hasImagePointsConsent).mockImplementation(async (license) => license === 'license-a')
    vi.mocked(refreshImageLicense).mockResolvedValue(chargedQuota)
    const { rerender } = renderBar(makeSession([chargedImageApproval]))
    await screen.findByText(/Already allowed to use compute points/)
    settings.licenseKey = 'license-b'
    rerender(<PendingActionBar session={makeSession([chargedImageApproval])} />)
    await screen.findByRole('checkbox', { name: alwaysAllowLabel })
    expect(screen.queryByText(/Already allowed to use compute points/)).toBeNull()
    expect(hasImagePointsConsent).toHaveBeenCalledWith('license-b')
  })

  it('charges every image in points when no image quota remains', async () => {
    vi.mocked(refreshImageLicense).mockResolvedValue({ ...realtimeQuota, image_used_count: 200 })
    renderBar(makeSession([withImageCount(2)]))
    await screen.findByText(
      'This request will use compute points: 2 × 27,000 points/image = 54,000 points. Approving confirms this charge.'
    )
    expect(screen.queryByText(/image quota first/)).toBeNull()
    expect(screen.getByRole('checkbox', { name: alwaysAllowLabel })).toBeTruthy()
  })

  it('shows only the image quota consumption when image quota covers the request', async () => {
    renderBar(makeSession([imageApproval]))
    await screen.findByText('Image quota remaining: 5 / 200')
    expect(screen.getByText(quotaOnlyLine)).toBeTruthy()
    expect(screen.queryByText(/compute points/i)).toBeNull()
    expect(screen.queryByRole('link', { name: 'Model pricing' })).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(getChatboxAIModelList).not.toHaveBeenCalled()
    armBar()
    fireEvent.click(screen.getByRole('button', { name: 'Allow Once' }))
    expect(withImagePointsApproval).toHaveBeenCalledWith(
      expect.objectContaining({ imageGenerateNum: 1 }),
      'license-a',
      false,
      expect.any(Function)
    )
  })

  it('shows insufficient points instead of a charge confirmation', async () => {
    vi.mocked(refreshImageLicense).mockResolvedValue({ ...chargedQuota, expansion_pack_limit: 0 })
    renderBar(makeSession([chargedImageApproval]))
    await screen.findByText('Insufficient points')
    expect(screen.queryByText(chargeLine)).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('blocks approval while the image price cannot be loaded', async () => {
    vi.mocked(refreshImageLicense).mockResolvedValue(chargedQuota)
    vi.mocked(getChatboxAIModelList).mockRejectedValueOnce(new Error('network unavailable'))
    renderBar(makeSession([chargedImageApproval]))
    await screen.findByText('Unable to check image billing. Please try again.')
    expect((screen.getByTestId(TestId.toolCall.approve) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText(chargeLine)
  })

  it('does not grant points permission when the checked image approval is cancelled', async () => {
    vi.mocked(refreshImageLicense).mockResolvedValue(chargedQuota)
    renderBar(makeSession([chargedImageApproval]))
    fireEvent.click(await screen.findByRole('checkbox', { name: alwaysAllowLabel }))
    armBar()
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
    expect(withImagePointsApproval).not.toHaveBeenCalled()
    expect(currentGenerationService.continuePausedToolCall).not.toHaveBeenCalled()
    expect(currentGenerationService.stopPausedToolCall).toHaveBeenCalledWith('session-1', 'msg-1', 'tc-image', {
      denyReason: 'user',
    })
  })

  it('resets the always-allow choice for another request or license', async () => {
    vi.mocked(refreshImageLicense).mockResolvedValue(chargedQuota)
    const checkbox = async () => (await screen.findByRole('checkbox', { name: alwaysAllowLabel })) as HTMLInputElement
    const { rerender } = renderBar(makeSession([chargedImageApproval]))
    fireEvent.click(await checkbox())
    settings.licenseKey = 'license-b'
    rerender(<PendingActionBar session={makeSession([chargedImageApproval])} />)
    expect((await checkbox()).checked).toBe(false)
    settings.licenseKey = 'license-a'
    rerender(<PendingActionBar session={makeSession([chargedImageApproval])} />)
    expect((await checkbox()).checked).toBe(false)
    fireEvent.click(await checkbox())
    rerender(<PendingActionBar session={makeSession([{ ...chargedImageApproval, toolCallId: 'other' }])} />)
    expect((await checkbox()).checked).toBe(false)
  })

  it('does not show or grant points consent for a generic work-mode approval', () => {
    renderBar(makeSession([commandApproval]))
    expect(screen.queryByRole('checkbox')).toBeNull()
    armBar()
    fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
    expect(withImagePointsApproval).not.toHaveBeenCalled()
    expect(refreshImageLicense).not.toHaveBeenCalled()
  })

  it('keeps BYOK approval independent of Chatbox quota and consent', () => {
    if (
      imageApproval.pauseReason?.type !== 'app_action_approval' ||
      imageApproval.pauseReason.details?.type !== 'image_generation'
    ) {
      throw new Error('Image approval fixture is missing')
    }
    renderBar(
      makeSession([
        {
          ...imageApproval,
          pauseReason: {
            ...imageApproval.pauseReason,
            details: { ...imageApproval.pauseReason.details, provider: 'openai', billing: 'provider' },
          },
        },
      ])
    )
    expect(screen.getByText('This request may incur charges from {{provider}}.')).toBeTruthy()
    expect(screen.queryByText(/image quota/i)).toBeNull()
    expect(screen.queryByText(/compute points/i)).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(refreshImageLicense).not.toHaveBeenCalled()
    armBar()
    fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
    expect(withImagePointsApproval).not.toHaveBeenCalled()
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledWith('session-1', 'msg-1', 'tc-image')
  })

  it('waits for real-time quota and replaces the persisted approval snapshot', async () => {
    let resolve!: (value: typeof realtimeQuota) => void
    vi.mocked(refreshImageLicense).mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        })
    )
    renderBar(makeSession([imageApproval]))
    expect(screen.getByText('Loading license details...')).toBeTruthy()
    expect(screen.queryByText('Image quota remaining: 0 / 100')).toBeNull()
    armBar()
    fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
    expect(withImagePointsApproval).not.toHaveBeenCalled()
    expect(refreshImageLicense).toHaveBeenCalledWith('license-a', expect.any(AbortSignal))
    await act(async () => resolve(realtimeQuota))
    await screen.findByText('Image quota remaining: 5 / 200')
    expect(screen.getByText(quotaOnlyLine)).toBeTruthy()
    expect(screen.queryByText(/compute points/i)).toBeNull()
    expect((screen.getByTestId(TestId.toolCall.approve) as HTMLButtonElement).disabled).toBe(false)
  })

  it('blocks approval on refresh failure and allows retrying the quota request', async () => {
    vi.mocked(refreshImageLicense).mockRejectedValueOnce(new Error('network unavailable'))
    renderBar(makeSession([imageApproval]))
    await screen.findByText('Unable to check image billing. Please try again.')
    expect(screen.getByText(pointsFallbackLine)).toBeTruthy()
    expect(screen.queryByText(quotaOnlyLine)).toBeNull()
    expect(screen.queryByText('Image quota remaining: 0 / 100')).toBeNull()
    expect((screen.getByTestId(TestId.toolCall.approve) as HTMLButtonElement).disabled).toBe(true)
    armBar()
    fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
    expect(withImagePointsApproval).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText('Image quota remaining: 5 / 200')
    expect(screen.getByText(quotaOnlyLine)).toBeTruthy()
    expect(screen.queryByText(pointsFallbackLine)).toBeNull()
    expect(refreshImageLicense).toHaveBeenCalledTimes(2)
  })

  it('follows live quota with the points variant after a failed refresh is retried', async () => {
    vi.mocked(refreshImageLicense).mockRejectedValueOnce(new Error('network unavailable'))
    vi.mocked(refreshImageLicense).mockResolvedValue(chargedQuota)
    renderBar(makeSession([chargedImageApproval]))
    await screen.findByText('Unable to check image billing. Please try again.')
    expect(screen.getByText(pointsFallbackLine)).toBeTruthy()
    expect(screen.queryByRole('checkbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText(chargeLine)
    expect(screen.queryByText(pointsFallbackLine)).toBeNull()
    expect(screen.getByRole('checkbox', { name: alwaysAllowLabel })).toBeTruthy()
    expect((screen.getByTestId(TestId.toolCall.approve) as HTMLButtonElement).disabled).toBe(false)
  })

  it('refreshes on every approval and ignores a late response for the previous license', async () => {
    let resolve!: (value: typeof realtimeQuota) => void
    vi.mocked(refreshImageLicense).mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        })
    )
    const { rerender, unmount } = renderBar(makeSession([imageApproval]))
    const firstSignal = vi.mocked(refreshImageLicense).mock.calls[0][1]
    settings.licenseKey = 'license-b'
    rerender(<PendingActionBar session={makeSession([imageApproval])} />)
    await screen.findByText('Image quota remaining: 5 / 200')
    expect(firstSignal?.aborted).toBe(true)
    await act(async () => resolve({ ...realtimeQuota, image_used_count: 0 }))
    expect(screen.queryByText('Image quota remaining: 200 / 200')).toBeNull()
    rerender(<PendingActionBar session={makeSession([{ ...imageApproval, toolCallId: 'other' }])} />)
    await waitFor(() => expect(refreshImageLicense).toHaveBeenCalledTimes(3))
    unmount()
    renderBar(makeSession([imageApproval]))
    await waitFor(() => expect(refreshImageLicense).toHaveBeenCalledTimes(4))
  })

  it('offers Deny, Allow Once and Allow Always, and does not remember one-time approval', () => {
    renderBar(makeSession([commandApproval]))
    expect(screen.getByRole('button', { name: 'Deny' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Allow Once' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Allow Always' })).toBeTruthy()
    expect(screen.getByText('rm -rf build')).toBeTruthy()
    armBar()
    fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledWith('session-1', 'msg-1', 'tc-cmd')
    expect(rememberToolApproval).not.toHaveBeenCalled()

    renderBar(makeSession([fileApproval]))
    armBar()
    fireEvent.click(screen.getAllByTestId(TestId.toolCall.deny)[1])
    expect(currentGenerationService.stopPausedToolCall).toHaveBeenCalledWith('session-1', 'msg-1', 'tc-file', {
      denyReason: 'user',
    })
  })

  it.each(['sandbox', 'legacy', 'host'] as const)(
    'displays the exact Python script and its %s execution mode',
    (executionMode) => {
      const command =
        'python -c \'import os,pathlib;print(pathlib.Path(os.environ["TEMP"]).joinpath("stable.txt").read_text())\''
      const labels = {
        sandbox: 'OS sandbox',
        legacy: 'Legacy Windows (no OS containment)',
        host: 'Unrestricted host execution',
      }
      const part = pausedPart({
        toolName: 'run_command',
        toolCallId: 'python-ui',
        args: { command },
        pauseReason: {
          type: 'user_exec_approval',
          command,
          workdir: 'C:/KidChatSandbox-project',
          approvalPolicy: 'rememberable',
          assessment: {
            summary: 'Reads Python private TEMP',
            reason: 'Scripted UI fixture',
            riskLevel: 'medium',
            critical: false,
            decision: 'review',
            provider: 'scripted',
            model: 'scripted-fast',
            executionMode,
          },
        },
      })
      renderBar(makeSession([part]))
      expect(screen.getByText(command)).toBeTruthy()
      expect(screen.getByTestId('approval-execution-mode').textContent).toBe(labels[executionMode])
      armBar()
      fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
      expect(currentGenerationService.stopPausedToolCall).toHaveBeenCalledOnce()
      expect(currentGenerationService.continuePausedToolCall).not.toHaveBeenCalled()
    }
  )

  it('swallows decision clicks until the decision has been visible for a beat', () => {
    renderBar(makeSession([commandApproval]))

    fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
    expect(currentGenerationService.continuePausedToolCall).not.toHaveBeenCalled()

    armBar()
    fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledTimes(1)
  })
  it('shows the exact command alongside a scoped resource review', () => {
    const command = "Get-Content -LiteralPath 'C:/KidChatSandbox-outside/read.txt'"
    const part = pausedPart({
      toolName: 'run_command',
      toolCallId: 'scoped-command',
      args: { command },
      pauseReason: {
        type: 'file_mutation_approval',
        title: 'Read access',
        preview: 'filesystem read: C:/KidChatSandbox-outside/read.txt',
        command,
        commandWorkdir: 'C:/KidChatSandbox-project',
        capability: {
          kind: 'filesystem',
          access: 'read',
          path: 'C:/KidChatSandbox-outside/read.txt',
          canonicalPath: 'C:/KidChatSandbox-outside/read.txt',
          resourceType: 'file',
          platform: 'win32',
          executionMode: 'sandbox',
          policyKey: 'a'.repeat(64),
        },
      },
    })
    renderBar(makeSession([part]))
    expect(screen.getByText(command)).toBeTruthy()
    expect(screen.getByText('filesystem read: C:/KidChatSandbox-outside/read.txt')).toBeTruthy()
    expect(screen.getByText('C:/KidChatSandbox-project')).toBeTruthy()
  })

  it('saves Allow Always before resuming the tool call', async () => {
    let finishSave: (() => void) | undefined
    vi.mocked(rememberToolApproval).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishSave = resolve
        })
    )
    renderBar(makeSession([commandApproval]))
    armBar()
    fireEvent.click(screen.getByRole('button', { name: 'Allow Always' }))
    expect(rememberToolApproval).toHaveBeenCalledWith(commandApproval, { type: 'global' })
    expect(currentGenerationService.continuePausedToolCall).not.toHaveBeenCalled()
    await act(async () => finishSave?.())
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledWith('session-1', 'msg-1', 'tc-cmd')
  })

  it('opens and closes the persistent options without approving, and offers only chat scope outside a project', async () => {
    renderBar(makeSession([commandApproval]))
    armBar()
    fireEvent.click(screen.getByRole('button', { name: 'More persistent approval options' }))
    expect(await screen.findByRole('menuitem', { name: 'Allow always in this chat' })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: 'Allow always in this project' })).toBeNull()
    expect(rememberToolApproval).not.toHaveBeenCalled()
    expect(currentGenerationService.continuePausedToolCall).not.toHaveBeenCalled()
    fireEvent.mouseDown(document.body)
    await waitFor(() => expect(screen.queryByRole('menuitem', { name: 'Allow always in this chat' })).toBeNull())
    expect(rememberToolApproval).not.toHaveBeenCalled()
  })

  it('remembers an approval only in the current chat when selected from the dropdown', async () => {
    renderBar(makeSession([commandApproval]))
    armBar()
    fireEvent.click(screen.getByRole('button', { name: 'More persistent approval options' }))
    const option = await screen.findByRole('menuitem', { name: 'Allow always in this chat' })
    await act(async () => fireEvent.click(option))
    expect(rememberToolApproval).toHaveBeenCalledWith(commandApproval, { type: 'chat', id: 'session-1' })
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledOnce()
  })

  it('offers project scope for a chat in an existing project without requiring a source directory', async () => {
    projectState.folderId = 'project-a'
    projectState.folders = [{ id: 'project-a' }]
    renderBar(makeSession([commandApproval]))
    armBar()
    fireEvent.click(screen.getByRole('button', { name: 'More persistent approval options' }))
    const option = await screen.findByRole('menuitem', { name: 'Allow always in this project' })
    await act(async () => fireEvent.click(option))
    expect(rememberToolApproval).toHaveBeenCalledWith(commandApproval, { type: 'project', id: 'project-a' })
  })

  it('does not offer project scope for a deleted project', async () => {
    projectState.folderId = 'missing-project'
    renderBar(makeSession([commandApproval]))
    armBar()
    fireEvent.click(screen.getByRole('button', { name: 'More persistent approval options' }))
    await screen.findByRole('menuitem', { name: 'Allow always in this chat' })
    expect(screen.queryByRole('menuitem', { name: 'Allow always in this project' })).toBeNull()
  })

  it('does not save or execute a project approval if the chat moved while the menu was open', async () => {
    projectState.folderId = 'project-a'
    projectState.folders = [{ id: 'project-a' }]
    vi.mocked(resolveApprovalProjectId).mockResolvedValueOnce('project-b')
    renderBar(makeSession([commandApproval]))
    armBar()
    fireEvent.click(screen.getByRole('button', { name: 'More persistent approval options' }))
    const option = await screen.findByRole('menuitem', { name: 'Allow always in this project' })
    await act(async () => fireEvent.click(option))
    expect(rememberToolApproval).not.toHaveBeenCalled()
    expect(currentGenerationService.continuePausedToolCall).not.toHaveBeenCalled()
  })

  it('keeps the request paused when saving Allow Always fails', async () => {
    vi.mocked(rememberToolApproval).mockRejectedValueOnce(new Error('Disk full'))
    renderBar(makeSession([commandApproval]))
    armBar()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Allow Always' })))
    expect(currentGenerationService.continuePausedToolCall).not.toHaveBeenCalled()
  })

  it.each([true, false])('shows only Deny and Allow Once for a deletion, policy present: %s', (includePolicy) => {
    const deletion = pausedPart({
      toolName: 'delete_files',
      toolCallId: 'delete-a',
      pauseReason: {
        type: 'app_action_approval',
        action: 'files.delete',
        title: 'Delete files and folders',
        preview: 'Delete test files.',
        ...(includePolicy ? { approvalPolicy: 'once' as const } : {}),
        details: {
          type: 'file_deletion',
          approvalToken: 'token',
          targets: [{ path: 'C:/test/folder', type: 'folder', files: 2, folders: 2, bytes: 10 }],
        },
      },
    })
    renderBar(makeSession([deletion]))
    expect(screen.getByRole('button', { name: 'Deny' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Allow Once' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Allow Always' })).toBeNull()
    expect(screen.getByText('C:/test/folder')).toBeTruthy()
    armBar()
    fireEvent.click(screen.getByRole('button', { name: 'Allow Once' }))
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledWith('session-1', 'msg-1', 'delete-a')
    expect(rememberToolApproval).not.toHaveBeenCalled()
  })

  it('shows only one-time approval for a future tool carrying once-only policy', () => {
    renderBar(
      makeSession([
        pausedPart({
          toolName: 'future_tool',
          pauseReason: {
            type: 'app_action_approval',
            action: 'future',
            title: 'Future action',
            preview: '',
            approvalPolicy: 'once',
          },
        }),
      ])
    )
    expect(screen.queryByRole('button', { name: 'Allow Always' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Allow Once' })).toBeTruthy()
  })

  it('re-arms approval when a deletion gets a refreshed native preview', () => {
    const deletion = (approvalToken: string) =>
      pausedPart({
        toolName: 'delete_files',
        toolCallId: 'delete-a',
        pauseReason: {
          type: 'app_action_approval',
          action: 'files.delete',
          title: 'Delete files and folders',
          preview: 'Delete file.',
          approvalPolicy: 'once',
          details: {
            type: 'file_deletion',
            approvalToken,
            targets: [{ path: 'C:/test/file.txt', type: 'file', files: 1, folders: 0, bytes: 1 }],
          },
        },
      })
    const { rerender } = renderBar(makeSession([deletion('old')]))
    armBar()
    fireEvent.click(screen.getByRole('button', { name: 'Allow Once' }))
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledOnce()
    rerender(<PendingActionBar session={makeSession([deletion('fresh')])} />)
    fireEvent.click(screen.getByRole('button', { name: 'Allow Once' }))
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledOnce()
    armBar()
    fireEvent.click(screen.getByRole('button', { name: 'Allow Once' }))
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledTimes(2)
  })

  it.each(['smart', 'always_ask', 'full_access'] as const)('requires one-time deletion approval in %s mode', (mode) => {
    approvalMode.value = mode
    const deletion = pausedPart({
      toolName: 'delete_files',
      toolCallId: 'delete-a',
      pauseReason: {
        type: 'app_action_approval',
        action: 'files.delete',
        title: 'Delete files and folders',
        preview: 'Delete file.',
        approvalPolicy: 'once',
      },
    })
    renderBar(makeSession([deletion]))
    expect(screen.getByRole('button', { name: 'Deny' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Allow Once' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Allow Always' })).toBeNull()
    armBar()
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
    expect(currentGenerationService.stopPausedToolCall).toHaveBeenCalledWith('session-1', 'msg-1', 'delete-a', {
      denyReason: 'user',
    })
    expect(currentGenerationService.continuePausedToolCall).not.toHaveBeenCalled()
  })

  it('does not offer persistent approval in Always Ask mode', () => {
    approvalMode.value = 'always_ask'
    renderBar(makeSession([commandApproval]))
    expect(screen.queryByRole('button', { name: 'Allow Always' })).toBeNull()
  })

  it('re-arms the click guard when the displayed decision changes', () => {
    const { rerender } = renderBar(makeSession([commandApproval, fileApproval]))

    armBar()
    fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledTimes(1)

    // The first item leaving the pending list clears the acting state.
    rerender(<PendingActionBar session={makeSession([fileApproval])} />)
    // A click racing the swap must not act on the item that just took this spot.
    fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledTimes(1)

    armBar()
    fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledTimes(2)
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenLastCalledWith('session-1', 'msg-1', 'tc-file')
  })

  it('advances k/N progress as approvals resolve, holding the episode total steady', () => {
    const { rerender } = renderBar(makeSession([commandApproval, fileApproval]))
    expect(screen.getByTestId(TestId.toolCall.actionBarProgress).textContent).toBe('1 / 2')

    rerender(<PendingActionBar session={makeSession([fileApproval])} />)
    expect(screen.getByTestId(TestId.toolCall.actionBarProgress).textContent).toBe('2 / 2')
    // The next decision's content replaced the first one.
    expect(screen.getByText('Edit config.ts')).toBeTruthy()
    expect(screen.getByText('+1')).toBeTruthy()
    expect(screen.getByText('-1')).toBeTruthy()
    expect(screen.queryByText(/retries/)).toBeNull()
    expect(screen.queryByText('rm -rf build')).toBeNull()
  })

  it('treats a new pause reason on the same tool call as the next actionable interaction', () => {
    const escalatedApproval = pausedPart({
      toolCallId: 'tc-cmd',
      pauseReason: {
        type: 'command_escalation_approval',
        command: 'rm -rf build',
        retryOf: 'retry-tc-cmd',
        workdir: '/repo',
        justification: 'The sandbox is unavailable.',
      },
    })
    const { rerender } = renderBar(makeSession([commandApproval]))

    armBar()
    fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
    rerender(<PendingActionBar session={makeSession([escalatedApproval])} />)

    expect(screen.getByText('Retry with full access')).toBeTruthy()
    expect(screen.getByTestId(TestId.toolCall.actionBarProgress).textContent).toBe('2 / 2')
    armBar()
    fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledTimes(2)
  })

  it('resets progress and transient state when the active thread changes', () => {
    const nextThreadApproval = pausedPart({
      toolCallId: 'tc-next-thread',
      pauseReason: {
        type: 'user_exec_approval',
        approvalPolicy: 'rememberable',
        command: 'pnpm check',
        workdir: '/repo',
      },
    })
    const { container, rerender } = renderBar(
      makeSession([commandApproval, fileApproval], { messageId: 'thread-a-root' })
    )

    rerender(<PendingActionBar session={makeSession([fileApproval], { messageId: 'thread-a-root' })} />)
    expect(screen.getByTestId(TestId.toolCall.actionBarProgress).textContent).toBe('2 / 2')
    expect(container.querySelector('.chatbox-action-resolve-flash')).not.toBeNull()

    rerender(
      <PendingActionBar session={makeSession([nextThreadApproval, fileApproval], { messageId: 'thread-b-root' })} />
    )

    expect(screen.getByTestId(TestId.toolCall.actionBarProgress).textContent).toBe('1 / 2')
    expect(container.querySelector('.chatbox-action-resolve-flash')).toBeNull()
    armBar()
    fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledWith(
      'session-1',
      'thread-b-root',
      'tc-next-thread'
    )
  })

  it('resets progress when switching forks that share the first message', () => {
    const pivotMessageId = 'fork-pivot'
    const branchOne = (parts: MessageToolCallPart[]) =>
      withForkPosition(makeSession(parts, { messageId: pivotMessageId }), pivotMessageId, 0)
    const branchTwoApproval = pausedPart({
      toolCallId: 'tc-fork-two',
      pauseReason: {
        type: 'user_exec_approval',
        approvalPolicy: 'rememberable',
        command: 'pnpm test',
        workdir: '/repo',
      },
    })
    const branchTwoFile = pausedPart({ ...fileApproval, toolCallId: 'tc-fork-two-file' })
    const { rerender } = renderBar(branchOne([commandApproval, fileApproval]))

    rerender(<PendingActionBar session={branchOne([fileApproval])} />)
    expect(screen.getByTestId(TestId.toolCall.actionBarProgress).textContent).toBe('2 / 2')

    rerender(
      <PendingActionBar
        session={withForkPosition(
          makeSession([branchTwoApproval, branchTwoFile], { messageId: pivotMessageId }),
          pivotMessageId,
          1
        )}
      />
    )
    expect(screen.getByTestId(TestId.toolCall.actionBarProgress).textContent).toBe('1 / 2')
    expect(screen.getByText('pnpm test')).toBeTruthy()
  })

  it('removes stale actions immediately when the next thread has no pending interaction', () => {
    const { rerender } = renderBar(makeSession([commandApproval], { messageId: 'thread-a-root' }))

    rerender(
      <PendingActionBar
        session={makeSession([pausedPart({ state: 'result', pauseReason: undefined })], {
          messageId: 'thread-b-root',
        })}
      />
    )

    expect(screen.queryByTestId(TestId.toolCall.actionBar)).toBeNull()
    expect(screen.queryByTestId(TestId.toolCall.approve)).toBeNull()
    expect(currentGenerationService.continuePausedToolCall).not.toHaveBeenCalled()
  })

  it('summarizes a file mutation without exposing the detailed diff', () => {
    renderBar(makeSession([fileApproval]))

    expect(screen.getByText('+1')).toBeTruthy()
    expect(screen.getByText('-1')).toBeTruthy()
    expect(screen.queryByText('- retries: 3,')).toBeNull()
  })

  it('lets the user inspect the diff bound to a file approval', () => {
    renderBar(
      makeSession([
        pausedPart({
          toolCallId: 'preview-edit',
          toolName: 'edit_file',
          pauseReason: {
            type: 'file_mutation_approval',
            title: 'Edit config.ts',
            preview: '-retries: 3\n+retries: 5',
            stats: { mode: 'edit', edits: 1, addedLines: 1, removedLines: 1 },
            editPreview: { version: 'current-version', diffTruncated: true },
          },
        }),
      ])
    )
    const summary = screen.getByText('View changes')
    expect(summary.closest('details')?.open).toBe(false)
    expect(screen.queryByText(/retries: 5/)).toBeNull()
    summary.closest('details')!.open = true
    fireEvent(summary.closest('details')!, new Event('toggle'))
    expect(screen.getByText(/retries: 5/)).toBeTruthy()
    expect(
      screen.getByText('Diff preview is incomplete. Review the file before approving, or request smaller edits.')
    ).toBeTruthy()
  })

  it('derives line counts from a legacy file preview without rendering it', () => {
    const legacyFileApproval = pausedPart({
      toolCallId: 'tc-legacy-file',
      toolName: 'edit_file',
      pauseReason: {
        type: 'file_mutation_approval',
        title: 'Edit legacy.ts',
        preview: '# Edit 1\n--- old\nsecret = old\n+++ new\nsecret = new',
      },
    })
    renderBar(makeSession([legacyFileApproval]))

    expect(screen.getByText('+1')).toBeTruthy()
    expect(screen.getByText('-1')).toBeTruthy()
    expect(screen.queryByText(/secret/)).toBeNull()
  })

  it('pulses when a click misses the buttons, since the input it replaced is gone', () => {
    renderBar(makeSession([commandApproval]))

    fireEvent.click(screen.getByText('rm -rf build'))
    expect(pulsePendingActionBar).toHaveBeenCalledTimes(1)

    armBar()
    fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
    // Acting on the decision is not a missed click.
    expect(pulsePendingActionBar).toHaveBeenCalledTimes(1)
  })

  it('pulses missed clicks for a tool-call-limit pause, which takes over the input too', () => {
    renderBar(makeSession([limitPause]))

    fireEvent.click(screen.getByTestId(TestId.toolCall.actionBar))
    expect(pulsePendingActionBar).toHaveBeenCalledTimes(1)
  })

  it('shows Continue/Stop for a tool-call-limit pause', () => {
    renderBar(makeSession([limitPause]))

    armBar()
    fireEvent.click(screen.getByTestId(TestId.toolCall.continue))
    expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledWith('session-1', 'msg-1', 'tc-limit')

    fireEvent.click(screen.getByTestId(TestId.toolCall.deny))
    // The first click is still pending, so the second action is ignored.
    expect(currentGenerationService.stopPausedToolCall).not.toHaveBeenCalled()
  })

  describe('approval countdown', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    })

    function elapse(ms: number) {
      act(() => {
        vi.advanceTimersByTime(ms)
      })
    }

    it('waits a week without automatically answering, then resumes on Allow Once', () => {
      settings.smartApprovalPolicy.autoResponseTimer = false
      renderBar(makeSession([commandApproval]))
      elapse(7 * 24 * 60 * 60 * 1000)
      expect(screen.queryByTestId(TestId.toolCall.actionBarCountdown)).toBeNull()
      expect(currentGenerationService.stopPausedToolCall).not.toHaveBeenCalled()
      expect(currentGenerationService.continuePausedToolCall).not.toHaveBeenCalled()
      fireEvent.click(screen.getByTestId(TestId.toolCall.approve))
      expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledWith(
        'session-1',
        'msg-1',
        commandApproval.toolCallId
      )
    })

    it.each(['user_exec', 'delete_files'])(
      'auto-allows %s once with the custom duration and saves no grant',
      (toolName) => {
        settings.smartApprovalPolicy = { autoResponseTimer: true, timeoutSeconds: 2, approveOnTimeout: true }
        const part = pausedPart({ ...commandApproval, toolName })
        renderBar(makeSession([part]))
        elapse(1999)
        expect(currentGenerationService.continuePausedToolCall).not.toHaveBeenCalled()
        elapse(1)
        expect(currentGenerationService.continuePausedToolCall).toHaveBeenCalledWith(
          'session-1',
          'msg-1',
          part.toolCallId
        )
        expect(currentGenerationService.stopPausedToolCall).not.toHaveBeenCalled()
        expect(rememberToolApproval).not.toHaveBeenCalled()
      }
    )

    it('cancels a running countdown when disabled and starts a fresh countdown when re-enabled', () => {
      settings.smartApprovalPolicy.timeoutSeconds = 2
      const session = makeSession([commandApproval])
      const view = renderBar(session)
      elapse(1000)
      settings.smartApprovalPolicy.autoResponseTimer = false
      view.rerender(<PendingActionBar session={session} />)
      elapse(7 * 24 * 60 * 60 * 1000)
      expect(currentGenerationService.stopPausedToolCall).not.toHaveBeenCalled()
      settings.smartApprovalPolicy.autoResponseTimer = true
      view.rerender(<PendingActionBar session={session} />)
      elapse(1999)
      expect(currentGenerationService.stopPausedToolCall).not.toHaveBeenCalled()
      elapse(1)
      expect(currentGenerationService.stopPausedToolCall).toHaveBeenCalledOnce()
    })

    it('continues the timer and responds after leaving the chat', async () => {
      settings.smartApprovalPolicy.timeoutSeconds = 2
      const view = renderBar(makeSession([commandApproval]))
      elapse(1000)
      view.unmount()
      elapse(1000)
      expect(currentGenerationService.stopPausedToolCall).toHaveBeenCalledWith(
        'session-1',
        'msg-1',
        commandApproval.toolCallId,
        { denyReason: 'timeout' }
      )
    })

    it('keeps its remaining time after switching away and returning', () => {
      settings.smartApprovalPolicy.timeoutSeconds = 2
      const session = makeSession([commandApproval])
      const view = renderBar(session)
      elapse(500)
      view.unmount()
      elapse(500)
      renderBar(session)
      elapse(999)
      expect(currentGenerationService.stopPausedToolCall).not.toHaveBeenCalled()
      elapse(1)
      expect(currentGenerationService.stopPausedToolCall).toHaveBeenCalledOnce()
    })

    it('uses the configured default for deletion, then denies without executing or remembering', () => {
      const deletion = pausedPart({
        toolName: 'delete_files',
        toolCallId: 'delete-a',
        pauseReason: {
          type: 'app_action_approval',
          action: 'files.delete',
          title: 'Delete',
          preview: '',
          approvalPolicy: 'once',
        },
      })
      renderBar(makeSession([deletion]))
      elapse(DELETE_APPROVAL_RESPONSE_TIMEOUT_MS - 1)
      expect(currentGenerationService.stopPausedToolCall).not.toHaveBeenCalled()
      elapse(1)
      expect(currentGenerationService.stopPausedToolCall).toHaveBeenCalledWith('session-1', 'msg-1', 'delete-a', {
        denyReason: 'timeout',
      })
      expect(currentGenerationService.continuePausedToolCall).not.toHaveBeenCalled()
      expect(rememberToolApproval).not.toHaveBeenCalled()
    })

    it.each([
      commandApproval,
      fileApproval,
      pausedPart({
        toolCallId: 'escalation',
        pauseReason: {
          type: 'command_escalation_approval',
          command: 'cmd',
          workdir: '/project',
          retryOf: 'retry',
          justification: 'Host',
        },
      }),
      pausedPart({
        toolCallId: 'action',
        pauseReason: {
          type: 'app_action_approval',
          action: 'other',
          title: 'Other',
          preview: '',
          approvalPolicy: 'once',
        },
      }),
    ])('denies after the default 180 seconds for $toolCallId', (part) => {
      renderBar(makeSession([part]))
      elapse(APPROVAL_RESPONSE_TIMEOUT_MS - 1)
      expect(currentGenerationService.stopPausedToolCall).not.toHaveBeenCalled()
      elapse(1)
      expect(currentGenerationService.stopPausedToolCall).toHaveBeenCalledWith('session-1', 'msg-1', part.toolCallId, {
        denyReason: 'timeout',
      })
    })

    it('stays quiet until the last seconds, then denies with the timeout reason', () => {
      renderBar(makeSession([commandApproval]))

      elapse(APPROVAL_RESPONSE_TIMEOUT_MS - 20_000)
      expect(screen.queryByTestId(TestId.toolCall.actionBarCountdown)).toBeNull()

      elapse(15_000)
      expect(screen.getByTestId(TestId.toolCall.actionBarCountdown).textContent).toBe('Auto-deny in {{count}}s')
      expect(currentGenerationService.stopPausedToolCall).not.toHaveBeenCalled()

      elapse(5_000)
      expect(currentGenerationService.stopPausedToolCall).toHaveBeenCalledTimes(1)
      expect(currentGenerationService.stopPausedToolCall).toHaveBeenCalledWith('session-1', 'msg-1', 'tc-cmd', {
        denyReason: 'timeout',
      })
    })

    it('restarts the countdown for the next decision', () => {
      const { rerender } = renderBar(makeSession([commandApproval, fileApproval]))

      elapse(APPROVAL_RESPONSE_TIMEOUT_MS - 1_000)
      rerender(<PendingActionBar session={makeSession([fileApproval])} />)
      elapse(APPROVAL_RESPONSE_TIMEOUT_MS - 1_000)

      expect(currentGenerationService.stopPausedToolCall).not.toHaveBeenCalled()
      elapse(1_000)
      expect(currentGenerationService.stopPausedToolCall).toHaveBeenCalledWith('session-1', 'msg-1', 'tc-file', {
        denyReason: 'timeout',
      })
    })

    it('never times out a tool-call-limit pause', () => {
      renderBar(makeSession([limitPause]))

      elapse(APPROVAL_RESPONSE_TIMEOUT_MS * 2)
      expect(screen.queryByTestId(TestId.toolCall.actionBarCountdown)).toBeNull()
      expect(currentGenerationService.stopPausedToolCall).not.toHaveBeenCalled()
    })
  })
})
