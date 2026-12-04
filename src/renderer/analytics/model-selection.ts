type ModelSelectResult = 'success' | 'failed'
type UpgradeModelPosition = 'list_model' | 'upgrade_modal'

export function trackListModelClick(pageName: string, modelId?: string | null) {}

export function trackSelectModelClick(pageName: string, modelId: string, result: ModelSelectResult) {}

export function trackUpgradeModelClick(pageName: string, position: UpgradeModelPosition, modelId: string) {}

export function trackProTrialClaimClick(pageName: string, position: UpgradeModelPosition, modelId?: string | null) {}

export function trackProTrialUpgradeClick(pageName: string, modelId?: string | null) {}
