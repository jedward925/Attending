import { useEffect, useMemo, useRef, useState } from 'react'
import { AppWindow, ArrowLeft, ArrowLeftRight, BookOpenCheck, Columns2, FileText, Maximize2, Minimize2, PanelRightClose, X, Pin, PinOff, Plus, Sparkles, Trash2, Wand2, Play } from 'lucide-react'
import { kindOf, wordsOf } from '../core/taxonomy.ts'
import { strip } from '../core/util.ts'
import type { Item, Mark, Source } from '../core/types.ts'
import { ai, api, attempt, go, native, pending, refresh, tellOther, toast, typing, useData } from './api.ts'
import { Confirm, Dialog, KindIcon, plural, Seg, Specialty, Systems, Tags } from './ui.tsx'
import { RichText } from './editor.tsx'
import { places, readPdf } from './pdf.tsx'
import { Article, Divider, markCard, reader, screenful } from './desk.tsx'
import { Branches, Chooser, Companion, keepBeside, noteFor, Saved, Title, useEntry, type Mate } from './entry.tsx'
import type { Settings } from '../core/core.ts'
import { DraftDialog, drafting, useAi } from './ai.tsx'
import { ANSWERS, because, filling, fillingAll, Matches, Peek, startFill } from './beside.tsx'
import type { NoteDraft } from './noteform.tsx'
import { ReviewState, SavePdf } from './review.tsx'
import { swapTag } from './reading.tsx'
import { Recap, StudyPick } from './papers.tsx'
import { Guidance } from './guidance.tsx'
import { MarkList } from './marks.tsx'
import { lacksPaper } from '../core/where.ts'
import { Attached, Missing } from './missing.tsx'
import { PageState } from './webpage.tsx'
import { STUDIES } from '../core/studies.ts'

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

type Layout = 'note' | 'both' | 'article'
const LAYOUTS: [Layout, string][] = [['note', 'Note'], ['both', 'Side by side'], ['article', 'Article']]
let carried = false
const half = (n: number) => Math.min(0.8, Math.max(0.2, n || 0.5))

