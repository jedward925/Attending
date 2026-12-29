import { useState } from 'react'
import { FileText, Pin, Plus, Search, SquareStack, Trash2, Upload } from 'lucide-react'
import { KINDS, SPECIALTIES, SYSTEMS, kindOf, specialtyName, systemName } from '../core/taxonomy.ts'
import type { ItemKind, ItemSummary } from '../core/types.ts'
import { api, attempt, go, refresh, toast, useData } from './api.ts'
import { ago, Confirm, Dialog, KindIcon, plural, Seg, SystemIcon } from './ui.tsx'
import { addPdf } from './item.tsx'
import { PaperSearch } from './learn.tsx'
import { useAi } from './ai.tsx'
import { fillingAll, startFill, startFillAll } from './beside.tsx'
import { ai } from './api.ts'
import { ByType } from './papers.tsx'
import { CASE, GROUPS } from '../core/studies.ts'


export async function importPdfs(files: File[], preset = {}) {
  let last = 0
  const joined: number[] = []
  for (const f of files) {
    const id = await attempt(api.createItem('article', { title: f.name.replace(/\.pdf$/i, ''), ...preset }))
    if (!id) continue
    const r = await addPdf(id, f)
    if (!r) { if (!(await api.item(id)).files.length) { await api.destroyItem(id); continue } }
    else {
      if (CASE.test(r.text.slice(0, 2500))) await api.retype(id, 'case')
      const s = await api.suggest(r.text.slice(0, 6000), r.title)
      const doi = r.text.slice(0, 8000).match(/\b10\.\d{4,9}\/[^\s"<>]+[^\s"<>.,;)]/)?.[0]
      await api.saveItem({ id, ...(r.title.length > 12 && !/\.(docx?|pdf|indd|tex)$|^microsoft word/i.test(r.title) ? { title: r.title } : {}), ...(!('systems' in preset) ? s : {}), source: doi ? { doi } : {} })
      const to = doi ? await api.settle(id) : id
      if (to !== id) { last = to; joined.push(to); continue }
    }
    last = id
  }
  refresh()
  if (!last) return
  if (joined.length) toast(joined.length === 1 ? 'PDF added to the article you already had' : `${joined.length} PDFs added to articles you already had`)
  if (files.length === 1) { go('item/' + last); if (joined.length) { const s = await ai.status(); if (s.ready && s.provider === 'local' && !fillingAll.get().job) startFill(last) } return }
  if (joined.length < files.length) toast('Articles added')
  const s = await ai.status()
  if (s.ready && s.provider === 'local') startFillAll()
}

export function NewEntry({ onClose, preset }: { onClose: () => void; preset?: object }) {
  const make = async (k: ItemKind) => { const id = await attempt(api.createItem(k, preset)); if (id) { onClose(); refresh(); go('item/' + id) } }
  return <Dialog title="New entry" onClose={onClose}><div className="kinds">{KINDS.filter(k => k.id !== 'review').map(k => <button key={k.id} onClick={() => make(k.id)}><KindIcon kind={k.id} size={22} /><b>{k.name}</b><span>{k.blurb}</span></button>)}</div></Dialog>
}

