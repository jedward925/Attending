import { useState, type ReactNode } from 'react'
import { BookmarkPlus, ExternalLink, Plus, Search, Square } from 'lucide-react'
import type { Settings } from '../core/core.ts'
import type { Passage } from '../core/ai/tasks.ts'
import type { Level } from '../core/ai/topics.ts'
import type { Kind, Paper } from '../core/pubmed.ts'
import { sayCheck, type Check, type Outdated } from '../core/ai/current.ts'
import { Guidance, LeftOut, LessonCheck } from './guidance.tsx'
import { ai, api, attempt, go, refresh, toast, useData } from './api.ts'
import { Answer, Gate, hear, jobId, keep, Levels, Sources, store, useAi } from './ai.tsx'
import { ago, Dialog } from './ui.tsx'
import type { NoteDraft } from './noteform.tsx'

interface Lesson { job: string; title: string; topic: string; text: string; stage: string; sources: Passage[] | null; offline: string; check: Check | null; backed: Record<string, number>; outdated: Outdated[]; error: string; saved: number }
const NONE: Lesson = { job: '', title: '', topic: '', text: '', stage: '', sources: null, offline: '', check: null, backed: {}, outdated: [], error: '', saved: 0 }
const now = store<Lesson>(NONE)
hear(e => { const l = now.get(); if (!l.job || l.sources || !('job' in e) || e.job !== l.job) return; if (e.kind === 'text') now.set({ text: l.text + e.text }); if (e.kind === 'stage') now.set({ stage: e.text }) })
export async function teach(o: { topic: string; title?: string; pubmed: boolean; level: Level }) {
  const old = now.get()
  if (old.job && !old.sources) ai.cancel(old.job)
  const job = jobId('lesson')
  now.set({ ...NONE, job, topic: o.topic, title: o.title ?? o.topic, stage: 'Checking the newest guidelines' })
  try { const r = await ai.lesson(job, { topic: o.topic, pubmed: o.pubmed, level: o.level }); if (now.get().job === job) now.set({ ...r }) } catch (e) { if (now.get().job === job) now.set({ error: (e as Error).message, sources: [] }) }
}

export function LearnPage({ settings, change, onCard }: { settings: Settings; change: (s: Partial<Settings>) => void; onCard: (d: NoteDraft) => void }) {
  const s = useAi(), l = now.use()
  const [t, setT] = useState(''), [pubmed, setPubmed] = useState(true), [open, setOpen] = useState<number>()
  const [ideas] = useData(() => ai.ideas(), [])
  const [past] = useData(() => api.items({}), [])
  if (!s || !ideas) return null
  const start = (topic: string, title?: string, web = pubmed) => { if (topic.trim() && s.ready) { setT(''); teach({ topic: topic.trim(), title, pubmed: web, level: settings.level }) } }
  const save = async () => { if (l.saved) return l.saved; const id = await attempt(keep(l.title, l.text, l.sources ?? [], ['lesson', 'ai-answer'], l.check ? `${sayCheck(l.check, l.backed)} Points without a source number come from the model's general knowledge.` : '')); if (id) now.set({ saved: id }); return id }
  const lessons = past?.filter(i => i.tags.includes('lesson')).slice(0, 8) ?? []
  if (l.job) return (
    <div className="page-body ask"><div className="row apart"><button className="plain" onClick={() => { if (!l.sources) ai.cancel(l.job); now.set(NONE) }}>All topics</button>{!l.sources && <button onClick={() => ai.cancel(l.job)}><Square size={13} />Stop</button>}</div>
      <h1>{l.title}</h1>
      {l.offline && <p className="notice">{l.offline} No recent articles were added to this lesson.</p>}
      {l.sources && !l.sources.length && !l.error && <p className="notice">No sources were found, so this lesson comes from the model's general knowledge. Check it before you rely on it.</p>}
      {l.check && <LessonCheck check={l.check} backed={l.backed} />}
      {l.text && l.sources && !l.error && <p className="notice">Points with a number were checked against that source. Points without one come from the model's general knowledge and can be wrong, so look them up before you rely on them.</p>}
      {l.text ? <Answer text={l.text} onCite={n => { setOpen(undefined); setTimeout(() => { setOpen(n); document.getElementById(`p${n}`)?.scrollIntoView({ block: 'nearest' }) }) }} /> : !l.sources && <p className="quiet working">{l.stage}…</p>}
      {l.text && !l.sources && <p className="quiet working">{l.stage}…</p>}
      {l.outdated.length > 0 && <LeftOut list={l.outdated} what="point" />}
      {l.error && <div className="row"><p className="failed">{l.error}</p><button onClick={() => teach({ topic: l.topic, title: l.title, pubmed, level: settings.level })}>Try again</button></div>}
      {!!l.sources?.length && <><h2>Sources</h2><Sources list={l.sources} open={open} onCard={onCard} /></>}
      {l.sources && !l.error && <div className="row wrap"><button className="primary" onClick={async () => { const id = await save(); if (id) go('item/' + id) }}><BookmarkPlus size={15} />{l.saved ? 'Open in library' : 'Save to library'}</button><p className="quiet small">Once saved, you can draft cards from it.</p></div>}
    </div>
  )
  return (
    <div className="page-body ask"><h1>Learn</h1>
      <div className="askbox"><textarea autoFocus rows={2} aria-label="What do you want to learn?" placeholder="What do you want to learn?" value={t} onChange={e => setT(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); start(t) } }} />
        <div className="row apart wrap"><label className="inline"><input type="checkbox" checked={pubmed} onChange={e => setPubmed(e.target.checked)} />Also search PubMed for recent articles</label><button className="primary" disabled={!t.trim() || !s.ready} onClick={() => start(t)}>Teach me</button></div></div>
      <p className="quiet small">Every lesson checks PubMed for the newest official guidelines first. Only the name of the disease is sent for that.</p>
      <Gate settings={settings} change={change} />
      <Levels value={settings.level} onChange={level => change({ level })} />
      {ideas.weak.length > 0 && <><h2>Review what is slipping</h2><div className="chips">{ideas.weak.map(w => <button className="chip" key={w.id} disabled={!s.ready} onClick={() => start(`${w.name}: ${w.weak.map(c => c.text.slice(0, 110)).join('; ')}`, `Review: ${w.name.toLowerCase()}`, false)}>{w.name}</button>)}</div></>}
      {ideas.fresh.length > 0 && <><h2>Not in your library yet</h2><div className="chips">{ideas.fresh.map(x => <button className="chip" key={x} disabled={!s.ready} onClick={() => start(x)}>{x}</button>)}</div></>}
      {lessons.length > 0 && <><h2>Saved lessons</h2><div className="list">{lessons.map(i => <div className="entry-row" key={i.id}><button onClick={() => go('item/' + i.id)}><span><b>{i.title}</b></span><span className="side"><small>{ago(i.created)}</small></span></button></div>)}</div></>}
    </div>
  )
}

