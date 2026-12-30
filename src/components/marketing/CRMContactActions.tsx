import { CRMDialog } from './CRMDialog'
import type { Contact } from './crm-types'

export function CRMContactActions({
  contact,
  onClose,
  onAction,
  showOpen = true,
}: {
  contact: Contact
  onClose: () => void
  showOpen?: boolean
  onAction: (
    action: 'open' | 'edit' | 'log' | 'schedule' | 'complete' | 'convert' | 'archive' | 'delete'
  ) => void
}) {
  const actions = [
    ...(showOpen ? [{ id: 'open', label: 'Open contact' }] : []),
    { id: 'log', label: 'Log contact' },
    { id: 'schedule', label: 'Schedule follow-up' },
    ...(contact.next_follow_up_date ? [{ id: 'complete', label: 'Complete follow-up' }] : []),
    { id: 'edit', label: 'Edit contact' },
    ...(!contact.has_linked_deal && contact.source !== 'deal_outline'
      ? [{ id: 'convert', label: 'Create or link a deal' }]
      : []),
    { id: 'archive', label: contact.is_archived ? 'Restore contact' : 'Archive contact' },
    { id: 'delete', label: 'Delete contact' },
  ] as const
  return (
    <CRMDialog title={`Actions for ${contact.first_name} ${contact.last_name}`} onClose={onClose}>
      <div className="crm-stack">
        {actions.map((action) => (
          <button
            key={action.id}
            type="button"
            className={`crm-button justify-start ${action.id === 'delete' ? 'text-red-700' : ''}`}
            onClick={() => onAction(action.id as Parameters<typeof onAction>[0])}
          >
            {action.label}
          </button>
        ))}
      </div>
    </CRMDialog>
  )
}
