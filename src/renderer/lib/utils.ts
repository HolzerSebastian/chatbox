import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

// Re-export from shared layer for backward compatibility
export { parseJsonOrEmpty } from '../../shared/utils/json_utils'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function getLogger(logId: string) {
  return disabledLogger
}

import { disabledLogger } from '@shared/utils/disabled-logger'
