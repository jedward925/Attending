import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, BookOpenCheck, FileText, Pin, PinOff, Plus, Sparkles, Trash2, Wand2, Play } from 'lucide-react'
import { kindOf } from '../core/taxonomy.ts'
import { strip } from '../core/util.ts'
import type { Item, Source } from '../core/types.ts'
import { api, attempt, go, refresh, toast, useData } from './api.ts'
import { KindIcon, plural, Specialty, Systems, Tags } from './ui.tsx'
import { RichText } from './editor.tsx'
import { TreeEditor } from './tree.tsx'
import { PdfView, readPdf } from './pdf.tsx'
import type { Settings } from '../core/core.ts'
import { DraftDialog, drafting } from './ai.tsx'
import type { NoteDraft } from './noteform.tsx'
import { ReviewState, SavePdf } from './review.tsx'
import { swapTag } from './reading.tsx'

export const pending = new Set<() => Promise<unknown>>()

export async function addPdf(itemId: number, f: File) {
  const id = await attempt(async () => api.attach(itemId, f.name, new Uint8Array(await f.arrayBuffer())))
  if (!id) return null
  const it = await api.item(itemId), row = it.files.find(x => x.id === id)!
  const r = await readPdf(row).catch(() => null)
  if (!r) toast('The PDF was saved, but its text could not be read for search.')
  else if (!r.text.trim()) toast('The PDF was saved. It looks like a scan, so its text is not searchable.')
  return r
}

const SOURCE: [keyof Source, string][] = [['authors', 'Authors'], ['journal', 'Journal'], ['year', 'Year'], ['doi', 'DOI'], ['pmid', 'PubMed ID'], ['url', 'Web address']]

