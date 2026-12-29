import { useState } from 'react'
import { ChevronRight, Columns2, X } from 'lucide-react'
import type { Match } from '../core/near.ts'
import type { TreeNode } from '../core/types.ts'
import { kindOf, wordsOf } from '../core/taxonomy.ts'
import { ai, api, attempt, go, refresh, toast, useData } from './api.ts'
import { hear, jobId, store } from './ai.tsx'
import { Html, KindIcon, plural } from './ui.tsx'
import { Recap } from './papers.tsx'

export const filling = store<{ jobs: Record<number, { job: string; done: number; of: number }>; tried: number[] }>({ jobs: {}, tried: [] })
export const fillingAll = store({ job: '', done: 0, of: 0 })
hear(e => {
  if (e.kind === 'filled') refresh()
  if (e.kind !== 'progress') return
  if (e.job === fillingAll.get().job) fillingAll.set({ done: e.done, of: e.of })
  const hit = Object.entries(filling.get().jobs).find(x => x[1].job === e.job)
  if (hit) filling.set({ jobs: { ...filling.get().jobs, [hit[0]]: { job: e.job, done: e.done, of: e.of } } })
})
export async function startFill(id: number) {
  if (filling.get().jobs[id]) return
  const job = jobId('fill')
  filling.set({ jobs: { ...filling.get().jobs, [id]: { job, done: 0, of: 1 } }, tried: [...filling.get().tried, id] })
  try { await ai.fill(job, id) } catch (e) { if (!/^Stopped|already being filled/.test((e as Error).message)) attempt(Promise.reject(e)) }
  const { [id]: _, ...jobs } = filling.get().jobs
  filling.set({ jobs }); refresh()
}
export async function startFillAll() {
  if (fillingAll.get().job) return
  const job = jobId('fillall')
  fillingAll.set({ job, done: 0, of: 0 })
  try { const r = await ai.fillAll(job); toast(r.failed ? `Filled in ${plural(r.filled, 'entry', 'entries')}. Some could not be done: ${r.failed}` : `Filled in ${plural(r.filled, 'entry', 'entries')}`) } catch (e) { if (!/^Stopped/.test((e as Error).message)) attempt(Promise.reject(e)) }
  fillingAll.set({ job: '' }); refresh()
}

export const ANSWERS = ['differential', 'diagnosis-and-course', 'teaching-points']

const Tree = ({ tree }: { tree: TreeNode[] }) => <ul>{tree.map(n => <li key={n.id}>{n.text}{n.children.length > 0 && <Tree tree={n.children} />}</li>)}</ul>

export const because = (m: Match) => m.linked ? m.why : m.why ? `Both mention ${m.why}` : 'The same topic'

export function Peek({ id, onClose, onBeside }: { id: number; onClose: () => void; onBeside?: () => void }) {
  const [it] = useData(() => api.item(id), [id])
  const [show, setShow] = useState(false)
  if (!it) return null
  const covered = (k: string) => it.kind === 'case' && it.tags.includes('to-read') && !show && ANSWERS.includes(k)
  const parts = it.sections.filter(s => s.html && s.key !== 'fulltext'), hidden = parts.some(s => covered(s.key))
  const recap = it.tags.includes('read') ? it.fills.find(f => f.key === 'recap')?.lines ?? [] : []
  return (
    <section className="peek" aria-label={it.title || 'Untitled'}>
      <div className="row apart"><div className="kindline"><KindIcon kind={it.kind} size={15} />{kindOf(it.kind).name}</div><div className="row">{onBeside && ((it.kind !== 'article' && it.kind !== 'case') || it.files.length > 0 || wordsOf(it.sections)) && <button onClick={onBeside}><Columns2 size={14} />Side by side</button>}<button onClick={() => go('item/' + id)}>Open</button><button className="icon" aria-label="Close" title="Close" onClick={onClose}><X size={17} /></button></div></div>
      <h2>{it.title || 'Untitled'}</h2>
      {recap.length > 0 && <div className="recap"><h3>In short</h3><Recap id={id} lines={recap} file={it.files.length > 0} /></div>}
      {it.tree.length > 0 && <div className="html"><Tree tree={it.tree} /></div>}
      {parts.filter(s => !covered(s.key)).map(s => <div key={s.key}>{it.sections.length > 1 && <h3>{s.label}</h3>}<Html html={s.html} /></div>)}
      {hidden && <button onClick={() => setShow(true)}>Show the differential and diagnosis</button>}
      {!parts.length && !it.tree.length && <p className="quiet">{it.files.length ? 'Its sections are not filled in yet. Open it to read the PDF.' : 'Nothing is written here yet.'}</p>}
    </section>
  )
}

export function Matches({ title, list, onPick }: { title: string; list: Match[]; onPick: (id: number) => void }) {
  if (!list.length) return null
  return <section><h3>{title}</h3>{list.map(m => <button key={m.id} onClick={() => onPick(m.id)}><KindIcon kind={m.kind} size={16} /><span><b>{m.title}</b><small>{because(m)}{m.unread && ' · to read'}</small></span><ChevronRight size={15} /></button>)}</section>
}
