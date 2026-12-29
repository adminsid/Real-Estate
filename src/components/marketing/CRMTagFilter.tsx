import { useState } from 'react'
import { Tag, X } from 'lucide-react'
import { useCRMResource, useCRMSearch } from './useCRMResource'
import type { CRMTagPage } from './crm-organization'

export function CRMTagFilter({
  params,
  onChange,
}: {
  params: URLSearchParams
  onChange: (values: Record<string, string>) => void
}) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState('')
  const search = useCRMSearch(query),
    ids = (params.get('tags') || '').split(',').filter(Boolean),
    mode = params.get('tag_mode') || 'any'
  const selected = useCRMResource<CRMTagPage>(
    ids.length ? `/api/contacts/tags?ids=${encodeURIComponent(ids.join(','))}` : null
  )
  const options = useCRMResource<CRMTagPage>(
    open ? `/api/contacts/tags?q=${encodeURIComponent(search)}` : null
  )
  return (
    <>
      <details
        className="crm-menu"
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary className="crm-button">
          <Tag size={14} />
          Tags
          {ids.length ? ` · ${ids.length}` : mode === 'none' ? ' · Untagged' : ''}
        </summary>
        <div className="crm-menu-content crm-tag-menu">
          <label className="crm-stack !gap-2">
            <span className="crm-field-label">Match</span>
            <select
              className="crm-field"
              aria-label="Tag match"
              value={mode}
              onChange={(event) =>
                onChange({
                  tag_mode: event.target.value,
                  tags: event.target.value === 'none' ? '' : ids.join(','),
                })
              }
            >
              <option value="any">Any selected tag</option>
              <option value="all">All selected tags</option>
              <option value="none">Untagged contacts</option>
            </select>
          </label>
          {mode !== 'none' && (
            <>
              <input
                className="crm-field mt-3"
                aria-label="Search tags"
                placeholder="Search tags"
                value={query}
                maxLength={60}
                onChange={(event) => setQuery(event.target.value)}
              />
              <div className="crm-tag-options" aria-label="Available tags">
                {options.data?.tags.map((tag) => (
                  <label key={tag.id}>
                    <input
                      type="checkbox"
                      aria-label={`Filter by tag ${tag.name}`}
                      checked={ids.includes(tag.id)}
                      disabled={!ids.includes(tag.id) && ids.length >= 20}
                      onChange={(event) =>
                        onChange({
                          tags: (event.target.checked
                            ? [...ids, tag.id]
                            : ids.filter((id) => id !== tag.id)
                          ).join(','),
                        })
                      }
                    />
                    <span>{tag.name}</span>
                    <small>{tag.contact_count}</small>
                  </label>
                ))}
                {options.loading && (
                  <p role="status" className="crm-caption">
                    Finding tags…
                  </p>
                )}
                {options.error && (
                  <p role="alert" className="crm-error">
                    {options.error}
                  </p>
                )}
                {!options.loading && options.data?.tags.length === 0 && (
                  <p className="crm-caption">No matching tags.</p>
                )}
                {options.data?.hasMore && (
                  <p className="crm-caption">Type to narrow the tag list.</p>
                )}
              </div>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              onChange({ tags: '', tag_mode: '' })
              setOpen(false)
            }}
          >
            Clear tag filter
          </button>
        </div>
      </details>
      {(ids.length > 0 || mode === 'none') && (
        <div className="crm-active-tags" aria-label="Active tag filters">
          {mode === 'none' ? (
            <button
              type="button"
              className="crm-tag-chip"
              onClick={() => onChange({ tag_mode: '' })}
            >
              Untagged
              <X size={12} />
            </button>
          ) : (
            <>
              <span className="crm-caption">{mode === 'all' ? 'All:' : 'Any:'}</span>
              {ids.map((id) => (
                <button
                  type="button"
                  className="crm-tag-chip"
                  key={id}
                  onClick={() => onChange({ tags: ids.filter((v) => v !== id).join(',') })}
                >
                  {selected.data?.tags.find((tag) => tag.id === id)?.name || 'Unavailable tag'}
                  <X size={12} />
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </>
  )
}
