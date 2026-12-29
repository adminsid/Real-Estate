import { describe, expect, it } from 'vitest'
import { hrDirectoryQuery } from '../hr-directory'
describe('HR directory filtering and pagination', () => {
  it('uses the same tenant, team and search conditions for rows and total', () => {
    const result = hrDirectoryQuery(
      new URL(
        'https://test/api/hr/users?team=1&q=Alex&role=salesperson&access=disabled&page=3&limit=20&sort=name'
      ),
      'tenant-a'
    )
    expect(result.params).toEqual(['tenant-a', '%Alex%', '%Alex%', '%Alex%', 'salesperson', 0])
    expect(result.rows).toContain("u.role IN ('salesperson','broker','assistant')")
    expect(
      result.rows.slice(result.rows.indexOf(' WHERE '), result.rows.indexOf(' ORDER BY '))
    ).toBe(result.count.slice(result.count.indexOf(' WHERE ')))
    expect(result.offset).toBe(40)
    expect(result.rows).toContain('ORDER BY u.name COLLATE NOCASE, u.id LIMIT ? OFFSET ?')
  })
  it('keeps workflow filters tenant scoped and independent of account access', () => {
    const result = hrDirectoryQuery(
      new URL('https://test/api/hr/users?workflow=offboarding&stage=in_progress'),
      'tenant-a'
    )
    expect(result.rows).toContain('w.tenant_id=u.tenant_id AND w.user_id=u.id')
    expect(result.params).toEqual(['tenant-a', 'offboarding'])
    expect(result.rows).toContain('w.started_at IS NOT NULL')
    expect(result.rows).not.toContain('u.is_active =')
  })
  it('handles invalid and excessive pagination values', () => {
    expect(hrDirectoryQuery(new URL('https://test/?page=-1&limit=NaN'), 't')).toMatchObject({
      page: 1,
      limit: 50,
      offset: 0,
    })
    expect(hrDirectoryQuery(new URL('https://test/?page=wat&limit=999'), 't')).toMatchObject({
      page: 1,
      limit: 100,
    })
  })
  it('treats SQL-like search text as bound values', () => {
    const result = hrDirectoryQuery(new URL('https://test/?q=%27%20OR%201=1--&role=admin%27'), 't')
    expect(result.rows).not.toContain('1=1')
    expect(result.rows).not.toContain('u.role =')
    expect(result.params[1]).toBe("%' OR 1=1--%")
  })
})
