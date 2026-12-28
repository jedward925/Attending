import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { marked } from 'marked'
import { Download, Trash2 } from 'lucide-react'
import type { Settings } from '../core/core.ts'
import type { Passage } from '../core/ai/tasks.ts'
import type { Outdated } from '../core/ai/current.ts'
import type { LocalId } from '../core/ai/providers.ts'
import { LEVELS, type Level } from '../core/ai/topics.ts'
import type { AiEvent } from '../electron/ai.ts'
import { ai, api, attempt, go, READER, refresh, toast, useData } from './api.ts'
import { clean, Confirm, Dialog, Html, plural } from './ui.tsx'
import type { NoteDraft } from './noteform.tsx'

const statusEars = new Set<() => void>()
export const statusChanged = () => statusEars.forEach(f => f())
const ears = new Set<(e: AiEvent) => void>()
window.bridge.onAi(e => { for (const f of ears) f(e); if (e.kind === 'status') statusChanged() })
export const hear = (f: (e: AiEvent) => void) => { ears.add(f); return () => { ears.delete(f) } }
export function store<T extends object>(first: T) {
  let now = first
  const subs = new Set<() => void>()
  return { get: () => now, set: (p: Partial<T>) => { now = { ...now, ...p }; subs.forEach(f => f()) }, use: () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => now) }
}
let count = 0
export const jobId = (k: string) => `${READER ? 'reader-' : ''}${k}${++count}`
export function useAi() {
  const [s, load] = useData(() => ai.status(), [])
  useEffect(() => { statusEars.add(load); return () => { statusEars.delete(load) } }, [load])
  return s
}

export const MODELS: { id: LocalId; name: string; size: string; blurb: string; memory: number }[] = [
  { id: 'e4b', name: 'Light', size: '7.5 GB', blurb: 'Faster. Good for drafting cards and quick questions.', memory: 16 },
  { id: '26b', name: 'Heavy', size: '19 GB', blurb: 'Slower and stronger. Better at comparing an answer with your notes.', memory: 32 },
]
export function LocalModels({ settings, change }: { settings: Settings; change: (s: Partial<Settings>) => void }) {
  const s = useAi()
  const [drop, setDrop] = useState<LocalId | null>(null)
  if (!s) return null
  const get = (id: LocalId) => attempt(async () => { await ai.install(id); if ((await ai.status()).installed.includes(id)) { change({ localModel: id }); toast('The free model is ready') } })
  return (
    <div className="models" role="radiogroup" aria-label="Free model">{MODELS.map(m => { const on = settings.localModel === m.id, have = s.installed.includes(m.id), busy = s.busy === m.id; return (
      <div key={m.id} className={on ? 'on' : ''}>
        <button role="radio" aria-checked={on} onClick={() => { change({ localModel: m.id }) }}><i /><span><b>{m.name} <small>{m.size}</small></b><small>{m.blurb}</small>{s.memoryGb < m.memory && <small className="failed">Made for Macs with {m.memory} GB of memory. This one has {s.memoryGb} GB.</small>}</span></button>
        {busy ? <div className="getting"><progress value={s.done} max={s.total || 1} aria-label={`Downloading ${m.name}`} /><small>{s.stage}{s.total > 0 && s.stage.startsWith('Downloading') ? `, ${(s.done / 1e9).toFixed(1)} of ${(s.total / 1e9).toFixed(1)} GB` : ''}</small><button onClick={() => ai.cancelInstall()}>Pause</button></div>
          : have ? <div className="row"><small className="quiet">Downloaded</small><button className="icon" aria-label={`Remove the ${m.name.toLowerCase()} model`} title="Remove from this Mac" onClick={() => setDrop(m.id)}><Trash2 size={15} /></button></div>
            : <button disabled={!!s.busy} onClick={() => get(m.id)}><Download size={15} />Download</button>}
      </div>) })}
      <p className="quiet small">MedGemma 2, a free medical model from Google. It runs on this Mac and works without internet once downloaded. It is for study only, and it can be wrong. Downloading it means you accept <a href="https://developers.google.com/health-ai-developer-foundations/terms" target="_blank" rel="noreferrer">Google's terms</a>.</p>
      {drop && <Confirm title="Remove this model?" body="This frees the space on your Mac. Your notes and cards stay. You can download it again later." action="Remove" onClose={() => setDrop(null)} onYes={() => attempt(ai.removeModel(drop))} />}
    </div>
  )
}
export function Gate({ settings, change }: { settings: Settings; change: (s: Partial<Settings>) => void }) {
  const s = useAi()
  if (!s || s.ready) return null
  return s.provider === 'local'
    ? <section className="gate"><h2>{s.busy ? 'Downloading the free model' : 'Choose a free model to start'}</h2><LocalModels settings={settings} change={change} /></section>
    : <section className="gate"><h2>Finish connecting your model</h2><p>Add your API key and pick a model in Settings, or switch back to the free one.</p><div className="row"><button className="primary" onClick={() => go('settings')}>Open Settings</button><button onClick={() => { change({ provider: 'local' }) }}>Use the free model</button></div></section>
}

