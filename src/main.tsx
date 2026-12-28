import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BarChart3, BookOpenCheck, CalendarDays, GraduationCap, Layers, Library, MessageCircleQuestion, Search, Settings as Gear, SquareStack, Table2, Waypoints } from 'lucide-react'
import type { Settings } from '../core/core.ts'
import { api, attempt, go, native, READER, setToaster, turn, useRoute, pending } from './api.ts'
import { ReaderPage } from './desk.tsx'
import { Dialog, KindIcon } from './ui.tsx'
import { TodayPage } from './today.tsx'
import { LibraryPage, NewEntry } from './library.tsx'
import { ItemPage } from './item.tsx'
import { ComparePage } from './compare.tsx'
import { DecksPage } from './decks.tsx'
import { StudyPage } from './study.tsx'
import { BrowsePage } from './browse.tsx'
import { StatsPage } from './stats.tsx'
import { SettingsPage } from './settings.tsx'
import { LearnPage } from './learn.tsx'
import { BrainPage } from './brain.tsx'
import { AskPage } from './ask.tsx'
import { ReadingPage } from './reading.tsx'
import { ReviewPage } from './review.tsx'
import { DraftsPage } from './drafts.tsx'
import { NoteForm, type NoteDraft } from './noteform.tsx'
import { statusChanged } from './ai.tsx'
import { finishClips } from './clips.tsx'
import './style.css'

const NAV = [['today', 'Today', CalendarDays], ['library', 'Library', Library], ['cards', 'Cards', SquareStack], ['review', 'Review', Layers], ['reading', 'Reading', BookOpenCheck], ['learn', 'Learn', GraduationCap], ['ask', 'Ask', MessageCircleQuestion], ['brain', 'Second brain', Waypoints], ['browse', 'Browse', Table2], ['progress', 'Progress', BarChart3]] as const

