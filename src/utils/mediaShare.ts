/**
 * Cross-device media handoff helpers for Outreach Runs & Campaign Studio.
 *
 * - Mobile (iOS / Android): fetches the R2 asset into a real File and invokes
 *   navigator.share({ files, text }) so Messages, WhatsApp, and Mail receive both
 *   the binary attachment AND the personalized caption.
 * - Desktop (Mac / Windows): converts images to PNG via canvas and copies the real
 *   image blob to the system clipboard so Cmd+V / Ctrl+V pastes directly into
 *   WhatsApp Web, Apple Messages, or Gmail.
 */

export async function fetchMediaAsFile(url: string, name: string, mime: string): Promise<File> {
  const res = await fetch(url, { credentials: 'include' })
  if (!res.ok) throw new Error(`Unable to fetch media (${res.status})`)
  const blob = await res.blob()
  const finalMime = blob.type || mime || 'application/octet-stream'
  return new File([blob], name || 'attachment', { type: finalMime })
}

export async function shareMediaWithText(input: {
  mediaUrl?: string | null
  mediaName?: string
  mediaMime?: string
  title?: string
  text: string
  linkUrl?: string | null
}): Promise<{ mode: 'shared_with_file' | 'shared_text_only' | 'copied_fallback' | 'cancelled'; message: string }> {
  const canUseShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  // 1. Try sharing real binary File + Text (works on iOS Safari, Android Chrome, macOS Safari)
  if (canUseShare && input.mediaUrl && typeof navigator.canShare === 'function') {
    try {
      const file = await fetchMediaAsFile(input.mediaUrl, input.mediaName || 'media', input.mediaMime || '')
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: input.title || undefined,
          text: input.text,
        })
        return { mode: 'shared_with_file', message: `Shared ${file.name} + message via device Share Sheet.` }
      }
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') {
        return { mode: 'cancelled', message: 'Share Sheet cancelled.' }
      }
      // Fall through to text/URL share if file sharing isn't supported on this browser
    }
  }

  // 2. Fallback to text + URL share sheet
  if (canUseShare) {
    try {
      await navigator.share({
        title: input.title || undefined,
        text: input.text,
        url: input.linkUrl || undefined,
      })
      return {
        mode: 'shared_text_only',
        message: 'Opened Share Sheet with message text (this browser does not allow attaching files directly; use Copy Image or a Public Media Card Link).',
      }
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') {
        return { mode: 'cancelled', message: 'Share Sheet cancelled.' }
      }
    }
  }

  // 3. Final clipboard fallback
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(input.text)
  }
  return {
    mode: 'copied_fallback',
    message: 'Copied message text to clipboard. Use Copy Image or Public Media Card Link for the attachment.',
  }
}

async function blobToPng(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob
  const bitmapUrl = URL.createObjectURL(blob)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Unable to decode image'))
      el.src = bitmapUrl
    })
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth || img.width
    canvas.height = img.naturalHeight || img.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.drawImage(img, 0, 0)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((out) => (out ? resolve(out) : reject(new Error('PNG conversion failed'))), 'image/png'),
    )
  } finally {
    URL.revokeObjectURL(bitmapUrl)
  }
}

export async function copyImageToClipboard(url: string): Promise<{ ok: boolean; message: string }> {
  if (typeof navigator === 'undefined' || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
    return { ok: false, message: 'Image clipboard copy is not supported in this browser. Use Download instead.' }
  }
  try {
    const res = await fetch(url, { credentials: 'include' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const rawBlob = await res.blob()
    const pngBlob = await blobToPng(rawBlob)
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
    return { ok: true, message: 'Image copied to clipboard — press Cmd+V / Ctrl+V inside WhatsApp, Messages, or Gmail.' }
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? `Could not copy image (${e.message}). Use Download instead.` : 'Could not copy image.',
    }
  }
}
