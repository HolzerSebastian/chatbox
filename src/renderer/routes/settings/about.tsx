import NiceModal from '@ebay/nice-modal-react'
import { Anchor, Flex, Stack, Text, Title, UnstyledButton } from '@mantine/core'
import { IconArrowUpRight, IconFileText, IconHelpCircle, IconHome, IconMessageReport } from '@tabler/icons-react'
import { createFileRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ICON_SIZE, ICON_STROKE_WIDTH } from '@/components/common/IconButton'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import BrandGithub from '@/components/icons/BrandGithub'
import {
  SettingSwitchRow,
  SettingsPage,
  SettingsSection,
  useSettingsDensity,
} from '@/components/settings/SettingsLayout'
import { AppVersionHeader } from '@/components/settings/UpdateStatus'
import { useIsSmallScreen } from '@/hooks/useScreenChange'
import useVersion from '@/hooks/useVersion'
import { buildChatboxUrl } from '@/packages/remote'
import platform from '@/platform'
import { useLanguage, useSettingsStore } from '@/stores/settingsStore'

export const Route = createFileRoute('/settings/about')({
  component: RouteComponent,
})

export function RouteComponent() {
  const { t } = useTranslation()
  const { version } = useVersion()
  const language = useLanguage()
  const autoLaunch = useSettingsStore((s) => s.autoLaunch)
  const setSettings = useSettingsStore((s) => s.setSettings)
  const helpLanguage = language.split('-')[0] || 'en'
  const isSmallScreen = useIsSmallScreen()
  const openUpstream = (url: string) =>
    void NiceModal.show('confirm', {
      title: t('Visit upstream website'),
      message: t("You are about to visit the upstream project 'Chatbox' website. Do you want to continue?"),
      confirmText: t('Continue'),
      cancelText: t('Cancel'),
      onConfirm: () => void platform.openLink(url),
    })

  return (
    <SettingsPage title={t('About & Updates')} description={t('Version and startup behavior.')}>
      <AppVersionHeader version={version} />
      {platform.type === 'desktop' && (
        <SettingsSection title={t('Startup & updates')}>
          <SettingSwitchRow
            settingId="auto-launch"
            label={t('Launch at system startup')}
            checked={autoLaunch}
            onChange={(checked) => setSettings({ autoLaunch: checked })}
          />
        </SettingsSection>
      )}
      <SettingsSection title={t('Help & feedback')}>
        <LinkRow
          icon={rowIcon(IconHome)}
          label={t('Official Site')}
          onClick={() => openUpstream(buildChatboxUrl(`/redirect_app/homepage/${language}`))}
        />
        <LinkRow
          icon={rowIcon(IconFileText)}
          label={t('Changelog')}
          meta={
            /\d/.test(version) && !isSmallScreen
              ? (t("What's new in {{version}}", { version }) ?? undefined)
              : undefined
          }
          onClick={() => openUpstream(`https://chatboxai.app/${helpLanguage}/help-center/changelog`)}
        />
        <LinkRow
          icon={rowIcon(IconHelpCircle)}
          label={t('FAQs')}
          onClick={() => openUpstream(`https://chatboxai.app/${helpLanguage}/help-center/chatbox-ai-service-faqs`)}
        />
        <LinkRow
          icon={rowIcon(IconMessageReport)}
          label={t('Feedback')}
          onClick={() => openUpstream(buildChatboxUrl(`/redirect_app/feedback/${language}`))}
        />
        <LinkRow
          icon={<BrandGithub className="h-4 w-4" />}
          label="GitHub"
          description="HolzerSebastian/chatbox"
          onClick={() => platform.openLink('https://github.com/HolzerSebastian/chatbox')}
        />
      </SettingsSection>
      <ForkAttribution />
    </SettingsPage>
  )
}

