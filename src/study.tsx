import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, Flag, History, MoonStar, Pause, Pencil, Undo2 } from 'lucide-react'
import type { Rating, Scope, StudyState } from '../core/types.ts'
import { specialtyName, systemName } from '../core/taxonomy.ts'
import { api, attempt, go, refresh, toast, typing } from './api.ts'
import { Dialog, plural } from './ui.tsx'
import { CardFace } from './cardview.tsx'
import type { NoteDraft } from './noteform.tsx'

const NAMES: [Rating, string][] = [[1, 'Again'], [2, 'Hard'], [3, 'Good'], [4, 'Easy']]

export function StudyPage({ q, onCard, editing }: { q: URLSearchParams; onCard: (d: NoteDraft) => void; editing: boolean }) {
  const key = q.toString()
  const scope: Scope = { deckId: Number(q.get('deck')) || undefined, system: q.get('system') || undefined, specialty: q.get('specialty') || undefined, itemId: Number(q.get('item')) || undefined }
  const [s, setS] = useState<StudyState>()
  const [shown, setShown] = useState(false), live = useRef(false)
  const reveal = useCallback((v: boolean) => { live.current = v; setShown(v) }, [])
  const [log, setLog] = useState<Awaited<ReturnType<typeof api.history>> | null>(null)
  const began = useRef(0), busy = useRef(false), was = useRef(editing), done = useRef(0)
  const load = useCallback(async (prefer?: number | null) => { const n = await attempt(api.study(scope, prefer)); if (n) { setS(n); reveal(false); began.current = Date.now() } }, [key])
  useEffect(() => { load(); return refresh }, [load])
  const c = s?.next
  useEffect(() => { if (was.current && !editing && c) { const open = shown; attempt(async () => { const n = await api.study(scope, c.card.id); setS(n); reveal(open && n.next?.card.id === c.card.id) }) } was.current = editing }, [editing])
  useEffect(() => { if (!s?.waitUntil) return; const t = setTimeout(() => load(), Math.max(1000, s.waitUntil - Date.now() - 20 * 60000 + 500)); return () => clearTimeout(t) }, [s])
  const once = async (f: () => Promise<unknown>) => { if (busy.current) return; busy.current = true; try { await f() } finally { busy.current = false } }
  const rate = (r: Rating) => once(async () => { if (!c || !shown || !live.current) return; const x = await attempt(api.answer(c.card.id, r, Date.now() - began.current)); if (!x) return; done.current++; if (x.leech)  toast('This card keeps slipping, so it was set aside. Try rewriting it.', { label: 'Edit', run: () => onCard({ id: c.note.id }) }); await load() })
  const undo = () => once(async () => { const r = await attempt(api.undo()); if (!r) return toast('Nothing to undo'); toast(`Undid: ${r.label.toLowerCase()}`); await load(r.cardId) })
  const act = (a: 'suspend' | 'bury', m: string) => once(async () => { if (!c) return; await attempt(api.bulk([c.card.id], a)); toast(m, { label: 'Undo', run: undo }); await load() })
  const flag = () => once(async () => { if (!c) return; await attempt(api.bulk([c.card.id], 'flag', c.card.flag ? 0 : 1)); const open = shown; const n = await api.study(scope, c.card.id); setS(n); reveal(open) })
  const info = async () => { if (c) setLog(await api.history(c.card.id)) }
  useLayoutEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (typing(e)) return
      const k = e.key.toLowerCase()
      const run = (fn: () => unknown) => { e.preventDefault(); if (!e.repeat) fn() }
      if (e.metaKey) { if (k === 'z' && !e.shiftKey) run(undo); return }
      if (e.ctrlKey || e.altKey) return
      if (shown !== live.current) { if (k === ' ' || /^[1-4]$/.test(k)) e.preventDefault(); return }
      if (k === ' ' || k === 'enter') run(() => shown ? rate(3) : reveal(true))
      else if (/^[1-4]$/.test(k) && shown) run(() => rate(+k as Rating))
      else if (k === 'u') run(undo)
      else if (k === 'e' && c) run(() => onCard({ id: c.note.id }))
      else if (k === '-') run(() => act('bury', 'Hidden until tomorrow'))
      else if (k === '@') run(() => act('suspend', 'Card suspended'))
      else if (k === 'f') run(flag)
      else if (k === 'i') run(info)
      else if (k === 'escape') run(() => go('cards'))
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  })
  if (!s) return null
  const where = scope.system ? systemName(scope.system) : scope.specialty ? specialtyName(scope.specialty) : c?.deck.replaceAll('::', ' › ') ?? ''
  const kind = c ? (c.card.state === 0 ? 'fresh' : c.card.state === 2 ? 'review' : 'learning') : ''
  return (
    <div className="study">
      <header><button className="plain" onClick={() => go('cards')}><ArrowLeft size={16} />Decks</button><span className="quiet clip">{where}</span>
        <div className="tally"><span className={kind === 'fresh' ? 'now' : ''}><b>{s.counts.fresh}</b> new</span><span className={kind === 'learning' ? 'now' : ''}><b>{s.counts.learning}</b> learning</span><span className={kind === 'review' ? 'now' : ''}><b>{s.counts.review}</b> to review</span></div></header>
      {c ? <>
        <main onClick={() => { if (!shown && !getSelection()?.toString()) reveal(true) }}><CardFace note={c.note} ord={c.card.ord} answer={shown} />
          {shown && (c.itemTitle || c.note.quote) && <p className="origin">From {c.itemTitle ? <button className="plain" onClick={e => { e.stopPropagation(); go('item/' + c.note.item_id) }}>{c.itemTitle}</button> : null}{c.itemTitle && c.note.quote ? ', ' : ''}{c.note.quote}</p>}</main>
        <footer>
          <div className="left"><button className="icon" title="Undo (U)" aria-label="Undo" disabled={!s.undo} onClick={undo}><Undo2 size={17} /></button><button className="icon" title="Edit (E)" aria-label="Edit card" onClick={() => onCard({ id: c.note.id })}><Pencil size={16} /></button></div>
          {shown ? <div className="rate">{NAMES.map(([r, n]) => <button key={r} className={'r' + r} onClick={() => rate(r)}><small>{c.previews[r]}</small>{n}<kbd>{r}</kbd></button>)}</div> : <button className="primary show" onClick={() => reveal(true)}>Show answer <kbd>space</kbd></button>}
          <div className="left end"><button className={'icon' + (c.card.flag ? ' flagged' : '')} title="Flag (F)" aria-label="Flag" aria-pressed={!!c.card.flag} onClick={flag}><Flag size={16} /></button><button className="icon" title="Hide until tomorrow (-)" aria-label="Hide until tomorrow" onClick={() => act('bury', 'Hidden until tomorrow')}><MoonStar size={16} /></button><button className="icon" title="Suspend (@)" aria-label="Suspend" onClick={() => act('suspend', 'Card suspended')}><Pause size={16} /></button><button className="icon" title="Past answers (I)" aria-label="Past answers" onClick={info}><History size={16} /></button></div>
        </footer></> : <Done s={s} n={done.current} scope={scope} onUndo={undo} onMore={load} />}
      {log && <Dialog title="Past answers" onClose={() => setLog(null)}>{log.length ? <table className="plain-table"><thead><tr><th>When</th><th>Answer</th><th>Next gap</th><th>Time</th></tr></thead><tbody>{log.map(l => <tr key={l.at}><td>{new Date(l.at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</td><td>{NAMES[l.rating - 1][1]}</td><td>{l.gap || 'Same day'}</td><td>{Math.round(l.ms / 1000)}s</td></tr>)}</tbody></table> : <p className="quiet">You have not answered this card yet.</p>}</Dialog>}
    </div>
  )
}

function Done({ s, n, scope, onUndo, onMore }: { s: StudyState; n: number; scope: Scope; onUndo: () => void; onMore: () => void }) {
  const held = s.heldBack
  const more = async () => { const d = scope.deckId ?? (await api.decks()).sort((a, b) => b.total - a.total)[0]?.id; if (d) { await attempt(api.extraNew(d, 10)); onMore() } }
  return (
    <main className="done"><h1>{s.waitUntil ? 'Short break' : 'You are caught up'}</h1>
      <p>{s.waitUntil ? `The next card comes back at ${new Date(s.waitUntil).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.` : n ? `${plural(n, 'card')} done in this session.` : 'Nothing is due here right now.'}</p>
      {held.review > 0 && <p className="quiet">{plural(held.review, 'more review')} waiting past today's limit. You can raise the limit in the deck's options.</p>}
      <div className="row center">{held.fresh > 0 && <button onClick={more}>Learn 10 more new cards</button>}{s.undo && <button onClick={onUndo}>Undo last answer</button>}<button className="primary" onClick={() => go('today')}>Done</button></div></main>
  )
}