export const md = (t: string) => marked.parse(t, { async: false, gfm: true, breaks: true }) as string
export function Answer({ text, onCite }: { text: string; onCite?: (n: number) => void }) {
  const html = useMemo(() => md(text).replace(/(?:\[\d+(?:\s*,\s*\d+)*\])+/g, m => m.match(/\d+/g)!.map(n => `<sup data-cite="${n}">${n}</sup>`).join('')), [text])
  return <div className="answer" onClick={e => { const n = (e.target as HTMLElement).dataset.cite; if (n) onCite?.(+n) }}><Html html={html} /></div>
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export async function keep(title: string, text: string, sources: Passage[], tags: string[], check = '') {
  const html = md(text), used = sources.filter(p => text.includes(`[${p.n}]`))
  const refs = used.length ? `<h3>Sources</h3>${used.map(p => { const name = esc(p.title), url = p.kind === 'item' ? `#/item/${p.ref}` : p.kind === 'paper' ? `https://pubmed.ncbi.nlm.nih.gov/${p.ref}/` : ''; return `<p>[${p.n}] ${url ? `<a href="${url}">${name}</a>` : name}${p.where ? `, ${esc(p.where)}` : ''}</p>` }).join('')}` : ''
  const seen = check ? `<h3>Guideline check</h3><p>${esc(check)}</p>` : ''
  const g = await api.suggest(html.replace(/<[^>]+>/g, ' '), title)
  const id = await api.createItem('note', { title: title.slice(0, 140), systems: g.systems, specialty: g.specialty, tags, sections: [{ key: 'notes', label: 'Notes', html: clean(html + seen + refs) }] })
  refresh()
  return id
}
export function Sources({ list, open, onCard }: { list: Passage[]; open?: number; onCard: (d: NoteDraft) => void }) {
  if (!list.length) return null
  return <div className="passages">{list.map(p => <details key={p.n + '-' + (open === p.n)} open={open === p.n} id={`p${p.n}`}><summary><sup>{p.n}</sup><b>{p.title}</b>{p.where && <span className="quiet">{p.where}</span>}</summary><blockquote className="quote">{p.text}</blockquote><div className="row">{p.kind === 'paper' ? <><button onClick={async () => { const r = await attempt(ai.addPaper(String(p.ref))); if (r) { refresh(); toast(r.existed ? 'Already in your library' : 'Article saved to your library', { label: 'Open', run: () => go('item/' + r.id) }) } }}>Add to library</button><button onClick={() => ai.openPaper(String(p.ref))}>Open on PubMed</button></> : <button onClick={() => p.kind === 'card' ? onCard({ id: p.ref }) : go('item/' + p.ref)}>{p.kind === 'card' ? 'Open card' : 'Open entry'}</button>}</div></details>)}</div>
}

export function Levels({ value, onChange }: { value: Level; onChange: (l: Level) => void }) {
  return <div className="levels" role="radiogroup" aria-label="Difficulty">{LEVELS.map(l => <button key={l.id} role="radio" aria-checked={l.id === value} onClick={() => onChange(l.id)}><b>{l.name}</b><small>{l.blurb}</small></button>)}</div>
}

export const drafting = store<{ job: string; title: string; done: number; of: number; outdated: Outdated[] }>({ job: '', title: '', done: 0, of: 1, outdated: [] })
hear(e => { if (e.kind === 'progress' && e.job === drafting.get().job) drafting.set({ done: e.done, of: e.of }) })
async function startDraft(title: string, o: Parameters<typeof ai.draft>[1]) {
  const job = jobId('draft')
  drafting.set({ job, title, done: 0, of: 1, outdated: [] })
  const r = await attempt(ai.draft(job, o))
  drafting.set({ job: '', outdated: r?.outdated ?? [] })
  refresh()
  const out = r?.outdated.length ?? 0
  if (r) r.made || out ? toast(`${plural(r.made, 'card')} drafted for you to check${out ? `. ${out} left out because a newer guideline differs` : ''}`, { label: 'Review', run: () => go('drafts') }) : toast('No cards passed the checks. Try the heavy model, or select a passage that teaches something general.')
}
export function DraftDialog({ itemId, title, text, settings, change, onClose }: { itemId: number; title: string; text?: string; settings: Settings; change: (s: Partial<Settings>) => void; onClose: () => void }) {
  const s = useAi(), busy = drafting.use()
  const [decks] = useData(() => api.decks(), [])
  const [n, setN] = useState(text ? 4 : 8), [focus, setFocus] = useState(''), [deck, setDeck] = useState(0)
  if (!s || !decks) return null
  return (
    <Dialog title="Draft cards for me" onClose={onClose} footer={s.ready && <><span className="grow quiet small">Nothing is studied until you approve it.</span><button onClick={onClose}>Cancel</button><button className="primary" disabled={!!busy.job} onClick={() => { startDraft(title, { itemId, text, count: n, focus: focus.trim() || undefined, level: settings.level, deckId: deck || decks[0].id }); onClose() }}>{busy.job ? 'Already drafting' : 'Draft cards'}</button></>}>
      <Gate settings={settings} change={change} />
      {s.ready && <>
        {text ? <blockquote className="quote">{text.length > 320 ? text.slice(0, 320) + '…' : text}</blockquote> : <p>Reads <b>{title || 'this entry'}</b> and writes cards that teach the topic, never what happened in the case or a study’s statistics. Each card has to quote the sentence it came from, and is compared with the newest official guideline.</p>}
        <label className="opt"><span>How many, at most</span><input data-focus type="number" min={1} max={30} value={n} onChange={e => setN(Math.max(1, Math.min(30, +e.target.value || 1)))} /></label>
        {!text && <label className="opt tall"><span>Focus on<small>Optional, for example: treatment, or side effects</small></span><input value={focus} onChange={e => setFocus(e.target.value)} /></label>}
        <label className="opt"><span>Deck</span><select value={deck || decks[0].id} onChange={e => setDeck(+e.target.value)}>{decks.map(d => <option key={d.id} value={d.id}>{d.name.replaceAll('::', ' › ')}</option>)}</select></label>
        <h3>Difficulty</h3><Levels value={settings.level} onChange={level => change({ level })} />
        {s.provider !== 'local' && <p className="notice small">This text will be sent to the service you connected.</p>}
      </>}
    </Dialog>
  )
}
