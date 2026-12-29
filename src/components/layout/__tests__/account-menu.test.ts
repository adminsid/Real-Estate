import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { AccountMenu } from '../AccountMenu'

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      name: 'Siddhartha Lama',
      email: 'lama@primeamericany.com',
      role: 'admin',
      avatarUrl: null,
    },
    logout: vi.fn(),
  }),
}))

describe('AccountMenu (unified top-bar account trigger)', () => {
  it('renders an accessible account menu button with the user identity', () => {
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(AccountMenu)),
    )

    expect(html).toContain('aria-haspopup="menu"')
    expect(html).toContain('aria-label="Account menu for Siddhartha Lama"')
    expect(html).toContain('Siddhartha Lama')
  })
})
