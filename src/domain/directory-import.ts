export type ImportRow = {
  name: string
  organization: string
  phone: string
  email: string
  address: string
  tags: string[]
  extra: string
}
function csv(text: string) {
  const rows: string[][] = []
  let row: string[] = [],
    value = '',
    quoted = false,
    closed = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch !== '"') value += ch
      else if (text[i + 1] === '"') {
        value += '"'
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (ch === ',' || ch === '\n' || ch === '\r') {
      row.push(value.trim())
      value = ''
      closed = false
      if (ch !== ',') {
        if (row.some(Boolean)) rows.push(row)
        row = []
        if (ch === '\r' && text[i + 1] === '\n') i++
      }
    } else if (ch === '"' && !value && !closed) quoted = true
    else if (closed || ch === '"') throw new Error('Unexpected quotation mark. Check the CSV file.')
    else value += ch
  }
  if (quoted) throw new Error('An unfinished quoted field was found.')
  row.push(value.trim())
  if (row.some(Boolean)) rows.push(row)
  return rows
}
function record(
  name: string,
  organization: string,
  phones: string[],
  emails: string[],
  addresses: string[],
  tags: string[],
  notes: string,
): ImportRow {
  const extra = [...phones.slice(1), ...emails.slice(1), ...addresses.slice(1), notes]
    .filter(Boolean)
    .join('\n')
  return {
    name: name || organization,
    organization,
    phone: phones[0] || '',
    email: emails[0] || '',
    address: addresses[0] || '',
    tags: [...new Set(tags.map((t) => t.trim()).filter(Boolean))],
    extra,
  }
}
function google(text: string) {
  const [raw, ...rows] = csv(text)
  const header = raw?.map((k) => k.toLowerCase().trim())
  if (
    !header?.some((k) =>
      /^(name|first name|last name|given name|family name|organization name|organization 1 - name)$/.test(
        k,
      ),
    )
  )
    throw new Error('Expected a Google Contacts CSV with name columns.')
  return rows.map((r, n) => {
    if (r.length !== header.length)
      throw new Error('Review the column count in record ' + (n + 2) + '.')
    const one = (...keys: string[]) => keys.map((k) => r[header.indexOf(k)]).find(Boolean) || ''
    const many = (re: RegExp) =>
      r
        .filter((cell, i) => cell && re.test(header[i]))
        .flatMap((s) => s.split(/\s*:::\s*/))
        .filter(Boolean)
    const name =
      one('name') ||
      [
        one('given name', 'first name'),
        one('additional name', 'middle name'),
        one('family name', 'last name'),
      ]
        .filter(Boolean)
        .join(' ')
    const formatted = many(/^address \d+ - formatted$|^address$/)
    if (!formatted.length)
      for (const prefix of header
        .filter((k) => /^address \d+ - street$/.test(k))
        .map((k) => k.split(' - ')[0])) {
        const address = ['street', 'extended address', 'city', 'region', 'postal code', 'country']
          .map((k) => one(prefix + ' - ' + k))
          .filter(Boolean)
          .join(', ')
        if (address) formatted.push(address)
      }
    return record(
      name,
      one('organization name', 'organization 1 - name', 'organization', 'company'),
      many(/^phone( \d+ - value)?$/),
      many(/^e-?mail( \d+ - value)?$/),
      formatted,
      many(/^(labels|group membership)$/).filter((t) => !t.startsWith('* ')),
      one('notes'),
    )
  })
}
function vcard(text: string) {
  const cards: ImportRow[] = []
  let fields: Record<string, string[]> | null = null
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (!line.trim()) continue
    if (/^BEGIN:VCARD$/i.test(line) && !fields) {
      fields = Object.create(null)
      continue
    }
    if (!fields) throw new Error('Invalid vCard file')
    const get = (key: string) => fields?.[key] || []
    if (/^END:VCARD$/i.test(line)) {
      const name = get('N')[0]?.split(';') || []
      cards.push(
        record(
          get('FN')[0] || [name[1], name[2], name[0]].filter(Boolean).join(' '),
          get('ORG')[0]?.split(';')[0] || '',
          get('TEL').map((s) => s.replace(/^tel:/i, '')),
          get('EMAIL'),
          get('ADR').map((a) => a.split(';').filter(Boolean).join(', ')),
          get('CATEGORIES').flatMap((c) => c.split(',')),
          get('NOTE').join('\n'),
        ),
      )
      fields = null
      continue
    }
    const split = line.indexOf(':')
    if (split < 1 || /ENCODING=(QUOTED-PRINTABLE|BASE64)/i.test(line.slice(0, split)))
      throw new Error('Use a UTF-8 text vCard or Google CSV.')
    const key = line.slice(0, split).split(';')[0].split('.').pop()!.toUpperCase()
    const value = line
      .slice(split + 1)
      .replace(/\\([nN,;\\])/g, (_, c: string) => (c.toLowerCase() === 'n' ? '\n' : c))
      .trim()
    if (value) (fields[key] ??= []).push(value)
  }
  if (fields) throw new Error('Incomplete vCard')
  return cards
}
export function parseDirectoryFile(input: string) {
  const text = input.replace(/^\uFEFF/, '').trim()
  const format = /^BEGIN:VCARD/i.test(text) ? 'vCard' : 'Google CSV'
  const rows = format === 'vCard' ? vcard(text) : google(text)
  if (!rows.length) throw new Error('No records found')
  const seen = new Set<string>()
  const status = rows.map((r) => {
    if (
      !r.name ||
      r.name.length > 250 ||
      r.organization.length > 250 ||
      r.address.length > 800 ||
      r.extra.length > 3000 ||
      r.phone.length > 80 ||
      r.email.length > 320 ||
      r.tags.length > 30 ||
      r.tags.some((t) => t.length > 60 || /[\x00-\x1f\x7f]/.test(t)) ||
      (r.email && !/^[^\s@<>?]+@[^\s@<>?]+$/.test(r.email))
    )
      return 'Check fields'
    const keys = [
      r.name.toLowerCase(),
      r.phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''),
      r.email.toLowerCase(),
    ]
      .map((v, i) => (v ? i + ':' + v : ''))
      .filter(Boolean)
    const duplicate = keys.some((k) => seen.has(k))
    keys.forEach((k) => seen.add(k))
    return duplicate ? 'Review' : 'Ready'
  })
  return { format, rows, status: status as string[] }
}
