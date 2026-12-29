import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, Plus } from 'lucide-react'
import type { Match } from '../core/near.ts'
import { kindOf, withParts } from '../core/taxonomy.ts'
import type { Item, ItemKind, ItemPatch, ItemSummary, TreeNode } from '../core/types.ts'
import { api, attempt, pending, refresh, useData } from './api.ts'
import { because } from './beside.tsx'
import { RichText } from './editor.tsx'
import { TreeEditor } from './tree.tsx'
import { KindIcon } from './ui.tsx'

export type Patch = Omit<ItemPatch, 'id' | 'sections'>
export type Saving = 'saved' | 'saving' | 'failed'
const lay = (it: Item, { parts, ...p }: Patch): Item => ({ ...it, ...p, sections: parts ? withParts(it.sections, parts) : it.sections })

export function useEntry(id: number) {
  const [loaded, reload, error] = useData(() => api.item(id), [id])
  const [it, setIt] = useState<Item | null>(null), [state, setState] = useState<Saving>('saved')
  const patch = useRef<Patch>({}), timer = useRef(0)
  useEffect(() => { if (loaded) setIt(x => x?.id === id ? lay(loaded, patch.current) : loaded) }, [loaded])
  const flush = async () => {
    clearTimeout(timer.current)
    const p = patch.current
    if (!Object.keys(p).length) return
    patch.current = {}
    try { await api.saveItem({ id, ...p }); setState('saved') } catch (e) { patch.current = { ...p, ...patch.current, ...(p.parts ? { parts: { ...p.parts, ...patch.current.parts } } : {}) }; setState('failed') }
  }
  useEffect(() => { const f = flush; pending.add(f); const b = () => { f() }; addEventListener('beforeunload', b); addEventListener('blur', b); return () => { pending.delete(f); removeEventListener('beforeunload', b); removeEventListener('blur', b); f().then(refresh) } }, [id])
  const edit = (p: Patch) => { patch.current = { ...patch.current, ...p, ...(p.parts ? { parts: { ...patch.current.parts, ...p.parts } } : {}) }; setIt(x => x && lay(x, p)); setState('saving'); clearTimeout(timer.current); timer.current = window.setTimeout(flush, 500) }
  return { it, loaded, reload, error, state, edit, flush }
}

export const Saved = ({ state }: { state: Saving }) => <span className={'quiet small grow ' + state} aria-live="polite">{state === 'saved' ? 'Saved' : state === 'saving' ? 'Saving…' : 'Not saved. Will retry when you type.'}</span>
export const Title = ({ it, edit }: { it: Item; edit: (p: Patch) => void }) => <textarea className="title" rows={1} aria-label="Title" placeholder={it.kind === 'schema' ? 'Name the problem' : it.kind === 'script' ? 'Name the disease' : 'Title'} autoFocus={!it.title} value={it.title} onChange={e => edit({ title: e.target.value.replace(/\n/g, ' ') })} />
export function Branches({ it, edit }: { it: Item; edit: (p: { tree: TreeNode[] }) => void }) {
  const [on, setOn] = useState(false)
  return it.tree.length || on || !it.sections.some(s => s.html) ? <TreeEditor tree={it.tree} onChange={tree => edit({ tree })} /> : <div className="treebtn"><button onClick={() => setOn(true)}><Plus size={15} />Add a branching diagram</button></div>
}

const KEY = 'beside'
const kept = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {} } catch { return {} } }
export const keepBeside = (article: number, note: number) => localStorage.setItem(KEY, JSON.stringify({ ...kept(), [article]: note }))
export async function noteFor(it: Item, near: Match[]): Promise<number> {
  const was = kept()[it.id]
  if (was === 0) return 0
  if (was > 0 && await api.item(was).then(x => !x.trashed, () => false)) return was
  const unread = it.kind === 'case' && it.tags.includes('to-read')
  return (near.find(m => m.named) ?? (unread ? undefined : near.find(m => m.linked)))?.id ?? -1
}

