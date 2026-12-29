import { portalPath } from './portal-path'
import { useState } from 'react'
import { ExternalLink, FileText } from 'lucide-react'
import { connectReferenceForms as forms } from '../domain/connect-reference-forms'

// Original, unmodified source PDFs. This catalog does not claim brokerage approval.
export function Documents() {
  const [selected,setSelected]=useState<typeof forms[number]>(forms[0])
  return <div className="page-stack"><div className="page-heading"><h1>Documents</h1><p>Read the original reference forms and discuss the next step with your agent.</p></div>
    <section className="panel"><div className="document-choices" aria-label="Reference forms">{forms.map(form=><button type="button" className="btn secondary" aria-pressed={selected.id===form.id} key={form.id} onClick={()=>setSelected(form)}><FileText size={16}/>{form.title}</button>)}</div>
    <div className="document-view-heading"><div><h2>{selected.title}</h2><p className="muted">Original New York State Department of State PDF · Reference copy</p></div><a className="btn secondary" href={selected.source} target="_blank" rel="noopener noreferrer">Open original <ExternalLink size={15}/></a></div>
    <iframe className="document-pdf-viewer" key={selected.id} title={selected.title+' PDF viewer'} src={portalPath('/connect/api/documents/'+selected.id+'/original')} />
    <p className="muted">If your browser does not display the PDF, use Open original. Your agent will confirm which forms apply and provide any client-specific documents.</p></section></div>
}
