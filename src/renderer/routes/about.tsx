import NiceModal from '@ebay/nice-modal-react'
import { Anchor, Box, Container, Divider, Flex, Image, Stack, Text, Title, UnstyledButton } from '@mantine/core'
import { IconChevronRight, IconFileText, IconHome, IconMessage2, IconPencil } from '@tabler/icons-react'
import { createFileRoute } from '@tanstack/react-router'
import { Children, Fragment, type ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import BrandGithub from '@/components/icons/BrandGithub'
import Page from '@/components/layout/Page'
import { useIsSmallScreen } from '@/hooks/useScreenChange'
import useVersion from '@/hooks/useVersion'
import { buildChatboxUrl } from '@/packages/remote'
import platform from '@/platform'
import iconPNG from '@/static/icon.png'
import { useLanguage } from '@/stores/settingsStore'

export const Route = createFileRoute('/about')({
  component: RouteComponent,
})

export function RouteComponent() {
  const { t } = useTranslation()
  const version = useVersion()
  const language = useLanguage()
  const isSmallScreen = useIsSmallScreen()

  return (
    <Page title={t('About')}>
      <Container size="md" p={0}>
        <Stack gap="xxl" px={isSmallScreen ? 'sm' : 'md'} py={isSmallScreen ? 'xl' : 'md'}>
          <Flex gap="xxl" p="md" className="rounded-lg bg-chatbox-background-secondary">
            <Image h={100} w={100} mah={'20vw'} maw={'20vw'} src={iconPNG} />
            <Stack flex={1} gap="xxs">
              <Flex justify="space-between" align="center" wrap="wrap" gap={isSmallScreen ? 'xs' : 'sm'} rowGap="xs">
                <Title order={5} lh={1.5} lineClamp={1} title={`KID-Chat Desktop v${version.version}`}>
                  KID-Chat Desktop {/\d/.test(version.version) ? `(v${version.version})` : ''}
                </Title>

                <UpdateSection language={language} needCheckUpdate={version.needCheckUpdate} />
              </Flex>
              <Text>{t('about-slogan')}</Text>
              <Text c="chatbox-tertiary">{t('about-introduction')}</Text>
            </Stack>
          </Flex>

          <Stack gap="sm" p="md" className="rounded-lg bg-chatbox-background-secondary">
            <Title order={5}>Open-source license &amp; disclaimer</Title>
            <Text size="sm">
              KID-Chat Desktop is based on{' '}
              <Anchor href="https://github.com/chatboxai/chatbox" target="_blank" rel="noopener noreferrer">
                Chatbox
              </Anchor>
              , which is licensed under the GNU General Public License, version 3 (GPL-3.0). Chatbox remains the
              intellectual property of its respective copyright holders.
            </Text>
            <Text size="sm">
              This fork has modified Chatbox to create KID-Chat Desktop (modification date: 01.12.2026). This fork
              distributes KID-Chat Desktop under GPL-3.0 and will publicize its complete corresponding source code,
              including This fork’s modifications, on the GitHub repository. You may redistribute and modify this
              software under GPL-3.0. This software is provided without warranty, to the extent permitted by applicable
              law.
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
                Chatbox upstream package author: Mediocre Company. Copyright in the original Chatbox code remains with
                its respective upstream authors and copyright holders.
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

          <List>
            <ListItem
              icon={<BrandGithub className="w-full h-full" />}
              title={t('Github')}
              link="https://github.com/HolzerSebastian/chatbox"
              value="HolzerSebastian/chatbox"
            />
          </List>

          <List>
            <ListItem
              icon={<IconHome className="w-full h-full" />}
              title={t('Official Site')}
              confirmUpstream
              link={buildChatboxUrl(`/redirect_app/homepage/${language}`)}
            />
            <ListItem
              icon={<IconPencil className="w-full h-full" />}
              title={t('Feedback')}
              confirmUpstream
              link={buildChatboxUrl(`/redirect_app/feedback/${language}`)}
            />
            <ListItem
              icon={<IconFileText className="w-full h-full" />}
              title={t('Changelog')}
              confirmUpstream
              link={`https://chatboxai.app/${language.split('-')[0] || 'en'}/help-center/changelog`}
            />
            <ListItem
              icon={<IconMessage2 className="w-full h-full" />}
              title={t('FAQs')}
              confirmUpstream
              link={`https://chatboxai.app/${language.split('-')[0] || 'en'}/help-center/chatbox-ai-service-faqs`}
            />
          </List>
        </Stack>
      </Container>
    </Page>
  )
}

/**
 * Update section in the About page hero.
 * Desktop: check button, progress bar, error/retry, restart & install.
 * Mobile: "New version available" hint linking to app store.
 */
export function UpdateSection({ language, needCheckUpdate }: { language: string; needCheckUpdate: boolean }) {
  return null
}

function List(props: { children: ReactElement | ReactElement[] }) {
  const items = Children.toArray(props.children)
  return (
    <Stack gap={0} className="rounded-lg bg-chatbox-background-secondary">
      {items.map((child, index) => (
        <Fragment key={`child-${index}`}>
          {child}
          {index !== items.length - 1 && <Divider />}
        </Fragment>
      ))}
    </Stack>
  )
}

function ListItem({
  icon,
  title,
  link,
  value,
  right,
  confirmUpstream = false,
}: {
  icon: ReactElement
  title: string
  link?: string
  value?: string
  right?: ReactElement
  confirmUpstream?: boolean
}) {
  const { t } = useTranslation()
  const openLink = () => {
    if (!link) return
    if (confirmUpstream) {
      void NiceModal.show('confirm', {
        title: t('Visit upstream website'),
        message: t("You are about to visit the upstream project 'Chatbox' website. Do you want to continue?"),
        confirmText: t('Continue'),
        cancelText: t('Cancel'),
        onConfirm: () => void platform.openLink(link),
      })
      return
    }
    void platform.openLink(link)
  }
  return (
    <UnstyledButton
      w="100%"
      display="flex"
      px="md"
      py="sm"
      style={{ alignItems: 'center', gap: 'var(--mantine-spacing-xs)' }}
      onClick={openLink}
      c="chatbox-tertiary"
    >
      <Box w={20} h={20} className="flex-shrink-0 " c="chatbox-primary">
        {icon}
      </Box>
      <Text flex={1} size="md">
        {title}
      </Text>

      {right ? (
        right
      ) : (
        <>
          {value && (
            <Text size="md" c="chatbox-tertiary">
              {value}
            </Text>
          )}
          {link && <ScalableIcon icon={IconChevronRight} size={20} className="!text-inherit" />}
        </>
      )}
    </UnstyledButton>
  )
}