function App() {
  const { path, q } = useRoute()
  const [settings, setSettings] = useState<Settings>()
  const [draft, setDraft] = useState<NoteDraft | null>(null)
  const [entry, setEntry] = useState<object | null>(null)
  const [search, setSearch] = useState(false)
  const [note, setNote] = useState<{ m: string; act?: { label: string; run: () => void }; bad?: boolean; n: number } | null>(null)
  const timer = useRef(0)
  useEffect(() => {
    setToaster((m, act, bad) => { clearTimeout(timer.current); setNote(x => ({ m, act, bad, n: (x?.n ?? 0) + 1 })); timer.current = window.setTimeout(() => setNote(null), bad ? 9000 : 5000) })
    attempt(api.settings()).then(s => s && setSettings(s))
    if (!READER) finishClips()
    window.bridge.onMenu(c => { if (document.querySelector('dialog[open]')) return; if (c.startsWith('go:')) turn(c.slice(3)); if (c === 'settings') go('settings'); if (c === 'card') setDraft({}); if (c === 'entry') setEntry({}); if (c === 'search') setSearch(true) })
  }, [])
  useEffect(() => { clearTimeout(timer.current); setNote(x => x && (x.bad || x.act?.label === 'Undo' || x.act?.label === 'Edit') ? null : x) }, [path])
  useEffect(() => { document.documentElement.style.setProperty('--card-size', (settings?.textSize ?? 18) + 'px') }, [settings])
  const change = (s: Partial<Settings>) => { setSettings(x => ({ ...x!, ...s })); attempt(async () => { await api.setSettings(s); if (s.provider || s.localModel || s.models) statusChanged() }); if (s.theme) native.theme(s.theme) }
  const edit = async (d: NoteDraft) => { await Promise.all([...pending].map(f => f())); setDraft(d) }
  if (!settings) return null
  const [page, arg] = path.split('/')
  const here = page === 'item' || page === 'compare' ? 'library' : page === 'study' || page === 'drafts' ? 'cards' : page
  const grouping = { group: settings.group, setGroup: (group: 'system' | 'specialty') => change({ group }) }
  return (
    <>
      {page === 'reader' ? <ReaderPage key={path} id={+arg} q={q} onCard={edit} settings={settings} change={change} /> : <><aside className="rail"><div className="brand">Attending</div>
        <button className="find" onClick={() => setSearch(true)}><Search size={15} />Search<kbd>⌘K</kbd></button>
        <nav aria-label="Main">{NAV.map(([id, n, I]) => <button key={id} aria-current={here === id ? 'page' : undefined} onClick={() => go(id)}><I size={18} strokeWidth={1.75} />{n}</button>)}</nav>
        <button className="bottom" aria-current={here === 'settings' ? 'page' : undefined} onClick={() => go('settings')}><Gear size={18} strokeWidth={1.75} />Settings</button></aside>
      <div className="view" key={page === 'item' ? path : page}>
        {page === 'library' ? <LibraryPage q={q} {...grouping} onNew={p => setEntry(p ?? {})} /> : page === 'item' ? <ItemPage id={+arg} q={q} onCard={edit} settings={settings} change={change} /> : page === 'compare' ? <ComparePage ids={(q.get('ids') ?? '').split(',').map(Number).filter(Boolean)} />
          : page === 'cards' ? <DecksPage onNewCard={() => setDraft({})} /> : page === 'study' ? <StudyPage q={q} onCard={edit} editing={!!draft} /> : page === 'browse' ? <BrowsePage q0={q.get('q') ?? ''} onCard={edit} />
            : page === 'ask' ? <AskPage settings={settings} change={change} onCard={edit} /> : page === 'learn' ? <LearnPage settings={settings} change={change} onCard={edit} /> : page === 'brain' ? <BrainPage system={arg ?? ''} settings={settings} change={change} onCard={edit} />
            : page === 'review' ? <ReviewPage q={q} /> : page === 'reading' ? <ReadingPage /> : page === 'drafts' ? <DraftsPage onCard={edit} />
            : page === 'progress' ? <StatsPage /> : page === 'settings' ? <SettingsPage settings={settings} change={change} reload={() => api.settings().then(setSettings)} /> : <TodayPage {...grouping} onNew={() => setEntry({})} onCard={() => setDraft({})} />}
      </div></>}
      {draft && <NoteForm key={draft.markId ?? 0} draft={draft} onClose={() => setDraft(null)} />}
      {entry && <NewEntry preset={entry} onClose={() => setEntry(null)} />}
      {search && <Find onClose={() => setSearch(false)} onCard={id => { setSearch(false); edit({ id }) }} />}
      <div className="toasts" role="status" popover="manual" ref={el => { if (el && note) { try { el.hidePopover() } catch {} el.showPopover() } }}>{note && <div key={note.n} className={note.bad ? 'bad' : ''}>{note.m}{note.act && <button onClick={() => { const a = note.act!; setNote(null); a.run() }}>{note.act.label}</button>}</div>}</div>
    </>
  )
}

function Find({ onClose, onCard }: { onClose: () => void; onCard: (id: number) => void }) {
  const [t, setT] = useState('')
  const [hits, setHits] = useState<Awaited<ReturnType<typeof api.search>>>([])
  const [i, setI] = useState(0)
  useEffect(() => { let on = true; const h = setTimeout(async () => { const r = await attempt(api.search(t)); if (on && r) { setHits(r); setI(0) } }, 90); return () => { on = false; clearTimeout(h) } }, [t])
  const open = (h: typeof hits[0]) => { if (h.kind === 'card') onCard(h.ref); else { onClose(); go('item/' + h.ref) } }
  const mark = (s: string) => s.split(/[\u0001\u0002]/).map((x, k) => k % 2 ? <mark key={k}>{x}</mark> : x)
  return (
    <Dialog title="Search everything" onClose={onClose}>
      <input data-focus type="search" aria-label="Search notes, articles and cards" placeholder="Notes, articles, PDFs and cards" value={t} onChange={e => setT(e.target.value)} onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setI(x => Math.min(hits.length - 1, x + 1)) } if (e.key === 'ArrowUp') { e.preventDefault(); setI(x => Math.max(0, x - 1)) } if (e.key === 'Enter' && hits[i]) open(hits[i]) }} />
      <div className="picklist">{hits.map((h, k) => <button key={h.kind + h.ref} aria-current={k === i} onClick={() => open(h)}>{h.kind === 'card' ? <SquareStack size={17} strokeWidth={1.75} /> : <KindIcon kind={h.itemKind!} />}<span><b>{h.title || 'Untitled'}</b><small>{mark(h.snippet)}</small></span></button>)}{t.trim() && !hits.length && <p className="quiet">Nothing matches.</p>}</div>
    </Dialog>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
