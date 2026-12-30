import React from 'react'
import { Lock } from 'lucide-react'
import type { KbAccessTier } from '@/domain/kb'

export type ResolvedWikiLinkMap = Record<
  string,
  { slug: string; title: string; space: string; accessTier: KbAccessTier } | null
>

interface KbMarkdownRendererProps {
  markdown: string
  resolvedLinks?: ResolvedWikiLinkMap
  onNavigateSlug?: (slug: string) => void
}

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim().toLowerCase()
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('#')
  )
}

function stripSimpleHtml(html: string): string {
  return html
    .replace(/<a[^>]*data-page-name="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, target, label) => {
      const cleanLabel = label.replace(/<[^>]+>/g, '').trim()
      return cleanLabel && cleanLabel !== target ? `[[${target}|${cleanLabel}]]` : `[[${target}]]`
    })
    .replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, '**$1**')
    .replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, '**$1**')
    .replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, '*$1*')
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .trim()
}

/** Parse simple HTML tables authored by legacy Cabinet AI editor into React table nodes (no innerHTML). */
function parseHtmlTable(tableHtml: string): { headers: string[]; rows: string[][] } | null {
  const rowMatches = Array.from(tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi))
  if (rowMatches.length === 0) return null
  const parsedRows: Array<{ cells: string[]; isHeader: boolean }> = []
  for (const rm of rowMatches) {
    const inner = rm[1]
    const thMatches = Array.from(inner.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi))
    const tdMatches = Array.from(inner.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi))
    if (thMatches.length > 0 && tdMatches.length === 0) {
      parsedRows.push({ cells: thMatches.map((c) => stripSimpleHtml(c[1])), isHeader: true })
    } else if (tdMatches.length > 0) {
      parsedRows.push({ cells: tdMatches.map((c) => stripSimpleHtml(c[1])), isHeader: false })
    }
  }
  if (parsedRows.length === 0) return null
  const headers = parsedRows[0].isHeader ? parsedRows[0].cells : []
  const rows = parsedRows.slice(headers.length ? 1 : 0).map((r) => r.cells)
  return { headers, rows }
}

