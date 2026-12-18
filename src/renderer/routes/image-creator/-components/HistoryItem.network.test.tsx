// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { ImageGeneration } from '@shared/types'
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const readBlob = vi.hoisted(() => vi.fn(() => ({ data: undefined, isError: false })))
vi.mock('@/hooks/useBlob', () => ({ useBlob: readBlob }))
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}))
import { HistoryItem } from './HistoryItem'

beforeEach(() => {
  readBlob.mockClear()
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it.each(['https://assets.chatboxai.app/private.png', '//example.com/private.png'])(
  'does not expose a restored remote thumbnail to the browser: %s',
  (url) => {
    const { container } = render(
      <MantineProvider>
        <TooltipProvider>
          <HistoryItem
            record={{ id: 'saved', createdAt: 1, prompt: 'Private prompt', generatedImages: [url] } as ImageGeneration}
            isActive={false}
            modelDisplayName="Image model"
            onClick={() => {}}
            onDelete={() => {}}
          />
        </TooltipProvider>
      </MantineProvider>
    )
    expect(container.querySelector('img')).toBeNull()
    expect(readBlob).not.toHaveBeenCalled()
  }
)