export function ItemPage({ id, q, onCard, settings, change }: { id: number; q: URLSearchParams; onCard: (d: NoteDraft) => void; settings: Settings; change: (s: Partial<Settings>) => void }) {
  const [draft, setDraft] = useState<{ text?: string; of: Item } | null>(null)
  const busy = drafting.use()
  const { it, loaded, reload, error, state, edit, flush } = useEntry(id)
  const [fileId, setFileId] = useState(0)
  const [cards] = useData(() => api.browse(`item:${id}`), [id])
  const [near] = useData(() => api.near(id), [id]), model = useAi(), fills = filling.use(), all = fillingAll.use()
  const [marks, reloadMarks] = useData(() => api.marks(id), [id]), [jump, setJump] = useState<{ id: number } | null>(null), [drop, setDrop] = useState(0)
  const [peek, setPeek] = useState(0), [shown, setShown] = useState(false), [sure, setSure] = useState(false), [every, setEvery] = useState(0)
  const [desk, setDesk] = useState(false), [layout, setLayout] = useState<Layout>('both'), [share, setShare] = useState(() => half(+(localStorage.getItem('share') ?? 0.5))), ours = useRef(false), page = useRef<HTMLDivElement>(null)
  const out = reader.use(), filled = screenful.use().on, popped = out.item === id, wasOut = useRef(popped)
  const [mate, setMate] = useState<number | null>(null), [mated, setMated] = useState<Mate | null>(null), [choosing, setChoosing] = useState(false), input = useRef<HTMLInputElement>(null)
  const reads = it?.kind === 'case' || it?.kind === 'article'
  const free = model?.ready && model.provider === 'local'
  useEffect(() => { if (loaded?.waiting && free && !loaded.trashed && !filling.get().tried.includes(id) && !fillingAll.get().job) startFill(id) }, [loaded, free, all.job])
  const line = q.get('line') ?? '', fill = loaded?.fills.find(f => f.key === line.slice(0, line.lastIndexOf('.')))?.lines[+line.slice(line.lastIndexOf('.') + 1)]
  const spot = useMemo(() => fill ? { page: fill.page, quote: fill.quote } : null, [q, fill?.quote])
  useEffect(() => { if (!spot) return; setPeek(0); if (popped) tellOther({ kind: 'show', item: id, file: out.file, spot }); else setLayout(l => l === 'note' ? 'both' : l) }, [spot])
  const split = (n: number) => { setShare(half(n)); localStorage.setItem('share', String(half(n))) }
  const arrange = (l: Layout) => { setLayout(l); if (l === 'both') split(0.5) }
  const pair = (n: number) => { setMate(n); keepBeside(id, n); setChoosing(false); setPeek(0); setLayout(l => l === 'article' ? 'both' : l) }
  const enter = async () => { const had = carried; carried = false; if (peek && reads) pair(peek); setLayout('both'); setDesk(true); if (await attempt(native.fullScreen('main', true)) === false || had) ours.current = true }
  const leave = () => { setDesk(false); if (ours.current) attempt(native.fullScreen('main', false)); ours.current = false }
  useEffect(() => () => { if (ours.current && !reader.get().item) native.fullScreen('main', false) }, [])
  useEffect(() => { if (wasOut.current && !popped) { setLayout('both'); reloadMarks() } wasOut.current = popped }, [popped])
  useEffect(() => { if (desk) page.current?.scrollTo(0, 0) }, [desk])
  useEffect(() => { const w = +(q.get('with') ?? 0); if (w) { history.replaceState(null, '', '#/item/' + id); pair(w); enter() } }, [q])
  useEffect(() => { if (!desk || !reads || mate !== null || !near || !it) return; let on = true; noteFor(it, near).then(n => { if (on) setMate(m => m ?? n) }); return () => { on = false } }, [desk, reads, mate, near])
  useEffect(() => {
    if (!desk) return
    const f = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') { e.preventDefault(); if (typing(e)) (e.target as HTMLElement).blur(); else leave() }
      const l = e.metaKey && !e.shiftKey && !e.altKey ? LAYOUTS[+e.key - 1] : undefined
      if (l && !popped) { e.preventDefault(); arrange(l[0]) }
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [desk, popped])
  if (error) return <div className="page-body"><p className="empty">{error}</p></div>
  if (!it || !loaded || it.id !== id) return null
  const file = loaded.files.find(f => f.id === fileId) ?? loaded.files[0]
  const under = (sel: string) => !!getSelection()?.anchorNode?.parentElement?.closest(sel), about = () => paired && mated?.it.id === mate && !(under('.words') && getSelection()?.toString().trim()) ? mated!.it : it
  const make = () => { const text = getSelection()?.toString().trim() ?? '', inside = under('.entry, .words'), of = about(); onCard({ itemId: of.id, systems: of.systems, specialty: of.specialty, ...(text && inside ? { type: 'cloze', fields: { text: `<p>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n+/g, '</p><p>')}</p>` }, quote: '' } : {}) }) }
  const cardOf = (m: Mark, step = '', more?: () => void) => markCard(it, loaded.files, m, onCard, reloadMarks, step, more)
  const cardsFrom = (l: Mark[], i = 0) => { if (l[i]) cardOf(l[i], l.length > 1 ? `${i + 1} of ${l.length}` : '', i + 1 < l.length ? () => cardsFrom(l, i + 1) : undefined) }
  const removeFile = async (f: number) => { if (popped && out.file === f) native.readerClose(); await attempt(api.removeFile(f)); reload(); reloadMarks() }
  const auto = async () => { const r = await api.suggest([it.topic, ...it.sections.map(s => strip(s.html))].join(' '), it.title); if (!r.systems.length && !r.specialty) return toast('There is not enough text to suggest from yet.'); edit({ systems: r.systems.length ? r.systems : it.systems, specialty: r.specialty || it.specialty }) }
  const trash = async () => { if (popped) native.readerClose(); await flush(); await attempt(api.trashItem(id, true)); refresh(); go('library'); toast('Moved to trash', { label: 'Undo', run: async () => { await attempt(api.trashItem(id, false)); refresh(); go('item/' + id) } }) }
  const attach = async (f?: File) => { if (!f) return; const had = lacks; if (had) await flush(); const r = await addPdf(id, f); if (r && !it.title && r.title) edit({ title: r.title }); reload(); if (had) { refresh(); if (r?.text.trim() && free && !fillingAll.get().job) startFill(id) } }
  const web = it.source.study === 'web' && it.sections.some(s => s.key === 'fulltext')
  const reading = reads, lacks = lacksPaper(it, loaded.files.length), busyFill = fills.jobs[id], auto1 = loaded.fills.filter(f => f.state === 'filled'), found = near ?? []
  const covered = (key: string) => it.kind === 'case' && it.tags.includes('to-read') && !shown && ANSWERS.includes(key) && auto1.some(f => f.key === key)
  const refill = async () => { await flush(); await attempt(api.clearFill(id, true)); startFill(id) }
  const wipe = async () => { await flush(); await attempt(api.clearFill(id, false)); refresh() }
  const recap = it.tags.includes('read') ? loaded.fills.find(f => f.key === 'recap')?.lines ?? [] : []
  const finish = async () => { edit({ tags: swapTag(it.tags, 'to-read', 'read') }); filling.set({ tried: filling.get().tried.filter(x => x !== id) }); await flush(); refresh() }
  const askFill = () => free ? refill() : setSure(true)
  const s0 = loaded.source, cited = [web ? s0.authors : s0.authors && s0.authors.split(', ')[0] + (s0.authors.includes(',') ? ' and others' : ''), s0.journal, s0.year].filter(Boolean).join(', ')
  const text = !file && reading && !!wordsOf(it.sections), readable = !!file || text, paired = desk && reading && readable && mate !== 0, pane = !popped && (!!file || (desk && text)), only = desk && pane && layout !== 'both' ? layout : ''
  const parts = [...(reading && (desk || popped) && !it.sections.some(s => s.key === 'notes') ? [{ key: 'notes', label: 'Notes', html: '' }] : []), ...it.sections].filter(s => file || !text || !(desk || popped) || (s.key !== 'fulltext' && s.key !== 'abstract')).sort((a, b) => desk ? +(b.key === 'notes') - +(a.key === 'notes') : 0)
  const empty = (key: string) => lacks && every !== id && kindOf(it.kind).sections().some(s => s.key === key) && [loaded, it].every(x => !x.sections.some(s => s.key === key && (strip(s.html).trim() || /<(img|table)/.test(s.html)))), hidden = parts.filter(s => empty(s.key)).length
  const popOut = async () => { await flush(); const p = places.get(file?.id ?? 0); setDesk(true); const r = await attempt(native.readerOpen(id, file?.id ?? 0, p ? `${p.page}_${p.part.toFixed(4)}` : '')); ours.current = !!r?.two && (ours.current || !r.was) }
  const pickNote = (n: number) => { if (desk) return pair(n); setPeek(p => p === n ? 0 : n) }
  const beside = async (n: number) => { if (reading) { pair(n); return enter() } await flush(); carried = ours.current; ours.current = false; go(`item/${n}?with=${id}`) }
  const side = !!peek || (!desk && !file && it.kind !== 'review' && found.length > 0)
  const source = file ? 'the PDF' : lacks ? 'the abstract' : 'the paper'
  const saved = <Saved state={state} />
  const readBtn = (it.kind === 'article' || it.kind === 'case') && (it.tags.includes('read') ? null : <button onClick={finish}><BookOpenCheck size={15} />Mark as read</button>)
  const cardBtns = <><button onMouseDown={e => e.preventDefault()} onClick={make} title="Select text first to start from it"><Plus size={15} />Make card</button><button disabled={!!busy.job} onMouseDown={e => e.preventDefault()} onClick={async () => { const t = getSelection()?.toString().trim() ?? '', text = t.length > 60 && under('.entry, .words') ? t : undefined, of = about(); await Promise.all([...pending].map(f => f())); setDraft({ text, of }) }} title="The model writes cards for you to approve"><Sparkles size={15} />{busy.job ? 'Drafting…' : 'Draft cards'}</button></>
  const fullBtn = <button onClick={enter} title={readable && !popped ? 'Fill the screen with the article and one of your notes' : 'Fill the screen with this entry'}><Maximize2 size={14} />Full screen</button>
  const outBtn = <button className={desk ? '' : 'icon'} aria-label="Open the article in a second window" title={out.screens > 1 ? 'Put the article on your other screen' : 'Open the article in a second window'} onClick={popOut}><AppWindow size={15} />{desk && 'Second window'}</button>
  const articleBtn = !reading && it.kind !== 'review' && <button onClick={() => setChoosing(true)} title="Read an article on one side and keep this on the other"><Columns2 size={14} />Article beside</button>
  const backBtn = <button onClick={() => attempt(native.readerClose())}><PanelRightClose size={14} />Put back</button>
  return (
    <div className={'item' + (desk ? ' desk' : '') + (only && ' only-' + only) + (pane ? ' with-pdf' : peek ? ' with-peek' : side ? ' with-side' : '')} style={{ '--a': share + 'fr', '--b': 1 - share + 'fr' } as React.CSSProperties}>
      {desk && <header className="deskbar"><div className="row">{paired ? mated?.it.id === mate && <Saved state={mated!.state} /> : saved}</div>
        {pane ? <Seg label="What to show" value={layout} onChange={arrange} options={LAYOUTS} /> : popped ? <div className="row"><span className="quiet clip">The article is in its own window</span>{out.screens > 1 && <button onClick={() => attempt(native.readerSwap())}><ArrowLeftRight size={14} />Swap screens</button>}{backBtn}</div> : <span>{articleBtn}</span>}
        <div className="row">{only !== 'article' && <>{readBtn}{cardBtns}</>}{pane && outBtn}<button onClick={leave} aria-label={filled ? 'Exit full screen' : 'Exit'} title={filled ? 'Exit full screen (Esc)' : 'Exit (Esc)'}><Minimize2 size={14} />Exit</button></div></header>}
      {paired ? mate === null ? <div className="entry" /> : mate < 0 ? <div className="entry"><h2 className="choosehead">Choose a note to keep beside this article</h2><Chooser it={it} near={found} onPick={pair} onOwn={() => pair(0)} /></div> : <Companion key={mate} id={mate} tell={setMated} onChange={() => setChoosing(true)} /> : <div className="entry" ref={page} onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }} onDrop={e => { const f = [...e.dataTransfer.files].find(x => x.type === 'application/pdf'); if (f) { e.preventDefault(); attach(f) } }}>
        {desk && reading && readable && <div className="row apart which"><span>The article’s own page</span><button onClick={() => setChoosing(true)}><ArrowLeftRight size={14} />Use a separate note</button></div>}
        <div className="row apart toprow">
          <button className="plain" onClick={() => history.length > 1 ? history.back() : go('library')}><ArrowLeft size={16} />Back</button>{!desk && saved}
          <div className="row">
            {readBtn}{it.kind === 'review' && <SavePdf title={it.title} flush={flush} />}
            {cardBtns}
            {articleBtn}{!pane && fullBtn}{!pane && readable && !popped && outBtn}
            <button className="icon" aria-label={it.pinned ? 'Unpin' : 'Pin to top'} title={it.pinned ? 'Unpin' : 'Pin to top'} onClick={() => edit({ pinned: !it.pinned })}>{it.pinned ? <PinOff size={16} /> : <Pin size={16} />}</button>
            <button className="icon" aria-label="Move to trash" title="Move to trash" onClick={trash}><Trash2 size={16} /></button></div>
        </div>
        {popped && !desk && <div className="notice row wrap"><span className="grow">The article is open in its own window.</span>{backBtn}</div>}
        {it.trashed && <p className="notice">This entry is in the trash. <button onClick={async () => { await attempt(api.trashItem(id, false)); reload() }}>Restore</button></p>}
        {it.kind === 'review' && <ReviewState id={id} flush={flush} reload={reload} />}
        <div className="kindline"><KindIcon kind={it.kind} size={15} />{web ? STUDIES.web.name : kindOf(it.kind).name}{reading && !lacks && (file || it.sections.some(s => s.key === 'fulltext' && s.html)) && <Attached pdf={!!file} />}</div>
        <Title it={it} edit={edit} />
        <div className="meta"><Systems value={it.systems} onChange={systems => edit({ systems })} /><Specialty value={it.specialty} onChange={specialty => edit({ specialty })} />{reading && <StudyPick value={it.source.study ?? loaded.study} onChange={study => edit({ source: { ...it.source, study } })} />}
          <button className="chip" onClick={auto} title="Fill in organ system and specialty from the text"><Wand2 size={13} />Suggest</button><Tags value={it.tags} onChange={tags => edit({ tags })} /></div>
        {(it.kind === 'article' || (it.kind === 'case' && Object.keys(it.source).some(k => k !== 'notion' && k !== 'study'))) && <details className="cite" open={!cited}><summary>{cited || 'Where it was published'}</summary><div className="source">{SOURCE.filter(([k]) => !web || (k !== 'doi' && k !== 'pmid')).map(([k, n]) => <label key={k}>{web && k === 'journal' ? 'Website' : n}<input value={it.source[k] ?? ''} onChange={e => edit({ source: { ...it.source, [k]: e.target.value } })} /></label>)}</div></details>}
        {lacks && !it.trashed && <Missing it={it} onAdd={() => input.current?.click()} />}
        {it.kind === 'article' && loaded.title && <Guidance title={loaded.title} pmid={s0.pmid} year={s0.year} />}
        {recap.length > 0 && <section className="recap" aria-label="In short"><div className="row apart"><h2>In short</h2><button className="icon" aria-label="Remove this summary" title="Remove this summary" onClick={async () => { await attempt(api.dropRecap(id)); refresh() }}><X size={15} /></button></div><Recap id={id} lines={recap} file={!!file} /></section>}
        {it.kind === 'case' && !file && <p className="notice small">Leave out names, dates, record numbers and anything else that could identify a patient.</p>}
        {reading && busyFill && <div className="notice row"><progress value={busyFill.done} max={busyFill.of} aria-label="Filling in the sections" /><span className="grow">{busyFill.done && busyFill.done === busyFill.of - 1 ? 'Checking each line against the paper' : 'Reading the paper and filling in the sections'}</span><button onClick={() => ai.cancel(busyFill.job)}>Stop</button></div>}
        {reading && !busyFill && loaded.waiting && model?.ready && <div className="notice row wrap"><span className="grow">{all.job ? 'This one is in line to be filled in.' : `The model can fill this in from ${source}.`}</span>{!all.job && <button onClick={() => free ? startFill(id) : setSure(true)}><Sparkles size={15} />Fill in</button>}</div>}
        {reading && !busyFill && auto1.length > 0 && <div className="notice row wrap"><span className="grow">Written by the model from {source}. Click {auto1.some(f => f.lines.some(l => l.page)) ? 'a page number' : '“source”'} to see the sentence behind a line.</span><div className="row"><button onClick={wipe}>Clear</button><button disabled={!model?.ready} onClick={askFill}>Fill in again</button></div></div>}
        {reading && !lacks && !busyFill && !auto1.length && !loaded.waiting && loaded.fills.some(f => f.state === 'none' && f.key !== 'recap') && model?.ready && <div className="notice row wrap"><span className="grow">Some sections are empty.</span><button onClick={askFill}><Sparkles size={15} />Fill in from {source}</button></div>}
        {fill && !file && <blockquote className="quote">{fill.quote}</blockquote>}
        {reading && (file || desk || popped) && found.length > 0 && <div className="mine"><h3>Your notes on this</h3><div className="chips">{found.map(m => <button key={m.id} className={'chip' + (peek === m.id ? ' on' : '')} aria-pressed={peek === m.id} title={because(m)} onClick={() => pickNote(m.id)}><KindIcon kind={m.kind} size={14} />{m.title}</button>)}</div></div>}
        <PageState it={it} files={loaded.files} flush={flush} onMade={(n, old) => { setFileId(n); if (popped && out.file === old) tellOther({ kind: 'show', item: id, file: n }) }} />
        {it.kind === 'schema' && <Branches it={it} edit={edit} />}
        {parts.filter(s => !empty(s.key)).map(s => covered(s.key) ? s.key === it.sections.find(x => covered(x.key))!.key && <div className="cover" key="cover"><p>The differential, diagnosis and teaching points are filled in. They stay hidden while this case is on your reading list.</p><button onClick={() => setShown(true)}>Show them</button></div> : <section key={id + s.key} className={'part' + (s.key === 'notes' && reading ? ' mynotes' : '')}>{parts.length > 1 && <h2>{s.label}{auto1.some(f => f.key === s.key) && <small>From {source}</small>}{web && s.key === 'fulltext' && <small>You can edit this</small>}</h2>}<RichText html={s.html} label={s.label} placeholder={s.key === 'notes' && reading ? 'Type your notes here' : parts.length > 1 ? '' : 'Start writing'} onChange={html => edit({ parts: { [s.key]: html } })} /></section>)}
        {hidden > 0 && <p className="quiet small">{plural(hidden, 'empty section')} hidden until the article is attached. <button className="plain" onClick={() => setEvery(id)}>Show {hidden === 1 ? 'it' : 'them'}</button></p>}
        <MarkList marks={marks ?? []} files={loaded.files} onJump={m => { if (popped) return tellOther({ kind: 'show', item: id, file: m.fileId, mark: m.id }); if (only === 'note') setLayout('both'); setFileId(m.fileId); setPeek(0); setJump({ id: m.id }) }} onCard={m => cardOf(m)} onAll={cardsFrom} />
        <footer className="related">
          <div><h3>Files</h3>{loaded.files.map(f => <div className="row" key={f.id}><button className="plain" onClick={() => { setFileId(f.id); if (popped) tellOther({ kind: 'show', item: id, file: f.id }) }}><FileText size={15} />{f.name}</button><button className="icon" aria-label={`Remove ${f.name}`} onClick={() => marks?.some(m => m.fileId === f.id) ? setDrop(f.id) : removeFile(f.id)}><Trash2 size={14} /></button></div>)}
            <button onClick={() => input.current?.click()}><Plus size={15} />Add PDF</button><input ref={input} type="file" accept="application/pdf" hidden onChange={e => { attach(e.target.files?.[0]); e.target.value = '' }} /></div>
          <div><h3>Cards from this entry</h3>{cards?.rows.slice(0, 8).map(c => <button className="plain clip" key={c.id} onClick={() => onCard({ id: c.note_id })}>{c.question}</button>)}
            {cards && cards.total > 0 ? <div className="row"><button onClick={() => go(`study?item=${id}`)}><Play size={14} />Study these</button><button onClick={() => go(`browse?q=item:${id}`)}>See {plural(cards.total, 'card')}</button></div> : <p className="quiet">None yet.</p>}</div>
          <div><h3>Linked from</h3>{loaded.backlinks.map(b => <button className="plain clip" key={b.id} onClick={() => go('item/' + b.id)}><KindIcon kind={b.kind} size={15} />{b.title || 'Untitled'}</button>)}{!loaded.backlinks.length && <p className="quiet">No other entry links here.</p>}</div>
        </footer>
      </div>}
      {pane && <Divider share={share} onShare={split} />}
      {pane && <div className="pane"><Article it={it} files={loaded.files} file={file} marks={marks ?? []} reload={reloadMarks} spot={spot} jump={jump} big={only === 'article'} actions={!desk && <>{fullBtn}{outBtn}</>} onCard={onCard} onDraft={text => setDraft({ text, of: it })} />{peek > 0 && !desk && <Peek id={peek} onClose={() => setPeek(0)} onBeside={() => beside(peek)} />}</div>}
      {!pane && side && <aside className="beside" aria-label="Related entries">{peek ? <Peek id={peek} onClose={() => setPeek(0)} onBeside={reading && !readable ? undefined : () => beside(peek)} /> : reading ? <Matches title="Your notes on this" list={found} onPick={setPeek} /> : <><Matches title="Related cases" list={found.filter(m => m.kind === 'case')} onPick={setPeek} /><Matches title="Related articles" list={found.filter(m => m.kind === 'article')} onPick={setPeek} /></>}</aside>}
      {sure && <Confirm title="Fill this in with your connected service?" body="The text of this paper, and sometimes your notes on it, will be sent to the service you connected. It may charge you for it. The free model does this on your Mac at no cost." action="Send and fill in" onClose={() => setSure(false)} onYes={refill} />}
      {drop > 0 && <Confirm title="Remove this PDF?" body="Your highlights and comments on it will be deleted too. Cards you made from them stay." action="Remove" onClose={() => setDrop(0)} onYes={() => removeFile(drop)} />}
      {choosing && <Dialog title={reading ? 'Choose a note to keep beside this article' : 'Choose an article to read beside this'} onClose={() => setChoosing(false)}><Chooser it={it} near={found} papers={!reading} onPick={reading ? pair : beside} onOwn={reading ? () => pair(0) : undefined} /></Dialog>}
      {draft && <DraftDialog itemId={draft.of.id} title={draft.of.title} text={draft.text} settings={settings} change={change} onClose={() => setDraft(null)} />}
    </div>
  )
}
