import { useEffect, useState } from 'react'
import { ArrowLeft, Check, Pencil, Trash2 } from 'lucide-react'
import { api, attempt, go, refresh, toast, typing, undoLast, useData } from './api.ts'
import { drafting } from './ai.tsx'
import { CardFace } from './cardview.tsx'
import { clozeNumbers } from '../core/cloze.ts'
import { ai } from './api.ts'
import { CardChecked, LeftOut } from './guidance.tsx'
import { SystemIcon } from './ui.tsx'
import type { NoteDraft } from './noteform.tsx'

export function DraftsPage({ onCard }: { onCard: (d: NoteDraft) => void }) {
  const [list, , error] = useData(() => api.drafts(), [])
  const [at, setAt] = useState(0)
  const busy = drafting.use()
  const i = Math.min(at, Math.max(0, (list?.length ?? 0) - 1)), n = list?.[i]
  const accept = async () => { if (!n) return; if (await attempt(async () => { await api.accept([n.id]); return true })) { refresh(); toast('Card added', { label: 'Undo', run: undoLast }) } }
  const toss = async () => { if (!n) return; if (await attempt(async () => { await api.deleteNotes([n.id]); return true })) { refresh(); toast('Draft discarded', { label: 'Undo', run: undoLast }) } }
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase(), run = (fn: () => unknown) => { e.preventDefault(); if (!e.repeat) fn() }
      if (e.metaKey) { if (k === 'z' && !e.shiftKey) run(undoLast); return }
      if (k === 'a') run(accept)
      else if (k === 'x') run(toss)
      else if (k === 'e' && n) run(() => onCard({ id: n.id }))
      else if (k === 'arrowdown' || k === 'arrowright') run(() => setAt(Math.min((list?.length ?? 1) - 1, i + 1)))
      else if (k === 'arrowup' || k === 'arrowleft') run(() => setAt(Math.max(0, i - 1)))
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  })
  if (error) return <p className="empty">{error}</p>
  if (!list) return null
  return (
    <div className="study">
      <header><button className="plain" onClick={() => go('cards')}><ArrowLeft size={16} />Cards</button><span className="quiet">{list.length ? `Draft ${i + 1} of ${list.length}` : 'Drafts'}</span><span className="tally">{busy.job && <>Drafting from {busy.title || 'your entry'}…<button className="plain" onClick={() => ai.cancel(busy.job)}>Stop</button></>}</span></header>
      {n ? <><main><CardFace note={n} ord={n.type === 'cloze' ? clozeNumbers(n.fields.text ?? '')[0] ?? 1 : 0} answer />
        <div className="origin proof"><h3>Where this came from</h3><blockquote className="quote">{n.quote}</blockquote>{n.itemTitle && <button className="plain" onClick={() => go('item/' + n.item_id)}>{n.itemTitle}</button>}<div className="row">{n.systems.map(s => <SystemIcon key={s} id={s} size={16} />)}</div></div>
        {n.guide && <div className="origin proof"><h3>Guideline check</h3><CardChecked check={JSON.parse(n.guide)} /></div>}
        {busy.outdated.length > 0 && <LeftOut list={busy.outdated} />}</main>
        <footer><div /><div className="rate verdict"><button className="r1" onClick={toss}><Trash2 size={16} />Discard<kbd>X</kbd></button><button className="r2" onClick={() => onCard({ id: n.id })}><Pencil size={16} />Edit<kbd>E</kbd></button><button className="r3" onClick={accept}><Check size={16} />Approve<kbd>A</kbd></button></div><div /></footer></>
        : <main className="done"><h1>{busy.job ? 'Drafting cards' : 'No drafts waiting'}</h1><p>{busy.job ? 'They show up here as they are written.' : 'Open a library entry and choose Draft cards.'}</p>{!busy.job && busy.outdated.length > 0 && <LeftOut list={busy.outdated} />}{!busy.job && <button className="primary" onClick={() => go('library')}>Open library</button>}</main>}
    </div>
  )
}
