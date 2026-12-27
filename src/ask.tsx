import { useState } from 'react'
import { ArrowUpRight, BookmarkPlus, Square } from 'lucide-react'
import type { Settings } from '../core/core.ts'
import type { Passage } from '../core/ai/tasks.ts'
import { PROVIDERS } from '../core/ai/names.ts'
import { ai, api, attempt, go, refresh, toast } from './api.ts'
import { Answer, Gate, hear, jobId, md, MODELS, Sources, store, useAi } from './ai.tsx'
import { clean, Dialog } from './ui.tsx'
import type { NoteDraft } from './noteform.tsx'

interface Turn { id: string; question: string; text: string; sources: Passage[] | null; error: string }
const talk = store<{ turns: Turn[] }>({ turns: [] })
const change = (id: string, p: (t: Turn) => Partial<Turn>) => talk.set({ turns: talk.get().turns.map(t => t.id === id ? { ...t, ...p(t) } : t) })
hear(e => { if (e.kind === 'text') change(e.job, t => t.sources ? {} : { text: t.text + e.text }) })
async function ask(question: string) {
  const id = jobId('ask')
  talk.set({ turns: [{ id, question, text: '', sources: null, error: '' }, ...talk.get().turns] })
  try { const r = await ai.ask(id, question); change(id, () => r) } catch (e) { change(id, () => ({ error: (e as Error).message, sources: [] })) }
}
const forClaude = (q: string) => `${q}

I am an internal medicine resident studying this topic. Please search for current evidence and answer with these rules:
- Lead with the direct answer, then the reasoning.
- Base it on current guidelines, systematic reviews and randomized trials. Name the guideline or trial, its year, and link or PMID for each claim that matters.
- State how strong the evidence is, and where guidelines disagree or evidence is thin.
- Give numbers (absolute risks, doses, cutoffs) only when you can point to the source.
- Tell me what would change the answer for a different patient.
- If you could not verify something, say so. Do not guess at references.
- Finish with three facts worth remembering.`

async function keep(title: string, html: string, tags: string[]) {
  const g = await api.suggest(html.replace(/<[^>]+>/g, ' '), title)
  const id = await api.createItem('note', { title: title.slice(0, 140), systems: g.systems, specialty: g.specialty, tags, sections: [{ key: 'notes', label: 'Notes', html: clean(html) }] })
  refresh()
  return id
}

export function AskPage({ settings, change: set, onCard }: { settings: Settings; change: (s: Partial<Settings>) => void; onCard: (d: NoteDraft) => void }) {
  const s = useAi(), { turns } = talk.use()
  const [q, setQ] = useState('')
  const [claude, setClaude] = useState<string | null>(null)
  const send = () => { const t = q.trim(); if (t && s?.ready) { setQ(''); ask(t) } }
  const toClaude = (t: string) => { attempt(ai.openClaude(forClaude(t))); navigator.clipboard.writeText(forClaude(t)).catch(() => {}); setClaude(t) }
  if (!s) return null
  const who = s.provider === 'local' ? `${MODELS.find(m => m.id === s.localModel)!.name} model on this Mac` : PROVIDERS.find(p => p.id === s.provider)!.name
  return (
    <div className="page-body ask"><h1>Ask</h1>
      <div className="askbox"><textarea autoFocus rows={2} aria-label="Your question" placeholder="Ask about anything you have saved, or anything new" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} />
        <div className="row spread wrap"><span className="quiet small">{who}. Leave out anything that identifies a patient.</span><div className="row"><button disabled={!q.trim()} title="Opens claude.ai in your browser with an evidence-based prompt" onClick={() => toClaude(q.trim())}>Ask Claude<ArrowUpRight size={15} /></button><button className="primary" disabled={!q.trim() || !s.ready} onClick={send}>Ask my library</button></div></div></div>
      <Gate settings={settings} change={set} />
      {!turns.length && s.ready && <p className="quiet">Ask my library answers from your own notes, articles and cards, and shows the passages it used. Ask Claude opens Claude in your browser for answers from current research.</p>}
      {turns.map(t => <Exchange key={t.id} t={t} onCard={onCard} onClaude={() => toClaude(t.question)} />)}
      {claude !== null && <Paste question={claude} onClose={() => setClaude(null)} />}
    </div>
  )
}

function Exchange({ t, onCard, onClaude }: { t: Turn; onCard: (d: NoteDraft) => void; onClaude: () => void }) {
  const [open, setOpen] = useState<number>()
  const busy = !t.sources
  return (
    <article className="exchange"><h2>{t.question}</h2>
      {t.sources && !t.sources.length && !t.error && <p className="notice">Nothing in your library covers this, so this answer comes from the model's general knowledge. Check it before you rely on it.</p>}
      {t.text ? <Answer text={t.text} onCite={n => { setOpen(undefined); setTimeout(() => { setOpen(n); document.getElementById(`p${n}`)?.scrollIntoView({ block: 'nearest' }) }) }} /> : busy && <p className="quiet working">Reading your library…</p>}
      {t.error && <p className="failed">{t.error}</p>}
      {t.sources && <Sources list={t.sources} open={open} onCard={onCard} />}
      <div className="row">{busy ? <button onClick={() => ai.cancel(t.id)}><Square size={13} />Stop</button> : <>{t.text && !t.error && <button onClick={async () => { const id = await attempt(keep(t.question, md(t.text.replace(/\s*\[\d+\]/g, '')), ['ai-answer'])); if (id) toast('Saved to your library', { label: 'Open', run: () => go('item/' + id) }) }}><BookmarkPlus size={15} />Save to library</button>}<button onClick={onClaude}>Ask Claude<ArrowUpRight size={15} /></button></>}</div>
    </article>
  )
}

function Paste({ question, onClose }: { question: string; onClose: () => void }) {
  const [text, setText] = useState('')
  const [title, setTitle] = useState(question.replace(/\s+/g, ' ').slice(0, 140))
  const save = () => attempt(async () => { const id = await keep(title.trim() || question, md(text), ['ai-answer', 'claude']); onClose(); go('item/' + id); toast('Saved to your library') })
  return (
    <Dialog wide title="Bring Claude's answer back" onClose={onClose} footer={<><span className="grow quiet small">The prompt is also on your clipboard.</span><button onClick={onClose}>Not now</button><button className="primary" disabled={!text.trim()} onClick={save}>Save to library</button></>}>
      <p>Claude opened in your browser with your question filled in. Send it there, copy the answer, and paste it here.</p>
      <label className="opt tall"><span>Title</span><input value={title} onChange={e => setTitle(e.target.value)} /></label>
      <textarea data-focus className="pastebox" aria-label="Claude's answer" placeholder="Paste the answer here" value={text} onChange={e => setText(e.target.value)} />
    </Dialog>
  )
}
