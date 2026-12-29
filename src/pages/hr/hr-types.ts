import type { CareerTier, DosStatus, WorkerClassification } from '@/domain/hr-org'

export interface HRUser {
  id: string
  name: string
  email: string
  role: string
  title?: string
  phone?: string
  avatar_url?: string
  license_number?: string
  license_state?: string
  license_expiration_date?: string
  is_active: number
  email_verified: number
  last_login_at: string | null
  created_at: string
  // ADR 032 Phase 1 extended profile fields returned by enhanced /api/hr/users
  hr_office_id?: string | null
  hr_office_name?: string | null
  hr_team_id?: string | null
  hr_team_name?: string | null
  hr_worker_classification?: WorkerClassification | null
  hr_career_tier?: CareerTier | null
  hr_role_kb_slug?: string | null
  hr_dos_status?: DosStatus | null
  hr_dos_license_type?: string | null
  hr_dos_last_synced_at?: string | null
  hr_sop_revision_ack?: string | null
  hr_sop_acknowledged_at?: string | null
  hr_w9_status?: 'missing' | 'on_file' | 'verified' | null
  hr_ica_status?: 'missing' | 'signed' | null
  hr_media_release_status?: 'missing' | 'signed' | null
  hr_onboarding_status?: 'not_started' | 'in_progress' | 'complete' | null
  hr_onboarding_started_at?: string | null
  hr_offboarding_status?: 'not_started' | 'in_progress' | 'complete' | null
  hr_training_year_completed?: number | null
  hr_training_hours_ytd?: number | null
  hr_last_coaching_at?: string | null
  hr_next_coaching_due?: string | null
  hr_profile_revision?: number | null
}

export interface HRAgentForm {
  name: string
  email: string
  phone: string
  title: string
  role: string
  licenseNumber: string
  licenseState: string
  licenseExpirationDate: string
}

export const agentProfileForm = (user: HRUser): HRAgentForm => ({
  name: user.name || '', email: user.email.startsWith('unclaimed_') ? '' : user.email,
  phone: user.phone || '', title: user.title || '', role: user.role,
  licenseNumber: user.license_number || '', licenseState: user.license_state || 'NY', licenseExpirationDate: user.license_expiration_date || '',
})
