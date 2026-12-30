import { describe, expect, it, vi } from 'vitest'
import { originalPdf } from '../connect/documents'

describe('Original reference PDFs', () => {
  it('serves a verified PDF inline without changing its bytes', async () => {
    const fetcher=vi.fn(async()=>new Response('%PDF-fixture-only',{headers:{'Content-Type':'application/pdf'}}))
    const response=await originalPdf('agency-sales',fetcher)
    expect(response.headers.get('Content-Disposition')).toBe('inline; filename="agency-sales.pdf"')
    expect(await response.text()).toBe('%PDF-fixture-only')
  })
  it('rejects unknown IDs and missing packaged originals',async()=>{
    const never=vi.fn()
    await expect(originalPdf('private-client-file',never)).rejects.toBeDefined()
    expect(never).not.toHaveBeenCalled()
    await expect(originalPdf('agency-sales',async()=>new Response(null,{status:404}))).rejects.toBeDefined()
  })
})
