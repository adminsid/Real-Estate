import { describe, expect, it } from 'vitest'
import {
  confirmAction,
  subscribeConfirms,
  subscribeToasts,
  toast,
  type ToastMessage,
} from '../feedback'

describe('global workspace feedback helpers', () => {
  it('delivers toast messages to subscribers with sensible defaults', () => {
    const received: ToastMessage[] = []
    const unsub = subscribeToasts((item) => received.push(item))
    try {
      toast.success('Changes saved')
      toast.error('Network failed')
      expect(received).toHaveLength(2)
      expect(received[0]).toMatchObject({ tone: 'success', message: 'Changes saved' })
      expect(received[1]).toMatchObject({ tone: 'error', message: 'Network failed' })
      expect(received[1].durationMs).toBeGreaterThan(received[0].durationMs)
    } finally {
      unsub()
    }
  })

  it('resolves confirmAction via subscribed dialog and infers danger tone for delete copy', async () => {
    let seenTone = ''
    let seenLabel = ''
    const unsub = subscribeConfirms((req) => {
      seenTone = req.tone
      seenLabel = req.confirmLabel
      req.resolve(true)
    })
    try {
      const ok = await confirmAction('Delete this mailing list?')
      expect(ok).toBe(true)
      expect(seenTone).toBe('danger')
      expect(seenLabel).toBe('Delete')
    } finally {
      unsub()
    }
  })
})
