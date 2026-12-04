import { toast } from 'sonner'

type ErrorToastMessage = Parameters<typeof toast.error>[0]
type ErrorToastOptions = Parameters<typeof toast.error>[1]

/** Error text stays in the UI; displaying it never starts an online translation. */
export function toastError(message: ErrorToastMessage, options?: ErrorToastOptions): void {
  toast.error(message, options)
}