export interface Mate { it: Item; state: Saving }
export function Companion({ id, tell, onChange }: { id: number; tell: (m: Mate) => void; onChange: () => void }) {
  const { it, loaded, error, state, edit } = useEntry(id)
  useEffect(() => { if (it) tell({ it, state }) }, [it, state])
  if (error || it?.trashed) return <div className="entry"><div className="empty"><p>{error || 'This note is in the trash.'}</p><button onClick={onChange}>Choose another note</button></div></div>
  if (!it || !loaded) return <div className="entry" />
  return (
    <section className="entry" aria-label="Your note">
      <div className="row apart which"><span className="row"><KindIcon kind={it.kind} size={15} />{kindOf(it.kind).name}</span><button onClick={onChange}><ArrowLeftRight size={14} />Change note</button></div>
      <Title it={it} edit={edit} />
      {it.kind === 'schema' && <Branches it={it} edit={edit} />}
      {it.sections.map(s => <section key={s.key} className={'part' + (it.sections.length === 1 ? ' mynotes' : '')}>{it.sections.length > 1 && <h2>{s.label}</h2>}<RichText html={s.html} label={s.label} placeholder={it.sections.length > 1 ? '' : 'Start writing'} onChange={html => edit({ parts: { [s.key]: html } })} /></section>)}
    </section>
  )
}

const WRITTEN: ItemKind[] = ['note', 'script', 'schema']
export function Chooser({ it, near, papers, onPick, onOwn }: { it: Item; near: Match[]; papers?: boolean; onPick: (id: number) => void; onOwn?: () => void }) {
  const [all] = useData(() => api.items(papers ? { kind: 'papers' } : {}), [papers]), [t, setT] = useState('')
  const can = (all ?? []).filter(i => i.id !== it.id && (papers ? i.readable : WRITTEN.includes(i.kind))), words = t.toLowerCase().split(/\s+/).filter(Boolean)
  const why = new Map(near.map(m => [m.id, m])), first = near.flatMap(m => can.find(i => i.id === m.id) ?? []), rest = can.filter(i => !why.has(i.id))
  const hits = [...first, ...rest].filter(i => words.every(w => `${i.title} ${i.topic}`.toLowerCase().includes(w)))
  const make = async (k: ItemKind) => { const id = await attempt(api.createItem(k, { title: t.trim() || (it.title.length <= 60 ? it.title : ''), systems: it.systems, specialty: it.specialty })); if (id) { refresh(); onPick(id) } }
  const row = (i: ItemSummary) => <button key={i.id} onClick={() => onPick(i.id)}><KindIcon kind={i.kind} /><span><b>{i.title || 'Untitled'}</b><small>{why.has(i.id) ? because(why.get(i.id)!) : kindOf(i.kind).name}{i.lacks && '. Abstract only'}</small></span></button>
  return (
    <div className="chooser">
      <input data-focus type="search" aria-label={papers ? 'Find an article' : 'Find a note'} placeholder={papers ? 'Find an article or case' : 'Find a note, illness script or schema'} value={t} onChange={e => setT(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && words.length && hits[0]) onPick(hits[0].id) }} />
      {!papers && <div className="row wrap"><span className="quiet">Start a new one:</span>{WRITTEN.map(k => <button key={k} onClick={() => make(k)}><Plus size={14} />{kindOf(k).name}</button>)}{onOwn && <button onClick={onOwn}>Use the article’s own page</button>}</div>}
      <div className="picklist">{words.length ? hits.map(row) : <>{first.length > 0 && <h3>About the same thing</h3>}{first.map(row)}{first.length > 0 && rest.length > 0 && <h3>Everything else</h3>}{rest.map(row)}</>}{all && !(words.length ? hits : can).length && <p className="quiet">{words.length ? 'Nothing matches.' : papers ? 'No article in your library has a PDF or saved text yet.' : 'You have no notes yet.'}</p>}</div>
    </div>
  )
}
