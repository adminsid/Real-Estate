export interface AppRelease {
  id: string
  builtAt: string
}
export function appRelease(value: unknown): AppRelease | null {
  const row = value as Partial<AppRelease> | null
  return row &&
    typeof row.id === 'string' &&
    /^[a-zA-Z0-9_-]{1,100}$/.test(row.id) &&
    typeof row.builtAt === 'string' &&
    Number.isFinite(Date.parse(row.builtAt))
    ? { id: row.id, builtAt: row.builtAt }
    : null
}
