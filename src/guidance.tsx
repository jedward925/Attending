import { useState } from 'react'
import { BellRing, ExternalLink, Plus, TriangleAlert } from 'lucide-react'
import type { Guideline } from '../core/guidelines.ts'
import { ai, attempt, go, refresh, toast, useData } from './api.ts'

const when = (d: string) => { const [y, m, day] = d.split('-').map(Number); return m && day ? new Date(y, m - 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : String(y || '') }
export function Guidance({ title, pmid = '', year = '', leave }: { title: string; pmid?: string; year?: string; leave?: () => void }) {
  const [g, again, error] = useData(() => ai.guidance({ title, pmid, year }), [title, pmid, year])
  const [busy, setBusy] = useState(''), [saved, setSaved] = useState<Record<string, number>>({})
  const add = async (x: Guideline) => { setBusy(x.pmid); const r = await attempt(ai.addPaper(x.pmid)); setBusy(''); if (!r) return; setSaved(s => ({ ...s, [x.pmid]: r.id })); refresh(); toast(r.existed ? 'Already in your library' : r.full ? 'Saved with its full text' : 'Saved to your library. The full text is not free to download.') }
  if (error && !g) return <p className="checked quiet small">Could not check for newer guidelines. {error} <button className="plain" onClick={again}>Try again</button></p>
  if (!g) return <p className="checked quiet small">Checking for newer guidelines…</p>
  if (g.state === 'topic') return <p className="checked quiet small">Not checked for newer guidelines, because the topic was not recognized from the title.</p>
  if (g.state === 'date') return <p className="checked quiet small">Add the year this was published to check for newer guidelines on {g.topic}.</p>
  if (g.state === 'none') return <p className="checked quiet small">No newer guideline on {g.topic} was found on PubMed on {new Date(g.checked).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}. This check can miss one.</p>
  const part = g.list.every(x => x.part)
  return (
    <aside className="banner" aria-label="Newer guidance">
      <h3><BellRing size={16} />{part ? `Newer guidance on part of this topic: ${g.topic}` : `Newer guidance on ${g.topic}`}</h3>
      <p>This article is from {when(g.since)}. The guidance below came out later. Where the two differ on definitions, diagnosis or treatment, the newer guidance usually takes priority.</p>
      <ul>{g.list.map(x => <li key={x.pmid || x.url}>
        <div><b title={x.title}>{x.title.replace(/:\s+(a (report|guideline) (of|from) the|on behalf of|developed by)\b.*$/i, '')}</b><small>{[x.org.split(', ').join('/'), when(x.date), x.part && 'Covers part of the topic'].filter(Boolean).join('. ')}</small>{x.concern && <small className="warn"><TriangleAlert size={13} />{x.concern.withdrawn ? 'Retracted' : 'The journal has posted a notice of concern'}. <button className="plain" onClick={() => ai.openPaper(x.concern!.pmid)}>Read the notice</button></small>}</div>
        <div className="row">{x.pmid ? <button onClick={() => ai.openPaper(x.pmid)}><ExternalLink size={14} />PubMed</button> : <button onClick={() => ai.openYearly(x.org)}><ExternalLink size={14} />Website</button>}
          {x.pmid && (saved[x.pmid] ? <button onClick={() => { leave?.(); go('item/' + saved[x.pmid]) }}>Open the guideline</button> : <button disabled={!!busy} onClick={() => add(x)}><Plus size={14} />{busy === x.pmid ? 'Saving…' : 'Save this guideline'}</button>)}</div>
      </li>)}</ul>
    </aside>
  )
}
