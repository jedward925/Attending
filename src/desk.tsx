import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeftRight, Layers, Maximize2, Minimize2, Minus, PanelRightClose, Plus, Sparkles } from 'lucide-react'
import type { FileRow, Item, Mark } from '../core/types.ts'
import type { Settings } from '../core/core.ts'
import type { Reader } from '../electron/desk.ts'
import { api, attempt, fromOther, native, READER, useData } from './api.ts'
import { DraftDialog, hear, store } from './ai.tsx'
import { cardFrom } from './marks.tsx'
import type { NoteDraft } from './noteform.tsx'
import { PdfView, places, resume, type Spot } from './pdf.tsx'
import { Html } from './ui.tsx'

export const reader = store<Reader>({ item: 0, file: 0, screens: 1 }), screenful = store({ on: false })
hear(e => {
  if (e.kind === 'full') { screenful.set({ on: e.on }); document.documentElement.classList.toggle('whole', e.on) }
  if (e.kind === 'reader') { if (!READER && !e.reader.item) resume.add(reader.get().file); reader.set(e.reader) }
})
native.readerState().then(reader.set)
if (!READER) fromOther(n => { if (n.kind === 'place') places.set(n.file, { page: n.page, part: n.part }) })

const para = (t: string) => `<p>${t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n+/g, '</p><p>')}</p>`
const about = (it: Item) => ({ itemId: it.id, systems: it.systems, specialty: it.specialty })
export const quoteCard = (it: Item, text: string, quote: string): NoteDraft => ({ ...about(it), type: 'cloze', fields: { text: para(text), extra: '' }, quote })
export const markCard = (it: Item, files: FileRow[], m: Mark, onCard: (d: NoteDraft) => void, reload: () => void, step = '', more?: () => void) => m.cardId ? onCard({ id: m.cardId }) : onCard({ ...about(it), ...cardFrom(m, files.find(f => f.id === m.fileId)?.name ?? 'PDF'), markId: m.id, step, onSaved: async n => { await attempt(api.setMark(m.id, { cardId: n })); reload(); more?.() }, onSkip: more })

export const wordsOf = (it: Item) => it.sections.find(s => s.key === 'fulltext' && s.html) ?? it.sections.find(s => s.key === 'abstract' && s.html)

export interface ArticleProps { it: Item; files: FileRow[]; file?: FileRow; marks: Mark[]; reload: () => void; spot: Spot | null; jump: { id: number } | null; big: boolean; actions: ReactNode; onCard: (d: NoteDraft) => void; onDraft: (text: string) => void }
export function Article({ it, files, file, marks, reload, spot, jump, big, actions, onCard, onDraft }: ArticleProps) {
  return file ? <PdfView key={file.id} file={file} spot={spot} marks={marks.filter(m => m.fileId === file.id)} reload={reload} jump={jump} big={big} actions={actions} onMark={m => markCard(it, files, m, onCard, reload)} onQuote={(text, page) => onCard(quoteCard(it, text, `${file.name}, page ${page}`))} onDraft={onDraft} />
    : <Words it={it} actions={actions} onQuote={t => onCard(quoteCard(it, t, it.title))} onDraft={onDraft} />
}

function Words({ it, actions, onQuote, onDraft }: { it: Item; actions: ReactNode; onQuote: (t: string) => void; onDraft: (t: string) => void }) {
  const box = useRef<HTMLDivElement>(null), part = wordsOf(it), [size, setSize] = useState(17), [pick, setPick] = useState<{ x: number; y: number; text: string } | null>(null)
  const up = (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest('.float')) return; setTimeout(() => {
    const s = getSelection(), text = s?.toString().trim() ?? '', b = box.current
    if (!text || !b?.contains(s!.anchorNode)) return setPick(null)
    const r = s!.getRangeAt(0).getBoundingClientRect(), q = b.getBoundingClientRect()
    setPick({ x: Math.max(8, Math.min(q.width - 260, r.left - q.left)), y: r.bottom - q.top + b.scrollTop + 6, text })
  }) }
  return (
    <section className="pdf words" aria-label="Article text">
      <div className="bar"><span className="grow clip">{part?.label ?? 'Article'}</span>
        <button className="tool" aria-label="Smaller text" onClick={() => setSize(s => Math.max(13, s - 1))}><Minus size={15} /></button><button className="tool" aria-label="Larger text" onClick={() => setSize(s => Math.min(28, s + 1))}><Plus size={15} /></button>{actions}</div>
      <div className="pages" ref={box} tabIndex={-1} onMouseUp={up} style={{ fontSize: size }}><h2>{it.title}</h2>{part ? <Html html={part.html} /> : <p className="empty">The text of this article is not saved here.</p>}
        {pick && <div className="float picks" role="toolbar" aria-label="Selected text" style={{ left: pick.x, top: pick.y }} onMouseDown={e => e.preventDefault()}><button className="make" onClick={() => { onQuote(pick.text); setPick(null) }}><Layers size={14} />Make card</button><button onClick={() => { onDraft(pick.text); setPick(null) }}><Sparkles size={14} />Draft cards</button></div>}</div>
    </section>
  )
}

