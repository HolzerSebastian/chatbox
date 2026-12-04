import { describe, expect, it } from 'vitest'
import { createDefaultSettings } from './settings-defaults'
import { SettingsSchema } from './settings-schema'
import { DEFAULT_SMART_APPROVAL_POLICY, resolveSmartApprovalPolicy } from './smart-approval-policy'

describe('smart approval policy', () => {
  it('uses safe defaults for new, legacy and malformed settings', () => {
    expect(createDefaultSettings().smartApprovalPolicy).toEqual(DEFAULT_SMART_APPROVAL_POLICY)
    for (const value of [
      undefined,
      null,
      {},
      { autoResponseTimer: false },
      { autoResponseTimer: true, timeoutSeconds: 0, approveOnTimeout: true },
      { autoResponseTimer: true, timeoutSeconds: 1.5, approveOnTimeout: true },
      { autoResponseTimer: true, timeoutSeconds: 180, approveOnTimeout: 'false' },
    ]) {
      expect(resolveSmartApprovalPolicy(value)).toEqual(DEFAULT_SMART_APPROVAL_POLICY)
      expect(
        SettingsSchema.parse({ ...createDefaultSettings(), smartApprovalPolicy: value }).smartApprovalPolicy
      ).toEqual(DEFAULT_SMART_APPROVAL_POLICY)
    }
  })
  it('preserves explicitly configured indefinite waits and automatic one-time approval', () => {
    for (const policy of [
      { autoResponseTimer: false, timeoutSeconds: 180, approveOnTimeout: false },
      { autoResponseTimer: true, timeoutSeconds: 90, approveOnTimeout: true },
    ]) {
      expect(
        SettingsSchema.parse(JSON.parse(JSON.stringify({ ...createDefaultSettings(), smartApprovalPolicy: policy })))
          .smartApprovalPolicy
      ).toEqual(policy)
    }
  })
})