export function ItemPage({ id, onCard, settings, change }: { id: number; onCard: (d: NoteDraft) => void; settings: Settings; change: (s: Partial<Settings>) => void }) {
  const [draft, setDraft] = useState<{ text?: string } | null>(null)
  const busy = drafting.use()
  const [loaded, reload, error] = useData(() => api.item(id), [id])
  const [it, setIt] = useState<Item | null>(null)
  const [state, setState] = useState<'saved' | 'saving' | 'failed'>('saved')
  const [fileId, setFileId] = useState(0), [branch, setBranch] = useState(false)
  const [cards] = useData(() => api.browse(`item:${id}`), [id])
  const patch = useRef<Partial<Item>>({}), timer = useRef(0), input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (loaded) setIt(x => x?.id === id ? { ...loaded, ...patch.current } : loaded) }, [loaded])
  const flush = async () => {
    clearTimeout(timer.current)
    const p = patch.current
    if (!Object.keys(p).length) return
    patch.current = {}
    try { await api.saveItem({ id, ...p }); setState('saved') } catch (e) { patch.current = { ...p, ...patch.current }; setState('failed') }
  }
  useEffect(() => { const f = flush; pending.add(f); const b = () => { f() }; addEventListener('beforeunload', b); addEventListener('blur', b); return () => { pending.delete(f); removeEventListener('beforeunload', b); removeEventListener('blur', b); f().then(refresh) } }, [id])
  const edit = (p: Partial<Item>) => { patch.current = { ...patch.current, ...p }; setIt(x => x && { ...x, ...p }); setState('saving'); clearTimeout(timer.current); timer.current = window.setTimeout(flush, 500) }
  if (error) return <div className="page-body"><p className="empty">{error}</p></div>
  if (!it || !loaded || it.id !== id) return null
  const file = loaded.files.find(f => f.id === fileId) ?? loaded.files[0]
  const defaults = { itemId: id, systems: it.systems, specialty: it.specialty }
  const make = () => { const s = getSelection(), text = s?.toString().trim() ?? ''; const inside = !!s?.anchorNode?.parentElement?.closest('.entry'); onCard({ ...defaults, ...(text && inside ? { type: 'cloze', fields: { text: `<p>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n+/g, '</p><p>')}</p>` }, quote: '' } : {}) }) }
  const auto = async () => { const r = await api.suggest([it.topic, ...it.sections.map(s => strip(s.html))].join(' '), it.title); if (!r.systems.length && !r.specialty) return toast('There is not enough text to suggest from yet.'); edit({ systems: r.systems.length ? r.systems : it.systems, specialty: r.specialty || it.specialty }) }
  const trash = async () => { await flush(); await attempt(api.trashItem(id, true)); refresh(); go('library'); toast('Moved to trash', { label: 'Undo', run: async () => { await attempt(api.trashItem(id, false)); refresh(); go('item/' + id) } }) }
  const attach = async (f?: File) => { if (!f) return; const r = await addPdf(id, f); if (r && !it.title && r.title) edit({ title: r.title }); reload() }
  return (
    <div className={'item' + (file ? ' with-pdf' : '')}>
      <div className="entry" onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }} onDrop={e => { const f = [...e.dataTransfer.files].find(x => x.type === 'application/pdf'); if (f) { e.preventDefault(); attach(f) } }}>
        <div className="row apart toprow">
          <button className="plain" onClick={() => history.length > 1 ? history.back() : go('library')}><ArrowLeft size={16} />Back</button>
          <div className="row"><span className={'quiet small ' + state} aria-live="polite">{state === 'saved' ? 'Saved' : state === 'saving' ? 'Saving…' : 'Not saved. Will retry when you type.'}</span>
            {(it.kind === 'article' || it.kind === 'case') && (it.tags.includes('read') ? null : <button onClick={() => edit({ tags: swapTag(it.tags, 'to-read', 'read') })}><BookOpenCheck size={15} />Mark as read</button>)}{it.kind === 'review' && <SavePdf title={it.title} flush={flush} />}
            <button onMouseDown={e => e.preventDefault()} onClick={make} title="Select text first to start from it"><Plus size={15} />Make card</button>
            <button disabled={!!busy.job} onMouseDown={e => e.preventDefault()} onClick={async () => { const s = getSelection(), t = s?.toString().trim() ?? ''; await flush(); setDraft({ text: t.length > 60 && s?.anchorNode?.parentElement?.closest('.entry') ? t : undefined }) }} title="The model writes cards for you to approve"><Sparkles size={15} />{busy.job ? 'Drafting…' : 'Draft cards'}</button>
            <button className="icon" aria-label={it.pinned ? 'Unpin' : 'Pin to top'} title={it.pinned ? 'Unpin' : 'Pin to top'} onClick={() => edit({ pinned: !it.pinned })}>{it.pinned ? <PinOff size={16} /> : <Pin size={16} />}</button>
            <button className="icon" aria-label="Move to trash" title="Move to trash" onClick={trash}><Trash2 size={16} /></button></div>
        </div>
        {it.trashed && <p className="notice">This entry is in the trash. <button onClick={async () => { await attempt(api.trashItem(id, false)); reload() }}>Restore</button></p>}
        {it.kind === 'review' && <ReviewState id={id} flush={flush} reload={reload} />}
        <div className="kindline"><KindIcon kind={it.kind} size={15} />{kindOf(it.kind).name}</div>
        <textarea className="title" rows={1} aria-label="Title" placeholder={it.kind === 'schema' ? 'Name the problem' : it.kind === 'script' ? 'Name the disease' : 'Title'} autoFocus={!it.title} value={it.title} onChange={e => edit({ title: e.target.value.replace(/\n/g, ' ') })} />
        <div className="meta"><Systems value={it.systems} onChange={systems => edit({ systems })} /><Specialty value={it.specialty} onChange={specialty => edit({ specialty })} />
          <button className="chip" onClick={auto} title="Fill in organ system and specialty from the text"><Wand2 size={13} />Suggest</button><Tags value={it.tags} onChange={tags => edit({ tags })} /></div>
        {(it.kind === 'article' || (it.kind === 'case' && Object.keys(it.source).some(k => k !== 'notion'))) && <div className="source">{SOURCE.map(([k, n]) => <label key={k}>{n}<input value={it.source[k] ?? ''} onChange={e => edit({ source: { ...it.source, [k]: e.target.value } })} /></label>)}</div>}
        {it.kind === 'case' && <p className="notice small">Leave out names, dates, record numbers and anything else that could identify a patient.</p>}
        {it.kind === 'schema' && (it.tree.length || branch || !it.sections.some(s => s.html) ? <TreeEditor tree={it.tree} onChange={tree => edit({ tree })} /> : <div className="treebtn"><button onClick={() => setBranch(true)}><Plus size={15} />Add a branching diagram</button></div>)}
        {it.sections.map((s, i) => <section key={id + s.key} className="part">{it.sections.length > 1 && <h2>{s.label}</h2>}<RichText html={s.html} label={s.label} placeholder={it.sections.length > 1 ? '' : 'Start writing'} onChange={html => { const now = (patch.current.sections ?? it.sections).map((x, k) => k === i ? { ...x, html } : x); edit({ sections: now }) }} /></section>)}
        <footer className="related">
          <div><h3>Files</h3>{loaded.files.map(f => <div className="row" key={f.id}><button className="plain" onClick={() => setFileId(f.id)}><FileText size={15} />{f.name}</button><button className="icon" aria-label={`Remove ${f.name}`} onClick={async () => { await attempt(api.removeFile(f.id)); reload() }}><Trash2 size={14} /></button></div>)}
            <button onClick={() => input.current?.click()}><Plus size={15} />Add PDF</button><input ref={input} type="file" accept="application/pdf" hidden onChange={e => { attach(e.target.files?.[0]); e.target.value = '' }} /></div>
          <div><h3>Cards from this entry</h3>{cards?.rows.slice(0, 8).map(c => <button className="plain clip" key={c.id} onClick={() => onCard({ id: c.note_id })}>{c.question}</button>)}
            {cards && cards.total > 0 ? <div className="row"><button onClick={() => go(`study?item=${id}`)}><Play size={14} />Study these</button><button onClick={() => go(`browse?q=item:${id}`)}>See {plural(cards.total, 'card')}</button></div> : <p className="quiet">None yet.</p>}</div>
          <div><h3>Linked from</h3>{loaded.backlinks.map(b => <button className="plain clip" key={b.id} onClick={() => go('item/' + b.id)}><KindIcon kind={b.kind} size={15} />{b.title || 'Untitled'}</button>)}{!loaded.backlinks.length && <p className="quiet">No other entry links here.</p>}</div>
        </footer>
      </div>
      {file && <PdfView key={file.id} file={file} onQuote={(text, page) => onCard({ ...defaults, type: 'cloze', fields: { text: `<p>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`, extra: '' }, quote: `${file.name}, page ${page}` })} onDraft={text => setDraft({ text })} />}
      {draft && <DraftDialog itemId={id} title={it.title} text={draft.text} settings={settings} change={change} onClose={() => setDraft(null)} />}
    </div>
  )
}
