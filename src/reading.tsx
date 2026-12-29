import { useEffect, useRef, useState } from 'react'
import { Check, ChevronRight, FileText, RotateCcw, Search, Square, X } from 'lucide-react'
import type { Pick, Suggestion } from '../core/ai/tasks.ts'
import { STUDIES, studyOf } from '../core/studies.ts'
import { TOP } from '../core/pubmed.ts'
import type { ItemSummary } from '../core/types.ts'
import { systemName } from '../core/taxonomy.ts'
import { ai, api, attempt, go, refresh, toast, useData } from './api.ts'
import { hear, jobId, store } from './ai.tsx'
import { PaperRow } from './learn.tsx'
import { KindIcon, plural, Seg } from './ui.tsx'
import { ByType } from './papers.tsx'
import { journalName } from '../core/where.ts'
import { OpenPaper, saidSaved } from './missing.tsx'

const finding = store({ job: '', done: 0, of: 1 })
hear(e => { if (e.kind === 'progress' && e.job === finding.get().job) { finding.set({ done: e.done, of: e.of }); refresh() } })
async function find() {
  const job = jobId('reading')
  finding.set({ job, done: 0, of: 1 })
  const r = await attempt(ai.findReading(job))
  finding.set({ job: '' }); refresh()
  if (r) toast(r.found ? `Found ${plural(r.found, 'article')}` : 'Nothing new this time. The next search moves on to other topics.')
}
export const swapTag = (tags: string[], from: string, to: string) => [...new Set([...tags.filter(t => t !== from), to])]

export function ReadingPage() {
  const [tab, setTab] = useState<'new' | 'to-read' | 'need' | 'read'>('new')
  const [list] = useData(() => ai.reading(), []), [items] = useData(() => api.items({}), []), f = finding.use()
  if (!list || !items) return null
  const need = items.filter(i => i.lacks && !i.tags.includes('read')), of = (t: string) => items.filter(i => i.tags.includes(t) && !(t === 'to-read' && i.lacks))
  const mine = tab === 'new' || tab === 'need' ? [] : of(tab)
  const move = (i: ItemSummary, from: string, to: string) => attempt(async () => { await api.saveItem({ id: i.id, tags: swapTag(i.tags, from, to) }); refresh(); toast(to === 'read' ? 'Marked as read' : 'Moved back to your reading list') })
  return (
    <div className="page-body"><div className="row apart head"><h1>Recommended reading</h1><Seg label="Show" value={tab} onChange={setTab} options={[['new', 'Suggested'], ['to-read', `To read${of('to-read').length ? ` (${of('to-read').length})` : ''}`], ['need', `Need the PDF${need.length ? ` (${need.length})` : ''}`], ['read', 'Read']]} /></div>
      {tab === 'new' ? <>
        <div className="row wrap">{f.job ? <><button onClick={() => ai.cancel(f.job)}><Square size={13} />Stop</button><progress value={f.done} max={f.of} aria-label="Finding articles" /><span className="quiet">Searching topic {Math.min(f.done + 1, f.of)} of {f.of}</span></> : <button className="primary" onClick={find}><Search size={15} />{list.length ? 'Find more articles' : 'Find articles'}</button>}</div>
        <p className="quiet small">Looks for guidelines, reviews and trials in NEJM, JAMA and The Lancet, and in other journals only when those three have nothing new on a topic. Only the names of topics are sent, never your notes. Each search covers the next few topics.</p>
        <Group title="Topics in your notes" list={list.filter(x => x.known)} />
        <Group title="Topics you have not studied yet" list={list.filter(x => !x.known)} />
      </> : tab === 'need' ? <>
        <p className="quiet">{need.length ? 'Only the abstract or the details of these are saved. Open one, sign in if the site asks, then click the Attending button in Chrome. It moves to To read when its PDF arrives.' : 'Every article you saved has its PDF or full text.'}</p>
        <div className="list">{need.map(i => <div className="entry-row" key={i.id}><button onClick={() => go('item/' + i.id)}><KindIcon kind={i.kind} size={19} /><span><b>{i.title || 'Untitled'}</b><small>{[journalName(i.source.journal), i.source.year].filter(Boolean).join(', ')}</small></span></button><OpenPaper source={i.source} title={i.title} /></div>)}</div>
      </> : <><ByType items={mine} row={i => <div className="entry-row" key={i.id}><button onClick={() => go('item/' + i.id)}><KindIcon kind={i.kind} size={19} /><span><b>{i.title || 'Untitled'}</b><small>{i.systems.map(systemName).join(', ')}{i.lacks ? ' Needs PDF' : <> <FileText size={12} /> {i.files > 0 ? 'PDF' : 'Full text'}</>}</small></span></button>{tab === 'to-read' ? <button className="mark" onClick={() => move(i, 'to-read', 'read')}><Check size={15} />Mark as read</button> : <button className="mark" onClick={() => move(i, 'read', 'to-read')}><RotateCcw size={14} />Read again</button>}</div>} />
        {!mine.length && <p className="quiet">{tab === 'to-read' ? 'Articles you can read in full wait here.' : 'Articles and cases you mark as read show up here.'}</p>}</>}
    </div>
  )
}

