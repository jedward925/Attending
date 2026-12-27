import { useState } from 'react'
import { BookmarkPlus, Square } from 'lucide-react'
import type { Settings } from '../core/core.ts'
import type { Passage } from '../core/ai/tasks.ts'
import { PROVIDERS } from '../core/ai/names.ts'
import { ai, attempt, go, toast } from './api.ts'
import { Answer, Gate, hear, jobId, keep, MODELS, Sources, store, useAi } from './ai.tsx'
import { OpenEvidence } from './oe.tsx'
import { Seg } from './ui.tsx'
import type { NoteDraft } from './noteform.tsx'

interface Turn { id: string; question: string; text: string; sources: Passage[] | null; error: string }
const talk = store<{ turns: Turn[]; view: 'web' | 'own' }>({ turns: [], view: 'web' })
const change = (id: string, p: (t: Turn) => Partial<Turn>) => talk.set({ turns: talk.get().turns.map(t => t.id === id ? { ...t, ...p(t) } : t) })
hear(e => { if (e.kind === 'text') change(e.job, t => t.sources ? {} : { text: t.text + e.text }) })
async function ask(question: string, pubmed: boolean) {
  const id = jobId('ask')
  talk.set({ turns: [{ id, question, text: '', sources: null, error: '' }, ...talk.get().turns] })
  try { const r = await ai.ask(id, question, pubmed); change(id, () => r) } catch (e) { change(id, () => ({ error: (e as Error).message, sources: [] })) }
}

export function AskPage(p: { settings: Settings; change: (s: Partial<Settings>) => void; onCard: (d: NoteDraft) => void }) {
  const { view } = talk.use()
  return (
    <div className="askpage"><div className="row apart head"><h1>{view === 'web' ? 'Ask OpenEvidence' : 'Ask my library'}</h1><Seg label="Ask" value={view} onChange={v => talk.set({ view: v })} options={[['web', 'OpenEvidence'], ['own', 'My library']]} /></div>
      {view === 'web' ? <OpenEvidence {...p} /> : <Own {...p} />}
    </div>
  )
}

function Own({ settings, change: set, onCard }: { settings: Settings; change: (s: Partial<Settings>) => void; onCard: (d: NoteDraft) => void }) {
  const s = useAi(), { turns } = talk.use()
  const [q, setQ] = useState(''), [pubmed, setPubmed] = useState(false)
  const send = () => { const t = q.trim(); if (t && s?.ready) { setQ(''); ask(t, pubmed) } }
  if (!s) return null
  const who = s.provider === 'local' ? `${MODELS.find(m => m.id === s.localModel)!.name} model on this Mac` : PROVIDERS.find(p => p.id === s.provider)!.name
  return (
    <div className="page-body ask">
      <div className="askbox"><textarea autoFocus rows={2} aria-label="Your question" placeholder="Ask about anything you have saved" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} />
        <div className="row apart wrap"><label className="inline"><input type="checkbox" checked={pubmed} onChange={e => setPubmed(e.target.checked)} />Also search PubMed</label><button className="primary" disabled={!q.trim() || !s.ready} onClick={send}>Ask</button></div></div>
      <p className="quiet small">{who}. Leave out anything that identifies a patient.</p>
      <Gate settings={settings} change={set} />
      {!turns.length && s.ready && <p className="quiet">Answers come from your own notes, articles and cards, with the passages shown.</p>}
      {turns.map(t => <Exchange key={t.id} t={t} onCard={onCard} />)}
    </div>
  )
}

function Exchange({ t, onCard }: { t: Turn; onCard: (d: NoteDraft) => void }) {
  const [open, setOpen] = useState<number>()
  const busy = !t.sources
  return (
    <article className="exchange"><h2>{t.question}</h2>
      {t.sources && !t.sources.length && !t.error && <p className="notice">No sources cover this, so this answer comes from the model's general knowledge. Check it before you rely on it.</p>}
      {t.text ? <Answer text={t.text} onCite={n => { setOpen(undefined); setTimeout(() => { setOpen(n); document.getElementById(`p${n}`)?.scrollIntoView({ block: 'nearest' }) }) }} /> : busy && <p className="quiet working">Looking through your sources…</p>}
      {t.error && <p className="failed">{t.error}</p>}
      {t.sources && <Sources list={t.sources} open={open} onCard={onCard} />}
      <div className="row">{busy ? <button onClick={() => ai.cancel(t.id)}><Square size={13} />Stop</button> : t.text && !t.error && <button onClick={async () => { const id = await attempt(keep(t.question, t.text, t.sources ?? [], ['ai-answer'])); if (id) toast('Saved to your library', { label: 'Open', run: () => go('item/' + id) }) }}><BookmarkPlus size={15} />Save to library</button>}</div>
    </article>
  )
}
