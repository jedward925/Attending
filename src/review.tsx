import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, FileDown, Layers, RefreshCw } from 'lucide-react'
import { PARTS, type Portion } from '../core/portions.ts'
import { SYSTEMS, systemName } from '../core/taxonomy.ts'
import { ai, api, attempt, go, native, refresh, toast, useData } from './api.ts'
import { ago, Html, KindIcon, plural } from './ui.tsx'

export function ReviewPage({ q }: { q: URLSearchParams }) {
  const topic = q.get('topic') ?? '', system = q.get('system') ?? ''
  const [t, setT] = useState(topic), [s, setS] = useState(system)
  const [pages] = useData(() => api.items({ kind: 'review' }), []), [topics] = useData(() => ai.topics(), [])
  useEffect(() => { setT(topic); setS(system) }, [topic, system])
  const start = (o: { topic?: string; system?: string }) => go('review?' + new URLSearchParams(Object.entries(o).filter(x => x[1]) as [string, string][]))
  if (topic || system) return <Build key={topic + '|' + system} topic={topic} system={system} />
  return (
    <div className="page-body"><h1>Review synthesis</h1>
      <p className="quiet">Pick a topic, an organ system, or both. The matching portions of your notes are sorted by theme, you choose which to keep, and they become one page. Your words are copied exactly and link back to the note they came from.</p>
      <form className="row wrap" onSubmit={e => { e.preventDefault(); start({ topic: t.trim(), system: s }) }}>
        <input autoFocus className="grow" aria-label="Topic" placeholder="For example: heart failure" list="known-topics" value={t} onChange={e => setT(e.target.value)} /><datalist id="known-topics">{topics?.known.map(x => <option key={x.topic} value={x.topic} />)}</datalist>
        <select aria-label="Organ system" value={s} onChange={e => setS(e.target.value)}><option value="">Any organ system</option>{SYSTEMS.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <button className="primary" disabled={!t.trim() && !s}><Layers size={15} />Gather my notes</button></form>
      {!!pages?.length && <h2>Your review pages</h2>}
      <div className="list">{pages?.map(i => <div className="entry-row" key={i.id}><button onClick={() => go('item/' + i.id)}><KindIcon kind="review" size={19} /><span><b>{i.title || 'Untitled'}</b><small>{i.excerpt}</small></span><span className="side"><small>{i.systems.map(systemName).join(', ')}</small><small>{ago(i.modified)}</small></span></button></div>)}</div>
      {pages && !pages.length && <p className="quiet">No review pages yet.</p>}
    </div>
  )
}

function Build({ topic, system }: { topic: string; system: string }) {
  const [list, , error] = useData(() => api.gather({ topic, system }), [])
  const [on, setOn] = useState<Record<string, boolean>>({}), [moved, setMoved] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false)
  const [title, setTitle] = useState(topic ? topic[0].toUpperCase() + topic.slice(1) + ' review' : systemName(system) + ' review')
  const has = (p: Portion) => on[p.id] ?? p.on, part = (p: Portion) => moved[p.id] ?? p.part
  const notes = useMemo(() => [...new Map(list?.map(p => [p.itemId, p]) ?? []).values()], [list])
  if (error) return <p className="empty">{error}</p>
  if (!list) return null
  const chosen = list.filter(has), words = chosen.reduce((n, p) => n + p.words, 0)
  const flip = (id: number) => { const l = list.filter(p => p.itemId === id), to = !l.some(has); setOn(o => ({ ...o, ...Object.fromEntries(l.map(p => [p.id, to])) })) }
  const make = async () => { setBusy(true); const id = await attempt(api.makeReview(title, chosen.map(p => ({ id: p.id, part: part(p) })))); setBusy(false); if (id) { refresh(); go('item/' + id); toast('Review page made') } }
  return (
    <div className="build"><div className="page-body">
      <button className="plain back" onClick={() => go('review')}><ArrowLeft size={16} />Review synthesis</button>
      <h1>{[topic && topic[0].toUpperCase() + topic.slice(1), system && systemName(system)].filter(Boolean).join(', ')}</h1>
      {!list.length ? <p className="quiet">None of your notes mention this yet. Try a broader word, or one you used in your notes.</p> : <>
        <p className="quiet">{plural(list.length, 'portion')} from {plural(notes.length, 'note')}. The closest matches are already ticked. Tick or untick a whole note here, or single portions below.</p>
        <div className="chips">{notes.map(n => { const l = list.filter(p => p.itemId === n.itemId), k = l.filter(has).length; return <button key={n.itemId} className={'chip' + (k ? ' on' : '')} aria-pressed={k > 0} onClick={() => flip(n.itemId)}><KindIcon kind={n.kind} size={13} />{n.title}<em>{k}/{l.length}</em></button> })}</div>
        {PARTS.map(name => { const l = list.filter(p => part(p) === name); return l.length > 0 && <section key={name} className="portions"><h2>{name}</h2>{l.map(p => (
          <div key={p.id} className={has(p) ? 'on' : ''}><input type="checkbox" aria-label={`Include ${p.heading || p.title}`} checked={has(p)} onChange={e => setOn(o => ({ ...o, [p.id]: e.target.checked }))} />
            <details><summary><b>{p.heading || p.title}</b><small>{[p.filled && 'Filled in from the paper', p.heading && p.title, ...p.path, p.words ? plural(p.words, 'word') : 'Image'].filter(Boolean).join(', ')}</small></summary>
              <Html html={p.html} /><div className="row wrap"><button onClick={() => go('item/' + p.itemId)}>Open note</button><label className="inline">Put under <select value={part(p)} onChange={e => setMoved(m => ({ ...m, [p.id]: e.target.value }))}>{PARTS.map(x => <option key={x}>{x}</option>)}</select></label></div></details></div>))}</section> })}</>}
    </div>
      {list.length > 0 && <footer className="buildbar"><input className="grow" aria-label="Name of the review page" value={title} onChange={e => setTitle(e.target.value)} /><span className="quiet small">{plural(chosen.length, 'portion')}, {plural(words, 'word')}</span><button className="primary" disabled={!chosen.length || busy} onClick={make}>Make review page</button></footer>}
    </div>
  )
}

export function ReviewState({ id, flush, reload }: { id: number; flush: () => Promise<void>; reload: () => void }) {
  const [list, again] = useData(() => api.reviewChanges(id), [id])
  if (!list?.length) return null
  const ready = list.filter(c => c.state === 'ready'), hand = list.filter(c => c.state === 'edited'), gone = list.filter(c => c.state === 'gone')
  const names = (l: typeof list) => [...new Set(l.map(c => [c.title, c.heading].filter(Boolean).join(': ')))].slice(0, 4).join('; ')
  const update = () => attempt(async () => { await flush(); const n = await api.updateReview(id); reload(); again(); toast(`Updated ${plural(n, 'portion')} from your notes`) })
  return (
    <div className="notice changes">
      {ready.length > 0 && <div className="row apart"><span>Your notes changed since this page was made: {names(ready)}.</span><button className="primary" onClick={update}><RefreshCw size={14} />Update</button></div>}
      {hand.length > 0 && <p>These changed in your notes, and you also edited them here, so they are left alone: {names(hand)}.</p>}
      {gone.length > 0 && <p>These are no longer in the note they came from. The copy here stays: {names(gone)}.</p>}
    </div>
  )
}
export const SavePdf = ({ title, flush }: { title: string; flush: () => Promise<void> }) => <button onClick={() => attempt(async () => { await flush(); if (await native.savePdf(title || 'Review')) toast('PDF saved') })}><FileDown size={15} />Save as PDF</button>
