import { useNavigate } from 'react-router-dom'
import { Layout } from '../layout/Layout'
import { useAuth } from '../../context/AuthContext'
import { apiFetch } from '../../utils/api'
import { Directory } from './Directory'
import type { Transport } from './model'
const api: Transport = (path, body) =>
  apiFetch(path, body ? { method: 'POST', body: JSON.stringify(body) } : { cache: 'no-store' })
export default function DirectoryPage() {
  const { user, can } = useAuth()
  const navigate = useNavigate()
  const admin = user?.role === 'admin'
  return (
    <Layout title="Address book">
      {user?.directoryEnabled && (admin || can('crm', 'read')) ? (
        <Directory
          key={user.id}
          api={api}
          actor={{
            name: user.name,
            role: user.role,
            delete: admin || can('crm', 'delete'),
            write: admin || can('crm', 'write'),
            export: admin || can('crm', 'export'),
          }}
          initialId={new URLSearchParams(location.search).get('contact') || ''}
          openImport={new URLSearchParams(location.search).has('import')}
          onStartOutreach={({ book, selectionToken, cardIds, count }) => {
            const params = new URLSearchParams({ sourceBook: book, count: String(count) })
            if (selectionToken) params.set('selectionToken', selectionToken)
            else if (cardIds?.length) params.set('cardIds', cardIds.join(','))
            navigate(`/marketing/campaigns?${params.toString()}`)
          }}
        />
      ) : (
        <p>Sign in directly with an account that has CRM access in this workspace.</p>
      )}
    </Layout>
  )
}
