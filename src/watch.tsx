import { useEffect, useState } from 'react'
import { ChevronRight, ExternalLink, RotateCw, TriangleAlert } from 'lucide-react'
import type { WatchRow } from '../core/ai/tasks.ts'
import { ai, attempt, go, refresh, toast, useData } from './api.ts'
import { jobId, store } from './ai.tsx'
import { plural } from './ui.tsx'

const state = store({ job: '', failed: '', done: 0 })
async function look() {
  const job = jobId('watch')
  state.set({ job, failed: '' })
  try { await ai.findWatch(job); state.set({ job: '', done: Date.now() }) } catch (e) { state.set({ job: '', failed: e instanceof Error ? e.message : String(e) }) }
  refresh()
}
const on = (ms: number) => new Date(ms).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
const when = (d: string) => { const [y, m, day] = d.split('-').map(Number); return new Date(y, (m || 1) - 1, day || 1).toLocaleDateString('en-US', { month: 'long', ...(day && { day: 'numeric' }), year: 'numeric' }) }
export const shortTitle = (t: string) => t.replace(/:\s+(an? (updated )?(clinical practice )?(report|guideline) (of|from) the|on behalf of|developed by|report of the)\b.*$/i, '')

function Row({ g }: { g: WatchRow }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false)
  const save = async () => { setBusy(true); const r = await attempt(ai.saveReading(g.pmid)); setBusy(false); if (r) { refresh(); toast(r.full ? 'Saved with its full text' : 'Saved with its abstract', { label: 'Open', run: () => go('item/' + r.id) }) } }
  return (
    <details onToggle={e => { if (e.currentTarget.open) setOpen(true) }}>
      <summary><b title={g.title}>{shortTitle(g.title)}</b><ChevronRight size={16} />
        <span>{g.fresh && <em className="new">New</em>}{[g.org.split(', ').slice(0, 4).join('/'), when(g.date)].join(', ')}</span>
        {g.concern && <span className="warn"><TriangleAlert size={13} />{g.concern.withdrawn ? 'Retracted' : 'The journal has posted a notice of concern'}</span>}
        {g.mine.length > 0 && <span>You have {plural(g.mine.length, 'entry', 'entries')} on {g.topic}</span>}</summary>
      {open && <>
        {g.concern && <p className="notice">{g.concern.withdrawn ? `The journal retracted this guideline on ${when(g.concern.date)}. Do not rely on it.` : `The journal posted a notice of concern about this guideline on ${when(g.concern.date)}. Read the notice before you rely on it.`} <button className="plain" onClick={() => ai.openPaper(g.concern!.pmid)}>Read the notice</button></p>}
        <Summary pmid={g.pmid} />
        {g.mine.length > 0 && <p className="small">In your library: {g.mine.slice(0, 5).map((m, i) => <span key={m.id}>{i > 0 && ', '}<button className="plain" onClick={() => go('item/' + m.id)}>{m.title || 'Untitled'}</button></span>)}. Check {g.mine.length > 1 ? 'them' : 'it'} against this guideline.</p>}
        {g.more.length > 0 && <p className="small">Published with it: {g.more.map((m, i) => <span key={m.pmid}>{i > 0 && ', '}<button className="plain" onClick={() => ai.openPaper(m.pmid)}>{m.title}</button></span>)}</p>}
        <div className="row wrap">{g.changes && <button className="primary" onClick={() => ai.openPaper(g.changes!.pmid)}><ExternalLink size={14} />What changed</button>}{g.saved ? <button onClick={() => go('item/' + g.saved)}>Open in library</button> : <button disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save to read'}</button>}{g.site && <button onClick={() => ai.openYearly(g.org)}><ExternalLink size={14} />{g.org} website</button>}{g.changes?.pmid !== g.pmid && <button onClick={() => ai.openPaper(g.pmid)}><ExternalLink size={14} />PubMed</button>}</div></>}
    </details>
  )
}
function Summary({ pmid }: { pmid: string }) {
  const [p, again, error] = useData(() => ai.paper(pmid), [pmid])
  if (error) return <p className="quiet small">{error} <button className="plain" onClick={again}>Try again</button></p>
  if (!p) return <p className="quiet small">Loading the summary…</p>
  return p.abstract.length ? <>{p.abstract.map((a, i) => <p key={i}>{a.label && <b>{a.label}. </b>}{a.text}</p>)}</> : <p className="quiet">PubMed has no summary for this one.</p>
}

export function GuidelineWatch() {
  const [d, again] = useData(() => ai.watch(), []), s = state.use(), [all, setAll] = useState(false), [other, setOther] = useState(false)
  useEffect(() => { state.set({ failed: '' }); const t = setInterval(again, 1800000); return () => clearInterval(t) }, [again])
  useEffect(() => { if (d?.due && !s.job && !s.failed && Date.now() - s.done > 60000) look() }, [d, s.job, s.failed, s.done])
  if (!d) return null
  const main = d.list.filter(g => g.core), rest = d.list.filter(g => !g.core), fresh = main.filter(g => g.fresh).length
  return (
    <section className="watch" aria-label="Guideline watch">
      <div className="row apart"><h2>Guideline watch</h2>{main.length > 5 && <button className="plain" onClick={() => { setAll(!all); setOther(false) }}>{all ? 'Show fewer' : `Show all ${main.length}`}</button>}</div>
      <p className="quiet small">{s.job ? 'Checking PubMed for new guidelines…' : d.checked ? <>{fresh ? `${fresh} new` : 'Nothing new'} since {on(d.since)}. Checked {on(d.checked)}, and again every Monday. It can miss a guideline. <button className="plain" onClick={look}><RotateCw size={12} />Check now</button></> : !s.failed && 'Checks every Monday for new official guidelines.'}</p>
      {s.failed && <div className="row"><p className="failed small">{s.failed}{d.checked > 0 && ' The list below is from the last check.'}</p><button onClick={look}>Try again</button></div>}
      <div className="papers">{(all ? main : main.slice(0, 5)).map(g => <Row key={g.pmid} g={g} />)}</div>
      {all && rest.length > 0 && <button className="plain" onClick={() => setOther(!other)}>{other ? 'Hide' : 'Show'} {plural(rest.length, 'guideline')} on cancer, children, pregnancy and other fields</button>}
      {all && other && <div className="papers">{rest.map(g => <Row key={g.pmid} g={g} />)}</div>}
    </section>
  )
}
