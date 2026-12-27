import { useState } from 'react'
import { Download, Play, Plus, Settings2 } from 'lucide-react'
import type { Deck, DeckOptions } from '../core/types.ts'
import { DEFAULTS } from '../core/schedule.ts'
import { api, attempt, go, refresh, toast, undoLast, useData } from './api.ts'
import { Confirm, Dialog, plural, Seg } from './ui.tsx'
import { AnkiImport } from './anki.tsx'

export function DecksPage({ onNewCard }: { onNewCard: () => void }) {
  const [decks] = useData(() => api.decks(), [])
  const [o] = useData(() => api.overview(), [])
  const [edit, setEdit] = useState<Deck | 'new' | null>(null)
  const [imp, setImp] = useState(false)
  const all = decks?.filter(d => !d.name.includes('::')).reduce((a, d) => a + d.counts.fresh + d.counts.learning + d.counts.review, 0) ?? 0
  return (
    <div className="page-body">
      <div className="row spread head"><h1>Cards</h1><div className="row"><button onClick={() => setImp(true)}><Download size={15} />Import from Anki</button><button onClick={() => setEdit('new')}>New deck</button><button className="primary" onClick={onNewCard}><Plus size={16} />New card</button></div></div>
      {!!o?.drafts && <p className="notice row spread"><span>{plural(o.drafts, 'drafted card')} waiting for your approval</span><button onClick={() => go('drafts')}>Review drafts</button></p>}
      {all > 0 && <button className="studyall" onClick={() => go('study')}><Play size={18} />Study all {all} due</button>}
      <table className="decks"><thead><tr><th>Deck</th><th>New</th><th>Learning</th><th>To review</th><th>Total</th><th /></tr></thead>
        <tbody>{decks?.map(d => { const depth = d.name.split('::').length - 1; return (
          <tr key={d.id}><td style={{ paddingLeft: depth * 24 + 8 }}><button className="plain" onClick={() => go('study?deck=' + d.id)}>{d.name.split('::').at(-1)}</button></td><td>{d.counts.fresh || <span className="quiet">0</span>}</td><td>{d.counts.learning || <span className="quiet">0</span>}</td><td>{d.counts.review || <span className="quiet">0</span>}</td>
            <td><button className="plain quiet" onClick={() => go(`browse?q=${encodeURIComponent(`deck:"${d.name}"`)}`)}>{d.total}</button></td><td><button className="icon" aria-label={`Options for ${d.name}`} title="Deck options" onClick={() => setEdit(d)}><Settings2 size={16} /></button></td></tr>) })}</tbody></table>
      {edit && <DeckDialog deck={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {imp && <AnkiImport onClose={() => setImp(false)} />}
    </div>
  )
}

const steps = (s: string) => s.trim().split(/[\s,]+/).filter(Boolean).map(x => { const m = x.match(/^(\d+(?:\.\d+)?)([mhd]?)$/i); if (!m) throw new Error(`"${x}" is not a step. Use values such as 1m, 10m, 1h or 1d.`); const v = +m[1] * ({ h: 60, d: 1440 }[m[2].toLowerCase()] ?? 1); if (v <= 0) throw new Error('Steps must be longer than zero.'); return v })
const showSteps = (s: number[]) => s.map(m => m % 1440 === 0 ? `${m / 1440}d` : m % 60 === 0 ? `${m / 60}h` : `${m}m`).join(' ')

function DeckDialog({ deck, onClose }: { deck: Deck | null; onClose: () => void }) {
  const o = deck?.options ?? DEFAULTS
  const [name, setName] = useState(deck?.name.replaceAll('::', ' > ') ?? '')
  const [own, setOwn] = useState(deck ? !deck.inherits : false)
  const [v, setV] = useState<DeckOptions>(o)
  const [learn, setLearn] = useState(showSteps(o.learningSteps)), [relearn, setRelearn] = useState(showSteps(o.relearningSteps))
  const [del, setDel] = useState(false)
  const set = (p: Partial<DeckOptions>) => setV(x => ({ ...x, ...p }))
  const save = async () => {
    const ok = await attempt(async () => api.saveDeck({ id: deck?.id, name: name.split('>').join('::'), options: own ? { ...v, learningSteps: steps(learn), relearningSteps: steps(relearn), retention: Math.min(0.99, Math.max(0.7, v.retention)), newPerDay: Math.max(0, Math.round(v.newPerDay) || 0), reviewsPerDay: Math.max(0, Math.round(v.reviewsPerDay) || 0), maxInterval: Math.max(1, Math.round(v.maxInterval) || 36500), leechThreshold: Math.max(0, Math.round(v.leechThreshold) || 0) } : null }))
    if (ok) { refresh(); onClose() }
  }
  const num = (k: 'newPerDay' | 'reviewsPerDay' | 'maxInterval' | 'leechThreshold', label: string, hint = '') => <label className="opt"><span>{label}{hint && <small>{hint}</small>}</span><input type="number" min={0} value={v[k]} onChange={e => set({ [k]: +e.target.value })} /></label>
  if (del && deck) return <Confirm title={`Delete ${deck.name.split('::').at(-1)}?`} body={`This deletes the deck, any decks inside it and ${plural(deck.total, 'card')}.`} action="Delete deck" onClose={() => setDel(false)} onYes={async () => { await attempt(api.deleteDeck(deck.id)); refresh(); onClose(); toast('Deck deleted', { label: 'Undo', run: undoLast }) }} />
  return (
    <Dialog title={deck ? 'Deck options' : 'New deck'} onClose={onClose} footer={<>{deck && <button className="danger" onClick={() => setDel(true)}>Delete deck</button>}<span className="grow" /><button onClick={onClose}>Cancel</button><button className="primary" onClick={save}>Save</button></>}>
      <label className="opt tall"><span>Name<small>Use &gt; to put a deck inside another, such as Cardiology &gt; Arrhythmias</small></span><input data-focus={deck ? undefined : ''} value={name} onChange={e => setName(e.target.value)} /></label>
      <label className="opt"><span>Use its own study settings<small>Off means it follows the deck it sits in, or the standard settings</small></span><input type="checkbox" checked={own} onChange={e => setOwn(e.target.checked)} /></label>
      {own && <>
        {num('newPerDay', 'New cards a day')}{num('reviewsPerDay', 'Reviews a day')}
        <label className="opt"><span>Target recall<small>Higher means shorter gaps and more reviews</small></span><span className="row"><input type="range" min={70} max={99} value={Math.round(v.retention * 100)} onChange={e => set({ retention: +e.target.value / 100 })} /><b>{Math.round(v.retention * 100)}%</b></span></label>
        <label className="opt"><span>Learning steps<small>For new cards</small></span><input value={learn} onChange={e => setLearn(e.target.value)} /></label>
        <label className="opt"><span>Relearning steps<small>After you forget a card</small></span><input value={relearn} onChange={e => setRelearn(e.target.value)} /></label>
        <div className="opt"><span>Order of new cards</span><Seg label="Order of new cards" value={v.newOrder} onChange={newOrder => set({ newOrder })} options={[['added', 'As added'], ['random', 'Random']]} /></div>
        <label className="opt"><span>Space out cards from the same note</span><input type="checkbox" checked={v.burySiblings} onChange={e => set({ burySiblings: e.target.checked })} /></label>
        {num('leechThreshold', 'Mark as a leech after this many lapses', '0 turns this off')}
        <label className="opt"><span>Suspend leeches</span><input type="checkbox" checked={v.leechSuspend} onChange={e => set({ leechSuspend: e.target.checked })} /></label>
        {num('maxInterval', 'Longest gap, in days')}
        {v.weights && <div className="opt"><span>Memory settings from Anki<small>Fitted to your own review history</small></span><button onClick={() => set({ weights: null })}>Use standard</button></div>}
      </>}
    </Dialog>
  )
}
