import { useState } from 'react'
import { parseDirectoryFile } from '../../domain/directory-import'
import { books, endpoint, message, type Book, type Transport } from './model'

export function ImportCards({
  book,
  api,
  done,
  loading,
  onBusy,
  preview,
}: {
  book: Book
  api: Transport
  done: () => void
  loading: boolean
  onBusy: (b: boolean) => void
  preview: boolean
}) {
  const [file, setFile] = useState<ReturnType<typeof parseDirectoryFile>>()
  const [error, setError] = useState(''),
    [progress, setProgress] = useState(''),
    [selected, setSelected] = useState<Set<number>>(new Set()),
    [offset, page] = useState(0)
  async function run(source: File | string | undefined) {
    if (!source && !file) return
    setError('')
    onBusy(true)
    setProgress(source ? 'Checking file…' : 'Importing…')
    let added = 0
    try {
      if (source) {
        setFile(undefined)
        page(0)
        if (typeof source !== 'string' && source.size > 5 * 1024 * 1024)
          throw new Error('Use a file up to 5 MB. Split larger exports first.')
      }
      const parsed = source
        ? parseDirectoryFile(typeof source === 'string' ? source : await source.text())
        : file!
      const ids = parsed.rows
        .map((_, i) => i)
        .filter((i) => parsed.status[i] === 'Ready' && (source || selected.has(i)))
      for (let i = 0; i < ids.length; i += 15) {
        const chunk = ids.slice(i, i + 15)
        setProgress(
          (source ? 'Checking ' : 'Importing ') +
            Math.min(i + 15, ids.length) +
            ' of ' +
            ids.length,
        )
        const result = await api<string[]>(endpoint(book, source ? '/check' : '/import'), {
          rows: chunk.map((k) => {
            const { name, email, phone } = parsed.rows[k]
            return source ? { name, email, phone } : parsed.rows[k]
          }),
          format: parsed.format,
        })
        result.forEach((state, k) => {
          if (!source && state === 'Ready') {
            parsed.status[chunk[k]] = 'Added'
            added++
          } else parsed.status[chunk[k]] = state
        })
      }
      setFile({ ...parsed })
      setSelected(new Set())
      setProgress(
        source
          ? 'Review matches and select only records that belong in this book.'
          : added + ' added. Possible matches were skipped.',
      )
      if (!source) done()
    } catch (e) {
      setProgress('')
      setError(
        (source
          ? ''
          : added + ' confirmed before interruption. Recheck the file before retrying. ') +
          message(e),
      )
      if (!source) {
        done()
        setFile(undefined)
      }
    } finally {
      onBusy(false)
    }
  }
  const ready = file?.status.flatMap((s, i) => (s === 'Ready' ? [i] : [])) || []
  return (
    <div className="ab-stack">
      <p>
        Destination <strong>{books[book]}</strong>.{' '}
        {book === 'private'
          ? 'Only you can view these cards.'
          : 'Prime America retains these records, including after reassignment.'}{' '}
        No leads are created.
      </p>
      <p>
        Use a Google Contacts CSV or UTF-8 vCard up to 5 MB. Checking sends names, primary emails
        and numbers to Workspace to compare with this book. Secondary details and notes go into
        Additional details. Photos and custom fields are omitted.
      </p>
      {preview ? (
        <button
          disabled={loading}
          onClick={() =>
            void run(
              'First Name,Last Name,Phone 1 - Value,Labels\nTaylor,Demo,2025550191,Open house\nTaylor,Demo,2025550191,Other\nKai,Example,2025550192,Queens',
            )
          }
        >
          Check sample CSV
        </button>
      ) : (
        <input
          aria-label="Choose CSV or vCard"
          type="file"
          accept=".csv,.vcf,.vcard"
          disabled={loading}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void run(f)
            e.target.value = ''
          }}
        />
      )}
      <p role="status">{progress}</p>
      {error && <p role="alert">{error}</p>}
      {file && (
        <>
          <strong>
            {file.rows.length} records · {ready.length} ready ·{' '}
            {file.status.filter((s) => s === 'Review' || s === 'Check fields').length} to review
          </strong>
          <small>
            Review means a possible match. Check fields means missing or invalid data. Neither will
            be imported.
          </small>
          <div>
            <button disabled={loading} onClick={() => setSelected(new Set(ready))}>
              Select all ready
            </button>{' '}
            <button disabled={loading} onClick={() => setSelected(new Set())}>
              Clear
            </button>
          </div>
          <div className="ab-review">
            {file.rows.slice(offset, offset + 50).map((row, k) => {
              const i = k + offset
              return (
                <label key={i}>
                  <input
                    type="checkbox"
                    disabled={loading || file.status[i] !== 'Ready'}
                    checked={selected.has(i)}
                    onChange={() => {
                      const next = new Set(selected)
                      if (next.has(i)) next.delete(i)
                      else next.add(i)
                      setSelected(next)
                    }}
                  />
                  <span>
                    <strong>{row.name || 'Missing name'}</strong> · {file.status[i]}
                    <small>
                      {[row.phone, row.email, row.address, row.organization, ...row.tags, row.extra]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                </label>
              )
            })}
          </div>
          {file.rows.length > 50 && (
            <div>
              <button disabled={!offset} onClick={() => page(offset - 50)}>
                Previous 50
              </button>{' '}
              <button disabled={offset + 50 >= file.rows.length} onClick={() => page(offset + 50)}>
                Next 50
              </button>
            </div>
          )}
          <button
            className="ab-primary"
            disabled={loading || !selected.size}
            onClick={() => void run(undefined)}
          >
            Import {selected.size} into {books[book]}
          </button>
        </>
      )}
    </div>
  )
}
