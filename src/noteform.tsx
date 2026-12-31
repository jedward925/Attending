import { useEffect, useRef, useState } from 'react'
import { ImageIcon, Trash2 } from 'lucide-react'
import type { NoteType } from '../core/types.ts'
import { clozeNumbers, emptyBlank } from '../core/cloze.ts'
import { api, attempt, refresh, toast, undoLast, useData } from './api.ts'
import { Dialog, Seg, Specialty, Systems, Tags } from './ui.tsx'
import { RichText, storeImage } from './editor.tsx'
import { boxes, CardFace, type Box } from './cardview.tsx'

export interface NoteDraft { id?: number; type?: NoteType; fields?: Record<string, string>; itemId?: number | null; quote?: string; systems?: string[]; specialty?: string; tags?: string[]; markId?: number; step?: string; onSaved?: (id: number) => void; onSkip?: () => void }
const TYPES: [NoteType, string][] = [['cloze', 'Fill in the blank'], ['basic', 'Question and answer'], ['reversed', 'Both directions'], ['occlusion', 'Label an image']]
const memory = { type: 'cloze' as NoteType, deck: 0, tags: [] as string[] }

export function NoteForm({ draft, onClose }: { draft: NoteDraft; onClose: () => void }) {
  const [decks] = useData(() => api.decks(), [])
  const [type, setType] = useState<NoteType>(draft.type ?? memory.type)
  const [fields, setFields] = useState<Record<string, string>>(draft.fields ?? {})
  const [deck, setDeck] = useState(memory.deck)
  const [tags, setTags] = useState(draft.tags ?? memory.tags)
  const [systems, setSystems] = useState(draft.systems ?? [])
  const [specialty, setSpecialty] = useState(draft.specialty ?? '')
  const [ready, setReady] = useState(!draft.id)
  const [round, setRound] = useState(0)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState(false)
  const dirty = useRef(false)
  useEffect(() => { if (draft.id) attempt(async () => { const n = await api.note(draft.id!); setType(n.type); setFields(n.fields); setTags(n.tags); setSystems(n.systems); setSpecialty(n.specialty); setDeck(n.deckId); setReady(true) }) }, [])
  useEffect(() => { if (decks && !decks.some(d => d.id === deck) && !draft.id) setDeck(decks[0].id) }, [decks])
  const set = (k: string) => (v: string) => { dirty.current = true; setFields(f => ({ ...f, [k]: v })) }
  const swap = (t: NoteType) => {
    setFields(f => t === 'cloze' && !f.text && f.front ? { ...f, text: f.front, extra: f.extra || f.back || '' } : (t === 'basic' || t === 'reversed') && !f.front && f.text ? { ...f, front: f.text.replace(/\{\{c\d+::(.*?)(::.*?)?\}\}/g, '$1') } : f)
    setType(t); setRound(r => r + 1)
  }
  const keep: Record<NoteType, string[]> = { cloze: ['text', 'extra'], basic: ['front', 'back', 'extra'], reversed: ['front', 'back', 'extra'], occlusion: ['image', 'shapes', 'mode', 'header', 'extra'] }
  const save = async (again: boolean) => {
    if (busy) return
    if (type === 'cloze' && emptyBlank(fields.text ?? '')) return void attempt(Promise.reject(new Error('One of the blanks is empty. Type its answer inside it, or delete it.')))
    setBusy(true)
    const r = await attempt(api.saveNote({ id: draft.id, type, fields: Object.fromEntries(keep[type].map(k => [k, fields[k] ?? ''])), tags, systems, specialty, deckId: deck, itemId: draft.itemId, quote: draft.quote }))
    setBusy(false)
    if (!r) return
    memory.type = type; memory.deck = deck; if (!draft.id) memory.tags = tags
    refresh()
    toast(draft.id ? 'Card saved' : r.duplicate ? 'Card added. You already have one that starts the same way.' : 'Card added', { label: 'Undo', run: undoLast })
    if (!again) { onClose(); return draft.onSaved?.(r.id) }
    if (draft.markId) draft.onSaved?.(r.id)
    dirty.current = false
    setFields({}); setSystems(draft.systems ?? []); setSpecialty(draft.specialty ?? ''); setRound(x => x + 1)
  }
  const [leaving, setLeaving] = useState(false)
  const close = () => dirty.current && !leaving ? setLeaving(true) : onClose()
  const field = (k: string, label: string, placeholder: string, opt: { cloze?: boolean; focus?: boolean } = {}) => <div className="field" key={k + round + type}><span className="label">{label}</span><RichText html={fields[k] ?? ''} onChange={set(k)} label={label} placeholder={placeholder} cloze={opt.cloze} autoFocus={opt.focus} /></div>
  const ords = type === 'cloze' ? clozeNumbers(fields.text ?? '') : type === 'reversed' ? [0, 1] : type === 'occlusion' ? [...new Set(boxes(fields.shapes).map(b => b.n))] : [0]
  return (
    <Dialog wide title={draft.id ? 'Edit card' : draft.step ? `New card from comment ${draft.step}` : 'New card'} onClose={close} footer={leaving
      ? <><span className="grow">Discard this card?</span><button onClick={() => setLeaving(false)}>Keep editing</button><button className="danger" onClick={onClose}>Discard</button></>
      : <><span className="grow quiet">{ords.length > 1 ? `Makes ${ords.length} cards` : ''}</span><button onClick={() => setPreview(p => !p)} disabled={!ords.length}>{preview ? 'Back to editing' : 'Preview'}</button>{draft.onSkip ? <button onClick={() => { onClose(); draft.onSkip!() }}>Skip</button> : !draft.id && <button disabled={busy} onClick={() => save(true)}>Add and make another</button>}<button className="primary" disabled={busy} onClick={() => save(false)}>{draft.id ? 'Save' : 'Add card'}</button></>}>
      {ready && <div onKeyDown={e => { if (e.metaKey && e.key === 'Enter') { e.preventDefault(); save(!draft.id) } }}>
        <div className="row apart">
          <Seg label="Card type" value={type} onChange={swap} options={TYPES} />
          <label className="inline">Deck <select value={deck} onChange={e => setDeck(+e.target.value)}>{decks?.map(d => <option key={d.id} value={d.id}>{d.name.replaceAll('::', ' › ')}</option>)}</select></label>
        </div>
        {draft.quote && <blockquote className="quote">{draft.quote}</blockquote>}
        {preview ? <div className="previews">{ords.map(o => <div key={o}><CardFace note={{ type, fields }} ord={o} answer={false} /><CardFace note={{ type, fields }} ord={o} answer /></div>)}</div> : <>
          {type === 'cloze' && <>{field('text', 'Text', 'Press Add blank and type the hidden part, or select words you wrote and press Hide', { cloze: true, focus: true })}{field('extra', 'More on the back', 'Optional explanation')}</>}
          {(type === 'basic' || type === 'reversed') && <>{field('front', 'Front', 'The question', { focus: true })}{field('back', 'Back', 'The answer')}{field('extra', 'More on the back', 'Optional explanation')}</>}
          {type === 'occlusion' && <><OcclusionEditor image={fields.image ?? ''} shapes={boxes(fields.shapes)} mode={fields.mode ?? 'all'} onImage={v => { dirty.current = true; setFields(f => ({ ...f, image: v, shapes: '[]' })) }} onShapes={b => set('shapes')(JSON.stringify(b))} onMode={set('mode')} />{field('header', 'Question', 'Optional, for example: name this structure')}{field('extra', 'More on the back', 'Optional explanation')}</>}
        </>}
        <div className="field"><span className="label">Organ system and specialty</span><div className="row"><Systems value={systems} onChange={setSystems} /><Specialty value={specialty} onChange={setSpecialty} /></div>{!systems.length && !specialty && <small className="quiet">Left empty, Attending fills these in from the text.</small>}</div>
        <div className="field"><span className="label">Tags</span><Tags value={tags} onChange={setTags} /></div>
      </div>}
    </Dialog>
  )
}