export const PaperRow = ({ p, children, about, leave }: { p: Paper; children: ReactNode; about?: ReactNode; leave?: () => void }) => { const [open, setOpen] = useState(false); return (
  <details onToggle={e => { if (e.currentTarget.open) setOpen(true) }}><summary><b>{p.title}</b><small>{about ?? <>{[p.authors.split(', ').slice(0, 1).join() + (p.authors.includes(',') ? ' et al.' : ''), p.journal, p.year].filter(Boolean).join(', ')}{p.pmcid ? '. Free full text' : ''}</>}</small></summary>
    {open && <Guidance title={p.title} pmid={p.pmid} year={p.year} leave={leave} />}
    {p.abstract.map((a, i) => <p key={i}>{a.label && <b>{a.label}. </b>}{a.text}</p>)}{!p.abstract.length && <p className="quiet">PubMed has no abstract for this one.</p>}
    {!p.pmcid && <p className="quiet small">The full text is not free on PubMed. Saving this keeps the abstract, and you add the PDF yourself.</p>}
    <div className="row">{children}<button onClick={() => ai.openPaper(p.pmid)}><ExternalLink size={14} />PubMed</button></div></details>
) }
const KINDS: [Kind, string][] = [['best', 'Reviews, guidelines and trials'], ['guideline', 'Guidelines only'], ['trial', 'Randomized trials only'], ['any', 'Everything']]
export function PaperSearch({ onClose }: { onClose: () => void }) {
  const [t, setT] = useState(''), [kind, setKind] = useState<Kind>('best'), [busy, setBusy] = useState(''), [list, setList] = useState<Paper[] | null>(null), [added, setAdded] = useState<Record<string, number>>({})
  const run = async (k = kind) => { if (!t.trim()) return; setBusy('search'); const r = await attempt(ai.papers(t, k)); if (r) setList(r); setBusy('') }
  const add = async (p: Paper) => { setBusy(p.pmid); const r = await attempt(ai.addPaper(p.pmid)); setBusy(''); if (!r) return; setAdded(a => ({ ...a, [p.pmid]: r.id })); refresh(); toast(r.existed ? 'Already in your library' : r.full ? 'Saved with its full text, ready to read offline' : 'Saved under Need the PDF. The full text is not free to download.') }
  return (
    <Dialog wide title="Find articles" onClose={onClose}>
      <form className="row" onSubmit={e => { e.preventDefault(); run() }}><input data-focus type="search" className="grow" aria-label="Search PubMed" placeholder="For example: SGLT2 inhibitors acute heart failure" value={t} onChange={e => setT(e.target.value)} /><select aria-label="Type of article" value={kind} onChange={e => { const k = e.target.value as Kind; setKind(k); run(k) }}>{KINDS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select><button className="primary" disabled={!!busy || !t.trim()}><Search size={15} />{busy === 'search' ? 'Searching…' : 'Search'}</button></form>
      {!list && <p className="quiet small">Results from NEJM, JAMA and The Lancet come first, then other journals on PubMed.</p>}
      {list && !list.length && <p className="quiet">Nothing matched. Try fewer words, or choose Everything.</p>}
      <div className="papers">{list?.map(p => <PaperRow key={p.pmid} p={p} leave={onClose}>{added[p.pmid] ? <button onClick={() => { onClose(); go('item/' + added[p.pmid]) }}>Open in library</button> : <button className="primary" disabled={!!busy} onClick={() => add(p)}><Plus size={15} />{busy === p.pmid ? 'Saving…' : 'Add to library'}</button>}</PaperRow>)}</div>
    </Dialog>
  )
}
