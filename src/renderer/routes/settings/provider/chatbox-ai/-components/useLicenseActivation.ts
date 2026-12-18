import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { useRefreshChatboxAIModelsOnLicenseChange } from '@/hooks/useChatboxAIModels'
import { licenseDetailQueryOptions } from '@/packages/chatbox-account-queries'
import type { LicenseDetailError } from '@/packages/remote'
import * as premiumActions from '@/stores/premiumActions'
import { settingsStore, useSettingsStore } from '@/stores/settingsStore'

interface Settings {
  licenseKey?: string
  licenseInstances?: Record<string, string>
  memorizedManualLicenseKey?: string
  licenseActivationMethod?: 'login' | 'manual'
}

interface UseLicenseActivationParams {
  settings: Settings
  onActivationSuccess?: () => void
}

export function useLicenseActivation({ settings, onActivationSuccess }: UseLicenseActivationParams) {
  const [memorizedManualLicenseKey, setMemorizedManualLicenseKey] = useState(settings.memorizedManualLicenseKey || '')

  const savedLicenseDetail = useSettingsStore((state) => state.licenseDetail)

  // Sync memorizedManualLicenseKey to settings
  useEffect(() => {
    if (memorizedManualLicenseKey !== settings.memorizedManualLicenseKey) {
      settingsStore.setState({ memorizedManualLicenseKey })
    }
  }, [memorizedManualLicenseKey, settings.memorizedManualLicenseKey])
  const [isDeactivating, setIsDeactivating] = useState(false)
  const [activating, setActivating] = useState(false)
  const [activateError, setActivateError] = useState<string | undefined>()

  // 只有当是 manual 方式激活时才认为"已激活"，避免登录&手动使用同一个 license 时 UI 显示错误
  const autoValidated = premiumActions.useHasValidatedLicense()
  // 兼容旧版本：如果没有 licenseActivationMethod 但有 licenseKey，也认为是 manual 模式
  const activated =
    autoValidated &&
    (settings.licenseActivationMethod === 'manual' || (!settings.licenseActivationMethod && !!settings.licenseKey))

  const {
    data: licenseDetailResponse,
    error: queryError,
    refetch: refreshLicense,
  } = useQuery({
    ...licenseDetailQueryOptions(memorizedManualLicenseKey),
    enabled: false,
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  const licenseDetail =
    licenseDetailResponse?.data ?? (settings.licenseKey === memorizedManualLicenseKey ? savedLicenseDetail : undefined)
  // 合并两种错误来源：1) API 返回 200 但带有 error 字段  2) API 返回 4xx/5xx 被 ofetch 抛出
  const queryErrorBody = queryError as
    | (Error & { data?: { error?: LicenseDetailError }; error?: LicenseDetailError })
    | null
  const licenseDetailError: LicenseDetailError | undefined =
    licenseDetailResponse?.error || queryErrorBody?.data?.error || queryErrorBody?.error

  useRefreshChatboxAIModelsOnLicenseChange(memorizedManualLicenseKey, licenseDetailError ? undefined : licenseDetail)

  const activate = useCallback(async () => {
    try {
      setActivating(true)
      setActivateError(undefined)
      const result = await premiumActions.activate(memorizedManualLicenseKey || '', 'manual')
      if (!result.valid) {
        setActivateError(result.error)
      } else {
        onActivationSuccess?.()
      }
    } catch (e: unknown) {
      // 提取具体的错误信息：API 返回的 error 对象或通用错误消息
      const err = e as { data?: { error?: { detail?: string } }; message?: string }
      const errorDetail = err?.data?.error?.detail || err?.message || 'Unknown error'
      setActivateError(errorDetail)
    } finally {
      setActivating(false)
    }
  }, [memorizedManualLicenseKey, onActivationSuccess])

  const deactivate = useCallback(async () => {
    try {
      setIsDeactivating(true)
      await premiumActions.deactivate()
    } finally {
      setIsDeactivating(false)
    }
  }, [])

  return {
    memorizedManualLicenseKey,
    setMemorizedManualLicenseKey,
    licenseDetail,
    licenseDetailError,
    activated,
    activating,
    activateError,
    activate,
    deactivate,
    isDeactivating,
    setIsDeactivating,
    refreshLicense,
  }
}
