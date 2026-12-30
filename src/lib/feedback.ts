export type ToastTone = 'info' | 'success' | 'warning' | 'error'

export interface ToastMessage {
  id: string
  tone: ToastTone
  title?: string
  message: string
  durationMs: number
}

export interface ConfirmOptions {
  title?: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'primary' | 'danger'
}

export interface ConfirmRequest extends Required<Omit<ConfirmOptions, 'tone'>> {
  id: string
  tone: 'primary' | 'danger'
  resolve: (confirmed: boolean) => void
}

type ToastListener = (toast: ToastMessage) => void
type ConfirmListener = (request: ConfirmRequest) => void

const toastListeners = new Set<ToastListener>()
const confirmListeners = new Set<ConfirmListener>()

let nextId = 1
function createId(prefix: string): string {
  nextId += 1
  return `${prefix}-${Date.now()}-${nextId}`
}

export function subscribeToasts(listener: ToastListener): () => void {
  toastListeners.add(listener)
  return () => {
    toastListeners.delete(listener)
  }
}

export function subscribeConfirms(listener: ConfirmListener): () => void {
  confirmListeners.add(listener)
  return () => {
    confirmListeners.delete(listener)
  }
}

function emitToast(
  tone: ToastTone,
  message: string,
  options?: { title?: string; durationMs?: number },
): string {
  const clean = String(message || '').trim()
  if (!clean) return ''
  const item: ToastMessage = {
    id: createId('toast'),
    tone,
    title: options?.title,
    message: clean,
    durationMs: options?.durationMs ?? (tone === 'error' ? 5500 : 3800),
  }
  toastListeners.forEach((listener) => listener(item))
  return item.id
}

export const toast = {
  info: (message: string, options?: { title?: string; durationMs?: number }) =>
    emitToast('info', message, options),
  success: (message: string, options?: { title?: string; durationMs?: number }) =>
    emitToast('success', message, options),
  warning: (message: string, options?: { title?: string; durationMs?: number }) =>
    emitToast('warning', message, options),
  error: (message: string, options?: { title?: string; durationMs?: number }) =>
    emitToast('error', message, options),
}

export function confirmAction(input: string | ConfirmOptions): Promise<boolean> {
  const opts: ConfirmOptions = typeof input === 'string' ? { message: input } : input
  const lower = opts.message.toLowerCase()
  const inferredDanger =
    lower.includes('delete') ||
    lower.includes('remove') ||
    lower.includes('permanently') ||
    lower.includes('revoke')

  if (confirmListeners.size === 0) {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      return Promise.resolve(window.confirm(opts.message))
    }
    return Promise.resolve(false)
  }

  return new Promise<boolean>((resolve) => {
    const req: ConfirmRequest = {
      id: createId('confirm'),
      title: opts.title || (inferredDanger ? 'Confirm deletion' : 'Please confirm'),
      message: opts.message,
      confirmLabel: opts.confirmLabel || (inferredDanger ? 'Delete' : 'Confirm'),
      cancelLabel: opts.cancelLabel || 'Cancel',
      tone: opts.tone || (inferredDanger ? 'danger' : 'primary'),
      resolve,
    }
    const first = confirmListeners.values().next().value
    if (first) first(req)
    else resolve(false)
  })
}
