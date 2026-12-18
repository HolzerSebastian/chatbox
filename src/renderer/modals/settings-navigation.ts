import { getThemeDesign } from '@/hooks/useAppTheme'
import { getRouter, navigateToDynamicPath } from '@/navigation'
import { uiStore } from '@/stores/uiStore'

export function navigateToSettings(path?: string) {
  const settingsPath = path
    ? `/settings${path.startsWith('/') ? path : `/${path}`}`
    : uiStore.getState().lastSettingsPath
  if (window.matchMedia(`(max-width:${getThemeDesign('light', 'en').breakpoints?.values?.sm || 640}px)`).matches) {
    navigateToDynamicPath({
      to: settingsPath,
    })
  } else {
    navigateToDynamicPath({
      to: getRouter().state.location.pathname,
      search: {
        settings: settingsPath,
      },
      mask: {
        to: '/settings',
      },
    })
  }
}
