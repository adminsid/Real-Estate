import { connectReferenceForms } from '../../../src/domain/connect-reference-forms'
import { fail } from './config'

export async function originalPdf(id: string, assets: (path: string) => Promise<Response>) {
  if (!connectReferenceForms.some(form=>form.id===id)) fail(404,'This document is unavailable.')
  const response=await assets('/connect/reference-docs/'+id+'.pdf')
  if(!response.ok)fail(503,'The reference PDF is unavailable. Open its original source link.')
  return new Response(response.body,{headers:{'Content-Type':'application/pdf','Content-Disposition':'inline; filename="'+id+'.pdf"'}})
}