function OcclusionEditor({ image, shapes, mode, onImage, onShapes, onMode }: { image: string; shapes: Box[]; mode: string; onImage: (s: string) => void; onShapes: (b: Box[]) => void; onMode: (m: string) => void }) {
  const pic = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null)
  const [draw, setDraw] = useState<Box | null>(null)
  const [sel, setSel] = useState(-1)
  const start = useRef({ x: 0, y: 0 })
  const load = async (f?: File | null) => { if (!f) return; const s = await storeImage(f); if (s) onImage(s) }
  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find(x => x.type.startsWith('image/')); if (f && !(e.target as HTMLElement).isContentEditable) { e.preventDefault(); load(f) } }
    addEventListener('paste', paste)
    return () => removeEventListener('paste', paste)
  })
  const at = (e: React.PointerEvent) => { const r = pic.current!.getBoundingClientRect(); const c = (v: number) => Math.min(1, Math.max(0, v)); return { x: c((e.clientX - r.left) / r.width), y: c((e.clientY - r.top) / r.height) } }
  if (!image) return (
    <div className="drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); load(e.dataTransfer.files[0]) }}>
      <ImageIcon size={28} strokeWidth={1.5} /><p>Paste or drop an image here</p><button onClick={() => file.current?.click()}>Choose image</button>
      <input ref={file} hidden type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={e => load(e.target.files?.[0])} />
    </div>
  )
  return (
    <div className="field">
      <div className="row apart"><span className="quiet">Drag over each label to cover it. Every box becomes a card.</span>
        <div className="row"><Seg label="What to cover" value={mode as 'all' | 'one'} onChange={onMode} options={[['all', 'Cover all'], ['one', 'Cover one at a time']]} />
          <button className="icon" aria-label="Delete selected box" title="Delete selected box" disabled={sel < 0} onClick={() => { onShapes(shapes.filter((_, i) => i !== sel)); setSel(-1) }}><Trash2 size={16} /></button></div></div>
      <div className="occ edit" ref={pic} tabIndex={0} aria-label="Image with cover boxes" onKeyDown={e => { if ((e.key === 'Backspace' || e.key === 'Delete') && sel >= 0) { onShapes(shapes.filter((_, i) => i !== sel)); setSel(-1) } }}
        onPointerDown={e => { const hit = (e.target as HTMLElement).dataset.i; if (hit) return setSel(+hit); setSel(-1); e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); start.current = p; setDraw({ n: 0, ...p, w: 0, h: 0 }) }}
        onPointerMove={e => { if (!draw) return; const p = at(e), s = start.current; setDraw({ n: 0, x: Math.min(p.x, s.x), y: Math.min(p.y, s.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) }) }}
        onPointerUp={() => { if (draw && draw.w > 0.008 && draw.h > 0.008) { onShapes([...shapes, { ...draw, n: Math.max(0, ...shapes.map(s => s.n)) + 1 }]); setSel(shapes.length) } setDraw(null) }}>
        <img src={image} alt="" draggable={false} />
        {[...shapes, ...(draw ? [draw] : [])].map((b, i) => <i key={i} data-i={i} className={i === sel ? 'sel' : ''} style={{ left: b.x * 100 + '%', top: b.y * 100 + '%', width: b.w * 100 + '%', height: b.h * 100 + '%' }}>{b.n || ''}</i>)}
      </div>
    </div>
  )
}
