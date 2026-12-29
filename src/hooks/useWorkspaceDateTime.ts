import { useContext, useMemo } from 'react'
import { AuthContext } from '@/context/AuthContext'
import { workspaceDateTime } from '@/utils/workspace-date-time'

export function useWorkspaceDateTime() {
  const branding = useContext(AuthContext)?.branding
  const dateFormat = branding?.dateFormat
  const timeFormat = branding?.timeFormat
  return useMemo(() => workspaceDateTime(dateFormat, timeFormat), [dateFormat, timeFormat])
}