/** Render inline Markdown tokens: [[wiki-links]], [links](url), **bold**, *italic*, `code`, ~~strike~~. */
function renderInline(
  text: string,
  resolvedLinks: ResolvedWikiLinkMap,
  onNavigateSlug?: (slug: string) => void,
): React.ReactNode[] {
  // Normalize legacy Cabinet <a data-page-name="..."> tags inside paragraphs into [[wiki-links]]
  const normalized = text.includes('<a ')
    ? text.replace(/<a[^>]*data-page-name="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, target, label) => {
        const cleanLabel = label.replace(/<[^>]+>/g, '').trim()
        return cleanLabel && cleanLabel !== target ? `[[${target}|${cleanLabel}]]` : `[[${target}]]`
      })
    : text

  const nodes: React.ReactNode[] = []
  const tokenRe =
    /(\[\[([^\]|#\n]+)(?:#[^\]|\n]+)?(?:\|([^\]\n]+))?\]\]|`([^`\n]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|~~([^~]+)~~|\*([^*\n]+)\*|(https?:\/\/[^\s<>()]+))/g

  let lastIdx = 0
  let match: RegExpExecArray | null
  let keyCounter = 0

  while ((match = tokenRe.exec(normalized)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(normalized.slice(lastIdx, match.index))
    }
    const key = `tok-${keyCounter++}`

    if (match[2]) {
      // Wiki-link [[target|alias]]
      const rawTarget = match[2].trim().replace(/\\+$/, '').replace(/\.md$/i, '').replace(/^\/+/, '')
      const alias = match[3]?.trim()
      const resolved = resolvedLinks[rawTarget]

      if (resolved && onNavigateSlug) {
        nodes.push(
          <button
            key={key}
            type="button"
            onClick={() => onNavigateSlug(resolved.slug)}
            className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-ws-link font-medium underline decoration-ws-link/40 underline-offset-2 hover:bg-ws-primary-soft hover:decoration-ws-link transition-colors"
            title={`Open ${resolved.title} (${resolved.space})`}
          >
            {alias || resolved.title}
          </button>,
        )
      } else if (rawTarget in resolvedLinks && resolved === null) {
        // Out-of-tier or unresolved target: never expose restricted target path/existence
        nodes.push(
          <span
            key={key}
            className="inline-flex items-center gap-1 rounded bg-ws-subtle px-1.5 py-0.5 text-xs text-ws-ink-muted"
            title="Restricted or unavailable document"
          >
            <Lock className="h-3 w-3 opacity-60" />
            {alias || rawTarget.split('/').pop()?.replace(/-/g, ' ') || 'Internal reference'}
          </span>,
        )
      } else {
        nodes.push(
          <span key={key} className="rounded bg-ws-subtle px-1 py-0.5 text-xs font-mono text-ws-ink-subtle">
            {alias || rawTarget}
          </span>,
        )
      }
    } else if (match[4]) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-ws-muted px-1.5 py-0.5 font-mono text-[0.85em] text-ws-ink-strong border border-ws-border-subtle"
        >
          {match[4]}
        </code>,
      )
    } else if (match[5] && match[6]) {
      const label = match[5]
      const href = match[6]
      if (isSafeUrl(href)) {
        const external = href.startsWith('http://') || href.startsWith('https://')
        nodes.push(
          <a
            key={key}
            href={href}
            target={external ? '_blank' : undefined}
            rel={external ? 'noopener noreferrer' : undefined}
            className="text-ws-link underline underline-offset-2 hover:opacity-80"
          >
            {label}
          </a>,
        )
      } else {
        nodes.push(<span key={key}>{label}</span>)
      }
    } else if (match[7]) {
      nodes.push(
        <strong key={key} className="font-semibold text-ws-ink-strong">
          {renderInline(match[7], resolvedLinks, onNavigateSlug)}
        </strong>,
      )
    } else if (match[8]) {
      nodes.push(
        <del key={key} className="text-ws-ink-muted">
          {match[8]}
        </del>,
      )
    } else if (match[9]) {
      nodes.push(
        <em key={key} className="italic">
          {match[9]}
        </em>,
      )
    } else if (match[10]) {
      const url = match[10].replace(/[.,;!?]+$/, '')
      const trailing = match[10].slice(url.length)
      nodes.push(
        <React.Fragment key={key}>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-ws-link underline underline-offset-2 break-all hover:opacity-80"
          >
            {url}
          </a>
          {trailing}
        </React.Fragment>,
      )
    }

    lastIdx = tokenRe.lastIndex
  }

  if (lastIdx < normalized.length) {
    nodes.push(normalized.slice(lastIdx))
  }
  return nodes
}

function isPipeTableRow(line: string): boolean {
  const t = line.trim()
  return t.startsWith('|') && t.includes('|', 1)
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(line)
}

function splitPipeRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim())
}

