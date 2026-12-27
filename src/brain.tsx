import { useState } from 'react'
import { ArrowUpRight, Play, RefreshCw } from 'lucide-react'
import type { Settings } from '../core/core.ts'
import { SYSTEMS, systemName } from '../core/taxonomy.ts'
import { ai, api, attempt, go, refresh, useData } from './api.ts'
import { Answer, Gate, hear, jobId, Sources, store, useAi } from './ai.tsx'
import { teach } from './learn.tsx'
import { ago, KindIcon, plural, Seg, SystemIcon } from './ui.tsx'
import { Web } from './web.tsx'
import type { NoteDraft } from './noteform.tsx'

const writing = store({ job: '', system: '', text: '' })
hear(e => { if (e.kind === 'text' && e.job === writing.get().job) writing.set({ text: writing.get().text + e.text }) })
async function write(system: string) { const job = jobId('page'); writing.set({ job, system, text: '' }); await attempt(ai.writePage(job, system)); writing.set({ job: '', system: '', text: '' }); refresh() }

export function BrainPage({ system, settings, change, onCard }: { system: string; settings: Settings; change: (s: Partial<Settings>) => void; onCard: (d: NoteDraft) => void }) {
  const view = system ? 'pages' : 'web'
  const [o] = useData(() => api.overview(), [])
  const first = SYSTEMS.find(s => o?.systems[s.id])?.id ?? SYSTEMS[0].id
  return (
    <div className="brain"><div className="row apart head"><h1>Second brain</h1><Seg label="View" value={view} onChange={v => go(v === 'web' ? 'brain' : 'brain/' + first)} options={[['web', 'Web'], ['pages', 'Pages']]} /></div>
      {view === 'web' ? <Web onCard={onCard} /> : <div className="brainpages"><nav aria-label="Organ systems">{SYSTEMS.map(s => { const t = o?.systems[s.id]; return <button key={s.id} aria-current={s.id === system} className={t ? '' : 'none'} onClick={() => go('brain/' + s.id)}><SystemIcon id={s.id} size={16} />{s.name}<em>{t ? t.items + t.cards : ''}</em></button> })}</nav><Page key={system} system={system} settings={settings} change={change} onCard={onCard} /></div>}
    </div>
  )
}

function Page({ system, settings, change, onCard }: { system: string; settings: Settings; change: (s: Partial<Settings>) => void; onCard: (d: NoteDraft) => void }) {
  const [b] = useData(() => ai.brain(system), [system])
  const s = useAi(), w = writing.use(), [open, setOpen] = useState<number>()
  if (!b || !s) return null
  const mine = w.system === system, name = systemName(system)
  if (!b.items.length && !b.cards) return <article className="brainpage"><h2>{name}</h2><p className="quiet">Nothing saved here yet. Entries and cards you add under {name.toLowerCase()} build this page.</p><button onClick={() => go('learn')}>Learn something new</button></article>
  return (
    <article className="brainpage"><h2>{name}</h2>
      <p className="quiet">{[b.items.length && plural(b.items.length, 'entry', 'entries'), b.cards && plural(b.cards, 'card'), b.strong && `${b.strong} solid`, b.unseen && `${b.unseen} not studied yet`].filter(Boolean).join(', ')}</p>
      <div className="row wrap">{b.cards > 0 && <button onClick={() => go('study?system=' + system)}><Play size={14} />Study due cards</button>}{b.items.length > 0 && <button onClick={() => go('review?system=' + system)}>Make a review page</button>}</div>
      {b.weak.length > 0 && <section><h3>Slipping</h3>{b.weak.map(c => <button className="plain clip" key={c.id} onClick={() => onCard({ id: c.id })}>{c.text}</button>)}<button onClick={() => { teach({ topic: `${name}: ${b.weak.map(c => c.text.slice(0, 110)).join('; ')}`, title: `Review: ${name.toLowerCase()}`, pubmed: false, level: settings.level }); go('learn') }}>Teach me these</button></section>}
      <section><div className="row apart"><h3>What you know so far</h3>{s.ready && !mine && (b.page ? b.changed > 0 ? <button className="primary" disabled={!!w.job} onClick={() => write(system)}><RefreshCw size={14} />Update with {plural(b.changed, 'change')}</button> : <span className="quiet small">Up to date, written {ago(b.page.made).toLowerCase()}</span> : <button className="primary" disabled={!!w.job} onClick={() => write(system)}>Write this page</button>)}{mine && <button onClick={() => ai.cancel(w.job)}>Stop</button>}</div>
        <Gate settings={settings} change={change} />
        {mine ? w.text ? <Answer text={w.text} /> : <p className="quiet working">Reading what you have saved…</p> : b.page ? <><Answer text={b.page.text} onCite={n => { setOpen(undefined); setTimeout(() => { setOpen(n); document.getElementById(`p${n}`)?.scrollIntoView({ block: 'nearest' }) }) }} /><details className="allsources" open={!!open}><summary>{plural(b.page.sources.length, 'source')}</summary><Sources list={b.page.sources} open={open} onCard={onCard} /></details></> : s.ready && <p className="quiet">The model pulls your entries and cards into one organized page, with a source behind every line.</p>}</section>
      {b.items.length > 0 && <section><h3>Entries</h3>{b.items.map(i => <button className="plain clip" key={i.id} onClick={() => go('item/' + i.id)}><KindIcon kind={i.kind} size={15} />{i.title || 'Untitled'}<ArrowUpRight size={13} /></button>)}</section>}
    </article>
  )
}