const home = store({ job: '', failed: '' })
hear(e => { if (e.kind === 'progress' && e.job === home.get().job) refresh() })
async function look() {
  const job = jobId('home')
  home.set({ job, failed: '' })
  try { await ai.findHome(job); home.set({ job: '' }) } catch (e) { home.set({ job: '', failed: e instanceof Error ? e.message : String(e) }) }
  refresh()
}

export function Recommended() {
  const [d] = useData(() => ai.homeReading(), []), s = home.use(), held = useRef<Record<string, string[]>>({})
  useEffect(() => { home.set({ failed: '' }) }, [])
  useEffect(() => { if (d?.due && !s.job && !s.failed) look() }, [d, s.job, s.failed])
  const { busy, save, drop } = usePicks()
  if (!d) return null
  const show = (key: 'known' | 'fresh') => {
    const kept = (held.current[key] ?? []).flatMap(id => d[key].find(x => x.paper.pmid === id) ?? [])
    const list = [...kept, ...d[key].filter(x => !kept.includes(x))].slice(0, 3)
    held.current[key] = list.map(x => x.paper.pmid)
    return list
  }
  const why = (x: Pick) => x.known ? <>From your notes on {x.topic}{x.slipping > 0 && <>. <em>You may be forgetting {plural(x.slipping, 'card')}</em></>}</> : x.itemId ? <>Your entry on {x.topic} is still empty</> : <>Not in your library yet: {x.topic}</>
  const about = (x: Pick) => { const t = studyOf({ title: x.paper.title, types: x.paper.types }); return <><ChevronRight size={16} /><span>{[journalName(x.paper.journal), x.paper.year, t && STUDIES[t].name].filter(Boolean).join(', ')}</span><span>{why(x)}</span></> }
  const side = (title: string, key: 'known' | 'fresh', none: string) => { const list = show(key); return (
    <section aria-label={title}><h3>{title}</h3>
      <div className="papers">{list.map(x => <PaperRow key={x.paper.pmid} p={x.paper} about={about(x)}><button className="primary" disabled={!!busy} onClick={() => save(x)}>{busy === x.paper.pmid ? 'Saving…' : 'Save to read'}</button><button onClick={() => drop(x)}><X size={14} />Not interested</button></PaperRow>)}</div>
      {!list.length && <p className="quiet">{s.job ? 'Looking in NEJM, JAMA and The Lancet…' : s.failed ? 'None saved from last time.' : none}</p>}</section>) }
  return <>
    <div className="row apart"><h2>Recommended reading</h2><button className="plain" onClick={() => go('reading')}>All reading</button></div>
    {s.failed && <div className="row"><p className="quiet small">{s.failed}</p><button onClick={look}>Try again</button></div>}
    {(!s.failed || d.known.length + d.fresh.length > 0) && <div className="recs">{side('Strengthen what you know', 'known', 'Nothing new on the topics in your notes today.')}{side('Fill in gaps', 'fresh', 'Nothing new on topics you have not studied today.')}</div>}
  </>
}

function usePicks() {
  const [busy, setBusy] = useState('')
  const save = async (x: Suggestion) => { setBusy(x.paper.pmid); const r = await attempt(ai.saveReading(x.paper.pmid)); setBusy(''); if (r) { refresh(); saidSaved(r) } }
  const drop = (x: Suggestion) => attempt(async () => { await ai.dismissReading(x.paper.pmid); refresh() })
  return { busy, save, drop }
}

function Group({ title, list }: { title: string; list: Suggestion[] }) {
  const { busy, save, drop } = usePicks()
  if (!list.length) return null
  const topics = [...new Set(list.map(x => x.topic))]
  return (
    <section className="reading"><h2>{title}</h2>{topics.map(t => { const l = list.filter(x => x.topic === t); return (
      <div key={t}><h3>{t}{l[0].system && <small>{systemName(l[0].system)}</small>}{!TOP.includes(l[0].paper.journal) && <small>Nothing new in NEJM, JAMA or The Lancet</small>}</h3><div className="papers">{l.map(x => <PaperRow key={x.paper.pmid} p={x.paper}><button className="primary" disabled={!!busy} onClick={() => save(x)}>{busy === x.paper.pmid ? 'Saving…' : 'Save to read'}</button><button onClick={() => drop(x)}><X size={14} />Not interested</button></PaperRow>)}</div></div>) })}</section>
  )
}
