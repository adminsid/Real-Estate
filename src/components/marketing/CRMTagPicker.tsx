import { useId, useState } from 'react'
import { X } from 'lucide-react'
import { useCRMResource, useCRMSearch } from './useCRMResource'
import { sameTagName, type CRMTagPage } from './crm-organization'

export function CRMTagPicker({
  value,
  onChange,
  allowCreate = true,
  disabled = false,
}: {
  value: string[]
  onChange: (value: string[]) => void
  allowCreate?: boolean
  disabled?: boolean
}) {
  const id = useId(),
    [query, setQuery] = useState(''),
    [focused, setFocused] = useState(false)
  const search = useCRMSearch(query)
  const suggestions = useCRMResource<CRMTagPage>(
    focused ? `/api/contacts/tags?q=${encodeURIComponent(search)}` : null
  )
  const add = (name: string) => {
    const clean = name.trim().replace(/\s+/g, ' ')
    if (
      !clean ||
      clean.length > 60 ||
      value.length >= 30 ||
      value.some((v) => sameTagName(v, clean))
    )
      return
    if (!allowCreate && !suggestions.data?.tags.some((t) => sameTagName(t.name, clean))) return
    const canonical = suggestions.data?.tags.find((t) => sameTagName(t.name, clean))?.name || clean
    onChange([...value, canonical])
    setQuery('')
  }
  return (
    <div className="crm-tag-picker">
      <div className="crm-tag-chips" aria-label="Selected tags">
        {value.map((name) => (
          <button
            type="button"
            className="crm-tag-chip"
            key={name}
            disabled={disabled}
            onClick={() => onChange(value.filter((v) => v !== name))}
            aria-label={`Remove tag ${name}`}
          >
            {name}
            <X size={12} />
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          aria-label="Find or create a tag"
          className="crm-field"
          list={id}
          value={query}
          maxLength={60}
          disabled={disabled || value.length >= 30}
          placeholder={allowCreate ? 'Find or create a tag' : 'Find a tag'}
          onFocus={() => setFocused(true)}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              add(query)
            }
          }}
        />
        <datalist id={id}>
          {suggestions.data?.tags
            .filter((t) => !value.some((v) => sameTagName(v, t.name)))
            .map((t) => (
              <option key={t.id} value={t.name}>
                {t.contact_count} contacts
              </option>
            ))}
        </datalist>
        <button
          type="button"
          className="crm-button"
          disabled={disabled || !query.trim() || value.length >= 30}
          onClick={() => add(query)}
        >
          Add tag
        </button>
      </div>
      {suggestions.error && (
        <p role="alert" className="crm-error">
          {suggestions.error}
          <button type="button" className="underline ml-2" onClick={suggestions.refresh}>
            Retry
          </button>
        </p>
      )}
      {suggestions.data?.hasMore && <p className="crm-caption">Type to narrow the tag list.</p>}
    </div>
  )
}
export function CRMTagFormField({ initialTags }: { initialTags: string[] }) {
  const [tags, setTags] = useState(initialTags),
    [original] = useState(initialTags)
  return (
    <div>
      <span className="crm-field-label">Tags</span>
      <CRMTagPicker value={tags} onChange={setTags} />
      <input type="hidden" name="tags" value={JSON.stringify(tags)} />
      <input type="hidden" name="originalTags" value={JSON.stringify(original)} />
    </div>
  )
}