export function Divider({ share, onShare }: { share: number; onShare: (n: number) => void }) {
  const move = (e: React.PointerEvent) => { const el = e.currentTarget as HTMLElement; if (!el.hasPointerCapture(e.pointerId)) return; const r = el.parentElement!.getBoundingClientRect(); onShare((e.clientX - r.left) / r.width) }
  return <div className="divider" role="separator" aria-orientation="vertical" aria-label="Resize the note and the article" aria-valuemin={20} aria-valuemax={80} aria-valuenow={Math.round(share * 100)} tabIndex={0} title="Drag to resize. Double-click for half and half."
    onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={move} onDoubleClick={() => onShare(0.5)} onKeyDown={e => { const by = e.key === 'ArrowLeft' ? -0.05 : e.key === 'ArrowRight' ? 0.05 : 0; if (by) { e.preventDefault(); onShare(share + by) } }} />
}

export function ReaderPage({ id, q, onCard, settings, change }: { id: number; q: URLSearchParams; onCard: (d: NoteDraft) => void; settings: Settings; change: (s: Partial<Settings>) => void }) {
  const [it, , error] = useData(() => api.item(id), [id]), [marks, reload] = useData(() => api.marks(id), [id])
  const [fileId, setFileId] = useState(() => { const f = +(q.get('file') ?? 0), [page, part] = (q.get('at') ?? '').split('_').map(Number); if (f && page) { places.set(f, { page, part }); resume.add(f) } return f })
  const [spot, setSpot] = useState<Spot | null>(null), [jump, setJump] = useState<{ id: number } | null>(null), [draft, setDraft] = useState<string | null>(null)
  const { screens } = reader.use(), { on } = screenful.use()
  useEffect(() => fromOther(n => { if (n.kind !== 'show' || n.item !== id) return; setFileId(n.file); if (n.spot) setSpot({ ...n.spot }); if (n.mark) setJump({ id: n.mark }) }), [id])
  useEffect(() => { if (it) document.title = it.title || 'Attending' }, [it?.title])
  const actions = <>
    {screens > 1 && <button onClick={() => attempt(native.readerSwap())} title="Put the article where the note is, and the note here"><ArrowLeftRight size={14} />Swap screens</button>}
    <button onClick={() => attempt(native.readerClose())} title="Close this window and show the article beside the note again"><PanelRightClose size={14} />Put back</button>
    <button className="tool" aria-label={on ? 'Exit full screen' : 'Full screen'} title={on ? 'Exit full screen' : 'Full screen'} onClick={() => attempt(native.fullScreen('reader', !on))}>{on ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button></>
  const file = it?.files.find(f => f.id === fileId)
  return <div className="readerpage">
    {it && marks && (!fileId || file) ? <Article it={it} files={it.files} file={file} marks={marks} reload={reload} spot={spot} jump={jump} big actions={actions} onCard={onCard} onDraft={setDraft} /> : (error || it) && <section className="pdf"><div className="bar"><span className="grow" />{actions}</div><p className="empty">{error || 'This PDF is no longer in your library.'}</p></section>}
    {draft && it && <DraftDialog itemId={id} title={it.title} text={draft} settings={settings} change={change} onClose={() => setDraft(null)} />}
  </div>
}
