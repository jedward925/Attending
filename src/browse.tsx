import { useEffect, useMemo, useRef, useState } from 'react'
import { Flag, Search } from 'lucide-react'
import { SPECIALTIES, SYSTEMS } from '../core/taxonomy.ts'
import type { StudyCard } from '../core/types.ts'
import { api, attempt, go, refresh, toast, typing, undoLast, useData } from './api.ts'
import { Dialog, plural, Systems, Specialty } from './ui.tsx'
import { CardFace } from './cardview.tsx'
import type { NoteDraft } from './noteform.tsx'

const STATES: [string, string][] = [['', 'All cards'], ['is:due', 'Due'], ['is:new', 'New'], ['is:learning', 'Learning'], ['is:review', 'In review'], ['is:suspended', 'Suspended'], ['is:buried', 'Hidden until tomorrow'], ['-flag:0', 'Flagged'], ['is:leech', 'Leeches'], ['added:7', 'Added this week'], ['rated:1', 'Studied today']]

export function BrowsePage({ q0, onCard }: { q0: string; onCard: (d: NoteDraft) => void }) {
  const [q, setQ] = useState(q0)
  const [live, setLive] = useState(q0)
  useEffect(() => { setQ(q0); setLive(q0) }, [q0])
  useEffect(() => { const t = setTimeout(() => setLive(q), 180); return () => clearTimeout(t) }, [q])
  const [data, , error] = useData(() => api.browse(live), [live])
  const [decks] = useData(() => api.decks(), [])
  const [sel, setSel] = useState<number[]>([])
  const anchor = useRef(0)
  const [card, setCard] = useState<StudyCard>()
  const [ask, setAsk] = useState<'tag' | 'sort' | null>(null)
  const rows = data?.rows ?? []
  const chosen = useMemo(() => rows.filter(r => sel.includes(r.id)), [data, sel])
  const focus = chosen.at(-1)?.id
  useEffect(() => { if (!focus) return setCard(undefined); let on = true; api.card(focus).then(c => { if (on) setCard(c) }, () => { if (on) setCard(undefined) }); return () => { on = false } }, [focus, data])
  const pick = (id: number, e: React.MouseEvent) => {
    if (e.shiftKey && anchor.current) { const a = rows.findIndex(r => r.id === anchor.current), b = rows.findIndex(r => r.id === id); if (a >= 0) return setSel(rows.slice(Math.min(a, b), Math.max(a, b) + 1).map(r => r.id)) }
    anchor.current = id
    setSel(s => e.metaKey ? s.includes(id) ? s.filter(x => x !== id) : [...s, id] : [id])
  }
  const act = async (a: Parameters<typeof api.bulk>[1], v?: unknown, msg?: string) => { const ids = chosen.map(r => r.id); if (!ids.length) return; await attempt(api.bulk(ids, a, v)); refresh(); toast(msg ?? 'Done', { label: 'Undo', run: undoLast }) }
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (typing(e)) return
      if (e.metaKey && e.key === 'z' && !e.shiftKey) { e.preventDefault(); undoLast() }
      else if (e.metaKey && e.key === 'a') { e.preventDefault(); setSel(rows.map(r => r.id)) }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const i = rows.findIndex(r => r.id === focus), n = rows[Math.min(rows.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (n) { anchor.current = n.id; setSel([n.id]); document.getElementById('row' + n.id)?.scrollIntoView({ block: 'nearest' }) } }
      else if (e.key === 'Enter' && chosen[0] && !(e.target as HTMLElement).closest('button')) { e.preventDefault(); onCard({ id: chosen.at(-1)!.note_id }) }
      else if ((e.key === 'Backspace' || e.key === 'Delete') && chosen.length) { e.preventDefault(); act('delete', undefined, `Deleted ${plural(chosen.length, 'card')}`) }
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  })
  const swap = (pattern: RegExp, add: string) => { const n = (q.replace(pattern, ' ') + ' ' + add).replace(/\s+/g, ' ').trim(); setQ(n); setLive(n); setSel([]) }
  const state = STATES.find(([s]) => s && q.split(' ').includes(s))?.[0] ?? ''
  const sys = q.match(/system:(\S+)/)?.[1] ?? '', spec = q.match(/specialty:(\S+)/)?.[1] ?? '', deck = q.match(/deck:"([^"]+)"/)?.[1] ?? ''
  const anySuspended = chosen.some(c => c.suspended)
  return (
    <div className="browse">
      <div className="browse-main">
        <div className="row head"><div className="searchbox"><Search size={16} /><input type="search" aria-label="Search cards" placeholder="Search your cards" value={q} onChange={e => { setQ(e.target.value); setSel([]) }} /></div></div>
        <div className="row wrap">
          <select aria-label="Status" value={state} onChange={e => swap(/(^|\s)(is:\w+|-flag:0|added:7|rated:1)(?=\s|$)/g, e.target.value)}>{STATES.map(([v, n]) => <option key={n} value={v}>{n}</option>)}</select>
          <select aria-label="Deck" value={deck} onChange={e => swap(/deck:"[^"]*"/g, e.target.value && `deck:"${e.target.value}"`)}><option value="">Any deck</option>{decks?.map(d => <option key={d.id} value={d.name}>{d.name.replaceAll('::', ' › ')}</option>)}</select>
          <select aria-label="Organ system" value={sys} onChange={e => swap(/system:\S+/g, e.target.value && 'system:' + e.target.value)}><option value="">Any organ system</option>{SYSTEMS.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="none">Not sorted yet</option></select>
          <select aria-label="Specialty" value={spec} onChange={e => swap(/specialty:\S+/g, e.target.value && 'specialty:' + e.target.value)}><option value="">Any specialty</option>{SPECIALTIES.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="none">Not sorted yet</option></select>
          <span className="quiet grow right">{data && plural(data.total, 'card')}{data && data.total > rows.length && `, first ${rows.length} shown`}</span>
        </div>
        {error ? <p className="empty">{error}</p> : <div className="grid"><table><thead><tr><th>Card</th><th>Organ system</th><th>Due</th><th>Lapses</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.id} id={'row' + r.id} aria-selected={sel.includes(r.id)} className={r.suspended ? 'off' : ''} onClick={e => pick(r.id, e)} onDoubleClick={() => onCard({ id: r.note_id })}><td>{r.flag > 0 && <Flag size={12} className="flagged" aria-label="Flagged" />}{r.question}</td><td>{r.systems}</td><td>{r.suspended ? 'Suspended' : r.buried ? 'Tomorrow' : r.due}</td><td>{r.lapses || ''}</td></tr>)}</tbody></table>
          {data && !rows.length && <p className="empty">No cards match.</p>}</div>}
      </div>
      <aside className="detail">
        {chosen.length > 0 && <div className="row wrap actions">
          <button disabled={chosen.length > 1} onClick={() => onCard({ id: chosen[0].note_id })}>Edit</button>
          <button onClick={() => act(anySuspended ? 'unsuspend' : 'suspend', undefined, anySuspended ? 'Back in rotation' : 'Suspended')}>{anySuspended ? 'Unsuspend' : 'Suspend'}</button>
          <button onClick={() => act('flag', chosen.some(c => c.flag) ? 0 : 1, chosen.some(c => c.flag) ? 'Flag removed' : 'Flagged')}>{chosen.some(c => c.flag) ? 'Unflag' : 'Flag'}</button>
          {chosen.some(c => c.buried) && <button onClick={() => act('unbury')}>Show today</button>}
          <button onClick={() => setAsk('sort')}>Sort…</button><button onClick={() => setAsk('tag')}>Tag…</button>
          <select aria-label="Move to deck" value="" onChange={e => act('deck', +e.target.value, 'Moved')}><option value="" disabled>Move to…</option>{decks?.map(d => <option key={d.id} value={d.id}>{d.name.replaceAll('::', ' › ')}</option>)}</select>
          <button onClick={() => act('reset', undefined, 'Set back to new')}>Start over</button><button className="danger" onClick={() => act('delete', undefined, `Deleted ${plural(chosen.length, 'card')}`)}>Delete</button></div>}
        {card && chosen.length === 1 ? <><CardFace note={card.note} ord={card.card.ord} answer /><dl><dt>Deck</dt><dd>{card.deck.replaceAll('::', ' › ')}</dd>{card.note.tags.length > 0 && <><dt>Tags</dt><dd>{card.note.tags.join(', ')}</dd></>}{card.itemTitle && <><dt>From</dt><dd><button className="plain" onClick={() => go('item/' + card.note.item_id)}>{card.itemTitle}</button></dd></>}{card.note.quote && <><dt>Source</dt><dd>{card.note.quote}</dd></>}<dt>Reviews</dt><dd>{card.card.reps}</dd></dl></>
          : <p className="empty">{chosen.length > 1 ? `${chosen.length} cards selected` : 'Select a card to see it. Hold Command or Shift to select several.'}</p>}
      </aside>
      {ask === 'tag' && <TagDialog onClose={() => setAsk(null)} onDo={(a, t) => { setAsk(null); act(a, t, a === 'addTag' ? 'Tag added' : 'Tag removed') }} />}
      {ask === 'sort' && <SortDialog onClose={() => setAsk(null)} onDo={async (s, p) => { setAsk(null); if (s.length) await act('systems', s, 'Organ system set'); if (p) await act('specialty', p, 'Specialty set') }} />}
    </div>
  )
}
function TagDialog({ onClose, onDo }: { onClose: () => void; onDo: (a: 'addTag' | 'removeTag', t: string) => void }) {
  const [t, setT] = useState('')
  return <Dialog title="Tags" onClose={onClose} footer={<><button disabled={!t.trim()} onClick={() => onDo('removeTag', t)}>Remove</button><button className="primary" disabled={!t.trim()} onClick={() => onDo('addTag', t)}>Add</button></>}><input data-focus aria-label="Tag" placeholder="Tag name" value={t} onChange={e => setT(e.target.value)} /></Dialog>
}
function SortDialog({ onClose, onDo }: { onClose: () => void; onDo: (s: string[], p: string) => void }) {
  const [s, setS] = useState<string[]>([]), [p, setP] = useState('')
  return <Dialog title="Organ system and specialty" onClose={onClose} footer={<button className="primary" disabled={!s.length && !p} onClick={() => onDo(s, p)}>Apply</button>}><div className="row wrap"><Systems value={s} onChange={setS} /><Specialty value={p} onChange={setP} /></div></Dialog>
}
