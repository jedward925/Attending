import { Play, Plus } from 'lucide-react'
import { SPECIALTIES, SYSTEMS } from '../core/taxonomy.ts'
import { api, go, useData } from './api.ts'
import { Recommended } from './reading.tsx'
import { GuidelineWatch } from './watch.tsx'
import { ago, KindIcon, plural, Seg, SystemIcon } from './ui.tsx'

export function TodayPage({ group, setGroup, onNew, onCard }: { group: 'system' | 'specialty'; setGroup: (g: 'system' | 'specialty') => void; onNew: () => void; onCard: () => void }) {
  const [o] = useData(() => api.overview(), [])
  const [items] = useData(() => api.items({}), [])
  if (!o || !items) return null
  const due = o.due.fresh + o.due.learning + o.due.review
  const parts = [o.due.review && plural(o.due.review, 'review'), o.due.learning && `${o.due.learning} still learning`, o.due.fresh && `${o.due.fresh} new`].filter(Boolean).join(', ')
  const cats = group === 'system' ? SYSTEMS : SPECIALTIES, tally = group === 'system' ? o.systems : o.specialties
  return (
    <div className="today">
      <section className="hero"><p>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        <h1>{due ? `${plural(due, 'card')} due` : 'You are caught up'}</h1>{parts && <p>{parts}</p>}
        <div className="row">{due > 0 && <button className="go" onClick={() => go('study')}><Play size={18} />Study now</button>}{o.drafts > 0 && <button className="ghost" onClick={() => go('drafts')}>Check {plural(o.drafts, 'draft card')}</button>}<button className="ghost" onClick={onNew}><Plus size={16} />New entry</button><button className="ghost" onClick={onCard}><Plus size={16} />New card</button></div></section>
      <div className="page-body">
        <Recommended />
        <GuidelineWatch />
        <div className="row apart next"><h2>{group === 'system' ? 'Organ systems' : 'Specialties'}</h2><Seg label="Organize by" value={group} onChange={setGroup} options={[['system', 'Organ system'], ['specialty', 'Specialty']]} /></div>
        <div className="systems">{cats.map(c => { const t = tally[c.id]; return (
          <div key={c.id} className={t ? '' : 'none'}><button onClick={() => go(`library?${group}=${c.id}`)}>{group === 'system' && <SystemIcon id={c.id} size={24} />}<b>{c.name}</b><span>{t ? [t.items && plural(t.items, 'entry', 'entries'), t.cards && plural(t.cards, 'card')].filter(Boolean).join(', ') : 'Nothing yet'}</span></button>
            {t?.due ? <button className="duebtn" onClick={() => go(`study?${group}=${c.id}`)}>Study {t.due}</button> : null}</div>) })}</div>
        <h2>Recent entries</h2>
        {items.length ? <div className="list">{items.toSorted((a, b) => b.modified - a.modified).slice(0, 5).map(i => <div className="entry-row" key={i.id}><button onClick={() => go('item/' + i.id)}><KindIcon kind={i.kind} size={19} /><span><b>{i.title || 'Untitled'}</b><small>{i.excerpt}</small></span><span className="side"><small>{ago(i.modified)}</small></span></button></div>)}</div>
          : <p className="quiet">Your notes, schemas, illness scripts, articles and cases will show up here.</p>}
      </div>
    </div>
  )
}