export function KbMarkdownRenderer({
  markdown,
  resolvedLinks = {},
  onNavigateSlug,
}: KbMarkdownRendererProps) {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n')
  const blocks: React.ReactNode[] = []
  let i = 0
  let blockKey = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      i++ // skip closing ```
      blocks.push(
        <div key={`b-${blockKey++}`} className="my-4 overflow-hidden rounded-ws-md border border-ws-border bg-ws-subtle">
          {lang && (
            <div className="border-b border-ws-border-subtle px-3 py-1 text-[11px] font-mono uppercase tracking-wide text-ws-ink-muted">
              {lang}
            </div>
          )}
          <pre className="overflow-x-auto p-3.5 text-xs leading-relaxed font-mono text-ws-ink">
            <code>{codeLines.join('\n')}</code>
          </pre>
        </div>,
      )
      continue
    }

    // Legacy Cabinet AI inline HTML table
    if (trimmed.toLowerCase().startsWith('<table')) {
      const htmlLines: string[] = [line]
      while (i < lines.length && !lines[i].toLowerCase().includes('</table>')) {
        i++
        if (i < lines.length) htmlLines.push(lines[i])
      }
      i++
      const parsed = parseHtmlTable(htmlLines.join('\n'))
      if (parsed) {
        blocks.push(
          <div key={`b-${blockKey++}`} className="my-4 overflow-x-auto rounded-ws-md border border-ws-border">
            <table className="w-full border-collapse text-left text-sm">
              {parsed.headers.length > 0 && (
                <thead className="bg-ws-subtle text-xs font-semibold uppercase tracking-wide text-ws-ink-subtle">
                  <tr>
                    {parsed.headers.map((h, idx) => (
                      <th key={idx} className="border-b border-ws-border px-3 py-2">
                        {renderInline(h, resolvedLinks, onNavigateSlug)}
                      </th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody className="divide-y divide-ws-border-subtle">
                {parsed.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-ws-hover/50">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 align-top text-ws-ink">
                        {renderInline(cell, resolvedLinks, onNavigateSlug)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        )
        continue
      }
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`b-${blockKey++}`} className="my-5 border-ws-border" />)
      i++
      continue
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const content = headingMatch[2].replace(/\\([.*_-])/g, '$1')
      const cls =
        level === 1
          ? 'mt-1 mb-3 text-2xl font-bold tracking-tight text-ws-ink-strong'
          : level === 2
            ? 'mt-6 mb-2.5 border-b border-ws-border-subtle pb-1.5 text-lg font-bold text-ws-ink-strong'
            : level === 3
              ? 'mt-5 mb-2 text-base font-semibold text-ws-ink-strong'
              : 'mt-4 mb-1.5 text-sm font-semibold text-ws-ink-strong'
      const Tag = (`h${level}` as 'h1' | 'h2' | 'h3' | 'h4')
      blocks.push(
        <Tag key={`b-${blockKey++}`} className={cls}>
          {renderInline(content, resolvedLinks, onNavigateSlug)}
        </Tag>,
      )
      i++
      continue
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''))
        i++
      }
      blocks.push(
        <blockquote
          key={`b-${blockKey++}`}
          className="my-3.5 rounded-r-ws-sm border-l-4 border-ws-primary bg-ws-subtle/70 px-4 py-2.5 text-sm text-ws-ink-secondary"
        >
          {quoteLines.map((ql, idx) => (
            <p key={idx} className={idx > 0 ? 'mt-1.5' : ''}>
              {renderInline(ql, resolvedLinks, onNavigateSlug)}
            </p>
          ))}
        </blockquote>,
      )
      continue
    }

    // GFM Pipe Table
    if (isPipeTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitPipeRow(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && isPipeTableRow(lines[i])) {
        rows.push(splitPipeRow(lines[i]))
        i++
      }
      blocks.push(
        <div key={`b-${blockKey++}`} className="my-4 overflow-x-auto rounded-ws-md border border-ws-border">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-ws-subtle text-xs font-semibold uppercase tracking-wide text-ws-ink-subtle">
              <tr>
                {headers.map((h, idx) => (
                  <th key={idx} className="border-b border-ws-border px-3 py-2">
                    {renderInline(h, resolvedLinks, onNavigateSlug)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-ws-border-subtle">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-ws-hover/50">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 align-top text-ws-ink">
                      {renderInline(row[cIdx] || '', resolvedLinks, onNavigateSlug)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    // Unordered list (including checklists)
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: Array<{ text: string; checked?: boolean }> = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const rawItem = lines[i].replace(/^\s*[-*+]\s+/, '').trim()
        const checkMatch = rawItem.match(/^\[(x|X| )\]\s+(.*)$/)
        if (checkMatch) {
          items.push({ text: checkMatch[2], checked: checkMatch[1].toLowerCase() === 'x' })
        } else {
          items.push({ text: rawItem })
        }
        i++
      }
      blocks.push(
        <ul key={`b-${blockKey++}`} className="my-3 space-y-1.5 pl-5 list-disc text-sm leading-relaxed text-ws-ink">
          {items.map((item, idx) => (
            <li key={idx} className={item.checked !== undefined ? 'list-none -ml-5 flex items-start gap-2' : ''}>
              {item.checked !== undefined && (
                <input
                  type="checkbox"
                  checked={item.checked}
                  readOnly
                  className="mt-1 h-3.5 w-3.5 rounded border-ws-border-input accent-ws-primary"
                />
              )}
              <span>{renderInline(item.text, resolvedLinks, onNavigateSlug)}</span>
            </li>
          ))}
        </ul>,
      )
      continue
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, '').trim())
        i++
      }
      blocks.push(
        <ol key={`b-${blockKey++}`} className="my-3 space-y-1.5 pl-5 list-decimal text-sm leading-relaxed text-ws-ink">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, resolvedLinks, onNavigateSlug)}</li>
          ))}
        </ol>,
      )
      continue
    }

    // Regular paragraph (coalesce consecutive non-special lines)
    const paraLines: string[] = [trimmed]
    i++
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('>') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().toLowerCase().startsWith('<table') &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !isPipeTableRow(lines[i]) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim())
      i++
    }
    blocks.push(
      <p key={`b-${blockKey++}`} className="my-2.5 text-sm leading-relaxed text-ws-ink">
        {renderInline(paraLines.join(' '), resolvedLinks, onNavigateSlug)}
      </p>,
    )
  }

  return <div className="kb-markdown max-w-none">{blocks}</div>
}