function ForkAttribution() {
  const { t } = useTranslation()
  return (
    <Stack gap="sm" p="md" className="rounded-lg bg-chatbox-background-secondary">
      <Title order={5}>Open-source license &amp; disclaimer</Title>
      <Text size="sm">
        KID-Chat Desktop is based on{' '}
        <Anchor href="https://github.com/chatboxai/chatbox" target="_blank" rel="noopener noreferrer">
          Chatbox
        </Anchor>
        , which is licensed under the GNU General Public License, version 3 (GPL-3.0). Chatbox remains the intellectual
        property of its respective copyright holders.
      </Text>
      <Text size="sm">
        This fork has modified Chatbox to create KID-Chat Desktop (modification date: 01.12.2026). This fork distributes
        KID-Chat Desktop under GPL-3.0 and will publicize its complete corresponding source code, including This fork’s
        modifications, on the GitHub repository. You may redistribute and modify this software under GPL-3.0. This
        software is provided without warranty, to the extent permitted by applicable law.
      </Text>
      <Text size="sm">
        This fork’s source code and changes can be found in the{' '}
        <Anchor
          href="https://github.com/HolzerSebastian/chatbox"
          target="_blank"
          rel="noopener noreferrer"
          style={{ textDecorationLine: 'underline' }}
        >
          This fork on GitHub
        </Anchor>
        .
      </Text>
      <Stack gap="xxs">
        <Title order={6}>Upstream attribution &amp; copyright notices</Title>
        <Text size="sm" c="chatbox-tertiary">
          Chatbox upstream package author: Mediocre Company. Copyright in the original Chatbox code remains with its
          respective upstream authors and copyright holders.
        </Text>
        <Text size="sm" c="chatbox-tertiary">
          Word-count code: Copyright (c) 2015 - 2016 by Hsiaoming Yang.
        </Text>
        <Text size="sm" c="chatbox-tertiary">
          LobeHub icon artwork: Copyright (c) 2023 LobeHub (MIT License).
        </Text>
        <Text size="sm" c="chatbox-tertiary">
          GNU GPL license text: Copyright (C) 2007 Free Software Foundation, Inc.{' '}
          <Anchor href="https://fsf.org/" target="_blank" rel="noopener noreferrer" size="sm" underline="hover">
            https://fsf.org/
          </Anchor>
        </Text>
      </Stack>
      <Text size="sm" c="chatbox-tertiary">
        Upstream license reference (01.12.2026, 15:13):{' '}
        <Anchor
          href="https://github.com/chatboxai/chatbox/blob/main/LICENSE"
          target="_blank"
          rel="noopener noreferrer"
          size="sm"
          underline="hover"
        >
          GNU General Public License v3.0
        </Anchor>
      </Text>
      <Flex gap="sm">
        <Anchor
          size="sm"
          href="https://chatboxai.app/privacy"
          target="_blank"
          rel="noopener noreferrer"
          underline="hover"
          c="chatbox-tertiary"
        >
          {t('Upstream Project Privacy Policy')}
        </Anchor>
        <Anchor
          size="sm"
          href="https://chatboxai.app/terms"
          target="_blank"
          rel="noopener noreferrer"
          underline="hover"
          c="chatbox-tertiary"
        >
          {t('Upstream Project User Terms')}
        </Anchor>
      </Flex>
      <Anchor
        href="https://github.com/chatboxai/chatbox"
        target="_blank"
        rel="noopener noreferrer"
        size="sm"
        underline="hover"
      >
        Upstream Chatbox project on GitHub
      </Anchor>
    </Stack>
  )
}

function LinkRow({
  icon,
  label,
  description,
  meta,
  onClick,
}: {
  icon: ReactNode
  label: ReactNode
  description?: ReactNode
  meta?: string
  onClick: () => void
}) {
  const density = useSettingsDensity()
  return (
    <UnstyledButton
      data-density={density}
      onClick={onClick}
      className="settings-row flex w-full min-w-0 flex-col text-left transition-colors first:rounded-t-[inherit] last:rounded-b-[inherit] hover:bg-chatbox-background-secondary"
    >
      <div className="settings-row-main">
        <Flex align="center" gap="sm" className="settings-row-label min-w-0">
          <Flex className="flex-none text-chatbox-tint-secondary">{icon}</Flex>
          <div className="min-w-0">
            <Text fz={14} fw={500} lh="20px" c="chatbox-primary">
              {label}
            </Text>
            {description && (
              <Text fz={12} lh="18px" c="chatbox-tertiary" truncate>
                {description}
              </Text>
            )}
          </div>
        </Flex>
        <Flex align="center" gap="xs" className="settings-row-control">
          {meta && (
            <Text fz={12} lh="18px" c="chatbox-tertiary">
              {meta}
            </Text>
          )}
          <ScalableIcon
            icon={IconArrowUpRight}
            size={ICON_SIZE.inline}
            strokeWidth={ICON_STROKE_WIDTH}
            className="text-chatbox-tint-tertiary"
          />
        </Flex>
      </div>
    </UnstyledButton>
  )
}

const rowIcon = (icon: typeof IconFileText) => (
  <ScalableIcon icon={icon} size={ICON_SIZE.inline} strokeWidth={ICON_STROKE_WIDTH} />
)
