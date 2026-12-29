import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(import.meta.dirname, '../..')
const read = (relPath: string) => readFileSync(resolve(ROOT, relPath), 'utf8')

const REQUIRED_TOKENS = [
  '--ws-font-sans',
  '--ws-canvas',
  '--ws-surface',
  '--ws-surface-subtle',
  '--ws-surface-muted',
  '--ws-surface-hover',
  '--ws-ink-strong',
  '--ws-ink',
  '--ws-ink-secondary',
  '--ws-ink-subtle',
  '--ws-ink-muted',
  '--ws-border',
  '--ws-border-subtle',
  '--ws-border-input',
  '--ws-primary',
  '--ws-primary-hover',
  '--ws-primary-foreground',
  '--ws-link',
  '--ws-ring',
  '--ws-success',
  '--ws-success-soft',
  '--ws-warning',
  '--ws-warning-soft',
  '--ws-danger',
  '--ws-danger-soft',
  '--ws-radius-xs',
  '--ws-radius-sm',
  '--ws-radius-md',
  '--ws-radius-lg',
  '--ws-control-min-h',
  '--ws-focus-outline',
]

describe('workspace design tokens contract', () => {
  it('defines all canonical --ws-* tokens in src/styles/tokens.css and imports them in src/index.css', () => {
    const tokensCss = read('src/styles/tokens.css')
    const indexCss = read('src/index.css')

    expect(indexCss).toContain("@import './styles/tokens.css';")
    for (const token of REQUIRED_TOKENS) {
      expect(tokensCss, `Missing token ${token}`).toContain(`${token}:`)
    }
  })

  it('wires workspace module stylesheets to shared --ws-* tokens', () => {
    const stylesheets = [
      'src/components/dashboard/dashboard.css',
      'src/components/inventory/listings.css',
      'src/components/layout/notifications.css',
      'src/components/marketing/crm.css',
      'src/components/directory/directory.css',
      'src/components/system/app-refresh.css',
      'src/pages/hr/hr.css',
      'src/pages/next/next.css',
      'src/pages/operations/operations.css',
      'src/pages/settings/client-access.css',
    ]

    for (const file of stylesheets) {
      expect(read(file), `${file} should reference --ws-* tokens`).toContain('var(--ws-')
    }
  })
})
