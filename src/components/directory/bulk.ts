import { endpoint, type Book, type Transport } from './model'

export type Selection = { token: string; count: number }
type Output = { name: string; address: string; [key: string]: string }
type Result = {
  cursor?: string
  processed: number
  rows?: Output[]
  listId?: string
  eligible?: number
  promoted?: number
  skipped?: number
}
export const titles = {
  edit: 'Bulk edit fields',
  add: 'Add labels',
  remove: 'Remove labels',
  promote: 'Start CRM',
  archive: 'Archive',
  restore: 'Restore',
  assign: 'Reassign',
  list: 'Create mailing list',
  print: 'Mailing labels',
  export: 'Export CSV',
  trash: 'Move to Trash',
  recover: 'Recover from Trash',
  purge: 'Delete permanently',
  merge: 'Merge duplicates',
}
export type BulkAction = keyof typeof titles
const columns = ['name', 'organization', 'phone', 'email', 'address', 'labels', 'restricted']
export function csvRows(rows: Output[]) {
  return rows
    .map(
      (row) =>
        columns
          .map((k) => {
            const raw = String(row[k] || '')
            const safe = /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(raw) ? "'" + raw : raw
            return '"' + safe.replace(/"/g, '""') + '"'
          })
          .join(',') + '\r\n',
    )
    .join('')
}
export async function runBulk(
  api: Transport,
  book: Book,
  action: BulkAction,
  count: number,
  body: object,
  progress: (n: number) => void,
  stop: () => boolean,
) {
  let cursor: string | undefined,
    listId: string | undefined,
    n = 0,
    eligible = 0,
    promoted = 0,
    skipped = 0
  const labels = new Map<string, Output>()
  const parts: BlobPart[] = ['\ufeff' + columns.join(',') + '\r\n']
  do {
    const res: Result = await api<Result>(endpoint(book, '/batch/' + action), {
      ...body,
      cursor,
      listId,
    })
    if (!res.processed || (res.cursor && res.cursor === cursor))
      throw Error('The selection could not be processed. Refresh to review.')
    n += res.processed
    progress(n)
    cursor = res.cursor
    listId = res.listId
    eligible += res.eligible || 0
    promoted += res.promoted || 0
    skipped += res.skipped || 0
    if (action === 'export') parts.push(csvRows(res.rows || []))
    if (action === 'print')
      for (const r of res.rows || []) {
        const key = r.address.trim().toLowerCase().replace(/\s+/g, ' ')
        if (!labels.has(key)) labels.set(key, r)
      }
    if (cursor && stop()) throw Error('Stopped at your request.')
  } while (cursor && n < count)
  if (cursor || n !== count) throw Error('The selected set changed. Refresh to review.')
  return { listId, eligible, promoted, skipped, labels: [...labels.values()], parts }
}
export function downloadContacts(parts: BlobPart[]) {
  const url = URL.createObjectURL(new Blob(parts, { type: 'text/csv;charset=utf-8;' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'Prime-America-contacts.csv'
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}
