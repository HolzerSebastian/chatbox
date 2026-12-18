import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function getLogger(logId: string) {
  return disabledLogger
}

import { disabledLogger } from '@shared/utils/disabled-logger'
