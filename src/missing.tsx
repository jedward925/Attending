import { ExternalLink, FileText, FileWarning, Plus } from 'lucide-react'
import type { Item, Source } from '../core/types.ts'
import { placeOf } from '../core/where.ts'
import { go, toast } from './api.ts'

export const OpenPaper = ({ source, title, main }: { source: Source; title: string; main?: boolean }) => { const at = placeOf(source, title); return <a className={'button mark' + (main ? ' primary' : '')} href={at.url} target="_blank" rel="noreferrer" title={at.url}><ExternalLink size={14} /><span>Open at {at.name}</span></a> }

export function Missing({ it, onAdd }: { it: Item; onAdd: () => void }) {
  const abstract = it.sections.some(s => s.key === 'abstract' && s.html)
  return (
    <aside className="banner" aria-label="Article not attached">
      <h3><FileWarning size={16} />The article is not attached</h3>
      <p>{abstract ? 'Only its abstract is saved here.' : 'Only its details are saved here.'} Open it, sign in if the site asks, then click the Attending button in Chrome. The PDF is added to this page.</p>
      <p className="quiet small">If the button cannot get the PDF, open the PDF itself in Chrome and click the button there, or download it and add it here.</p>
      <div className="row wrap"><OpenPaper source={it.source} title={it.title} main /><button onClick={onAdd}><Plus size={14} />Add a PDF from this Mac</button></div>
    </aside>
  )
}
export const Attached = ({ pdf }: { pdf: boolean }) => <span className="attached"><FileText size={14} />{pdf ? 'PDF attached' : 'Full text saved, no PDF'}</span>
export const saidSaved = (r: { id: number; full: boolean; existed: boolean }) => toast(r.existed ? 'Already in your library' : r.full ? 'Saved with its full text' : 'Saved under Need the PDF', { label: 'Open', run: () => go('item/' + r.id) })