export function LibraryPage({ q, group, setGroup, onNew }: { q: URLSearchParams; group: 'system' | 'specialty'; setGroup: (g: 'system' | 'specialty') => void; onNew: (preset?: object) => void }) {
  const asked = q.get('kind') || undefined, trashed = q.get('trash') === '1'
  const kind = (asked === 'case' || asked === 'article' ? 'papers' : asked) as ItemKind | 'papers' | undefined, type = asked === 'case' ? 'case' : q.get('type') || undefined
  const system = q.get('system') || undefined, specialty = q.get('specialty') || undefined
  const [sort, setSort] = useState<'modified' | 'title'>('modified')
  const [items] = useData(() => api.items({ kind, system, specialty, trashed, sort }), [kind, system, specialty, trashed, sort])
  const [o] = useData(() => api.overview(), [])
  const [compare, setCompare] = useState<number[]>([])
  const [papers, setPapers] = useState(false)
  const [ask, setAsk] = useState(false)
  const [waiting] = useData(() => api.waiting(), []), model = useAi(), all = fillingAll.use(), [sure, setSure] = useState(false)
  const to = (p: Record<string, string | undefined>) => { const n = new URLSearchParams(Object.entries({ kind, type, system, specialty, ...p }).filter(x => x[1]) as [string, string][]); go('library?' + n) }
  const cats = group === 'system' ? SYSTEMS : SPECIALTIES, cur = group === 'system' ? system : specialty
  const tally = (group === 'system' ? o?.systems : o?.specialties) ?? {}
  const pick = (id?: string) => to(group === 'system' ? { system: id, specialty: undefined } : { specialty: id, system: undefined })
  const title = trashed ? 'Trash' : system ? (system === 'none' ? 'No organ system yet' : systemName(system)) : specialty ? (specialty === 'none' ? 'No specialty yet' : specialtyName(specialty)) : 'Library'
  const preset = { ...(system && system !== 'none' ? { systems: [system] } : {}), ...(specialty && specialty !== 'none' ? { specialty } : {}) }
  const due = cur ? tally[cur]?.due ?? 0 : 0
  const row = (i: ItemSummary) => (
    <div className="entry-row" key={i.id}>
      {kind === 'script' && <input type="checkbox" aria-label={`Compare ${i.title}`} checked={compare.includes(i.id)} onChange={e => setCompare(c => e.target.checked ? [...c, i.id].slice(-3) : c.filter(x => x !== i.id))} />}
      <button onClick={() => go('item/' + i.id)}><KindIcon kind={i.kind} size={19} /><span><b>{i.pinned && <Pin size={13} aria-label="Pinned" />}{i.title || 'Untitled'}</b><small>{i.excerpt || kindOf(i.kind).name}</small></span>
        <span className="side"><small>{i.systems.map(systemName).join(', ')}</small><small>{i.files > 0 && <><FileText size={12} />PDF · </>}{i.lacks && 'Needs PDF · '}{i.cards > 0 && `${plural(i.cards, 'card')} · `}{(i.kind === 'article' || i.kind === 'case') && i.tags.includes('to-read') && !i.lacks ? 'To read' : ago(i.modified)}</small></span></button>
    </div>
  )
  return (
    <div className="split" onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }} onDrop={e => { const f = [...e.dataTransfer.files].filter(x => x.type === 'application/pdf'); if (f.length) { e.preventDefault(); importPdfs(f, preset) } }}>
      <aside className="filter">
        <Seg label="Organize by" value={group} onChange={g => { setGroup(g); to({ system: undefined, specialty: undefined }) }} options={[['system', 'Organ system'], ['specialty', 'Specialty']]} />
        <nav aria-label="Categories">
          <button aria-current={!cur && !trashed} onClick={() => pick()}><SquareStack size={17} strokeWidth={1.75} /><span>Everything</span></button>
          {cats.map(c => <button key={c.id} aria-current={cur === c.id} onClick={() => pick(c.id)}>{group === 'system' && <SystemIcon id={c.id} size={17} />}<span>{c.name}</span><em>{tally[c.id]?.items || ''}</em></button>)}
          {!!(group === 'system' ? o?.none.systems : o?.none.specialties) && <button aria-current={cur === 'none'} onClick={() => pick('none')}><span>Not sorted yet</span><em>{group === 'system' ? o!.none.systems : o!.none.specialties}</em></button>}
          {!!o?.trashed && <button aria-current={trashed} onClick={() => go('library?trash=1')}><Trash2 size={17} strokeWidth={1.75} /><span>Trash</span><em>{o.trashed}</em></button>}
        </nav>
      </aside>
      <div className="page-body">
        <div className="row apart head"><h1>{title}</h1>
          <div className="row">{trashed ? <button className="danger" disabled={!items?.length} onClick={() => setAsk(true)}>Empty trash</button> : <>
            {due > 0 && <button onClick={() => go(`study?${group}=${cur}`)}>Study {due} due</button>}
            <button onClick={() => setPapers(true)}><Search size={15} />Find articles</button>
            <label className="button"><Upload size={15} />Add PDFs<input type="file" accept="application/pdf" multiple hidden onChange={e => { importPdfs([...(e.target.files ?? [])], preset); e.target.value = '' }} /></label>
            <button className="primary" onClick={() => onNew(preset)}><Plus size={16} />New entry</button></>}</div></div>
        {!trashed && <div className="row apart"><div className="tabs" role="group" aria-label="Kind"><button aria-pressed={!kind} onClick={() => to({ kind: undefined, type: undefined })}>All</button>{KINDS.filter(k => k.id !== 'case').map(k => { const v = k.id === 'article' ? 'papers' : k.id; return <button key={v} aria-pressed={kind === v} onClick={() => to({ kind: v, type: undefined })}>{v === 'papers' ? 'Articles and cases' : k.plural}</button> })}</div>
          <label className="inline">Sort <select value={sort} onChange={e => setSort(e.target.value as 'modified')}><option value="modified">Last edited</option><option value="title">Title</option></select></label></div>}
        {!trashed && !cur && (!kind || kind === 'papers') && model?.ready && (all.job || !!waiting?.length) && <div className="notice row wrap">{all.job ? <><progress value={all.done} max={all.of || 1} aria-label="Filling in entries" /><span className="grow">{all.of ? `Filling in ${Math.min(all.done + 1, all.of)} of ${all.of}` : 'Starting'}. You can keep working.</span><button onClick={() => ai.cancel(all.job)}>Stop</button></>
          : <><span className="grow">{plural(waiting!.length, 'case or article', 'cases and articles')} can be filled in or summarized from the paper.</span><button onClick={() => model.provider === 'local' ? startFillAll() : setSure(true)}>Fill them in</button></>}</div>}
        {kind === 'script' && !!items?.length && <p className="quiet">Tick two or three scripts to compare them side by side. {compare.length > 1 && <button onClick={() => go('compare?ids=' + compare.join(','))}>Compare {compare.length}</button>}</p>}
        {kind === 'papers' && !trashed && !!items?.length && <div className="chips types" role="group" aria-label="Type of paper"><button className={'chip' + (type ? '' : ' on')} aria-pressed={!type} onClick={() => to({ type: undefined })}>Every type<em>{items.length}</em></button>{GROUPS.map(g => { const n = items.filter(i => g.types.includes(i.study)).length; return n > 0 && <button key={g.id} className={'chip' + (type === g.id ? ' on' : '')} aria-pressed={type === g.id} onClick={() => to({ type: g.id })}>{g.name}<em>{n}</em></button> })}</div>}
        {kind === 'papers' && !trashed ? <ByType items={(items ?? []).filter(i => !type || GROUPS.find(g => g.id === type)?.types.includes(i.study))} row={row} /> : <div className="list">{items?.map(row)}</div>}
        {items && !items.length && <div className="empty">{trashed ? <p>The trash is empty.</p> : <><p>{cur || kind ? 'Nothing here yet.' : 'Your library is empty. Start with something you saw or read today, or drop a PDF here.'}</p><button onClick={() => onNew(preset)}><Plus size={15} />New entry</button></>}</div>}
      </div>
      {sure && <Confirm title="Fill these in with your connected service?" body={`The text of ${plural(waiting?.length ?? 0, 'paper')} will be sent to the service you connected, sometimes with your notes on it, and it may charge you for it. The free model does this on your Mac at no cost.`} action="Send and fill in" onClose={() => setSure(false)} onYes={startFillAll} />}
      {papers && <PaperSearch onClose={() => setPapers(false)} />}
      {ask && <Confirm title="Empty the trash?" body="These entries and their PDFs will be deleted for good. Cards made from them stay." action="Empty trash" onClose={() => setAsk(false)} onYes={async () => { await attempt(api.emptyTrash()); refresh(); go('library') }} />}
    </div>
  )
}
