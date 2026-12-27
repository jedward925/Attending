import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react'
import type { Settings } from '../core/core.ts'
import type { Question } from '../core/ai/tasks.ts'
import { LEVELS, type Level } from '../core/ai/topics.ts'
import { SPECIALTIES, SYSTEMS, specialtyName, systemName } from '../core/taxonomy.ts'
import { ai, api, attempt, go, refresh, toast, typing, useData } from './api.ts'
import { Gate, hear, jobId, Levels, Sources, store, useAi } from './ai.tsx'
import { ago, Dialog, plural, SystemIcon } from './ui.tsx'
import type { NoteDraft } from './noteform.tsx'

interface Scope { system?: string; specialty?: string; itemId?: number }
interface Ready { q?: Question; error?: string; job: string; stage: string; level: Level }
interface State { on: boolean; scope: Scope; level: Level; now: Ready | null; next: Ready | null; pick: number; answered: boolean; rowId: number; log: { ok: boolean; topic: string; system: string }[]; ended: boolean }
const EMPTY: State = { on: false, scope: {}, level: 2, now: null, next: null, pick: -1, answered: false, rowId: 0, log: [], ended: false }
const st = store<State>(EMPTY)
const seen: string[] = []
const touch = (job: string, p: Partial<Ready>) => { const s = st.get(); if (s.now?.job === job) st.set({ now: { ...s.now, ...p } }); else if (s.next?.job === job) st.set({ next: { ...s.next, ...p } }) }
hear(e => { if (e.kind === 'stage') touch(e.job, { stage: e.text }) })

function write(slot: 'now' | 'next') {
  const { scope, level } = st.get(), job = jobId('question')
  st.set({ [slot]: { job, stage: 'Writing a question', level } } as Partial<State>)
  ai.question(job, { ...scope, level, avoid: seen.slice(-30) }).then(q => { seen.push(q.topic); touch(job, { q }) }, e => touch(job, { error: e.message }))
}
const drop = (r: Ready | null) => { if (r && !r.q && !r.error) ai.cancel(r.job) }
export function begin(scope: Scope, level: Level) { const s = st.get(); drop(s.now); drop(s.next); st.set({ ...EMPTY, on: true, scope, level }); write('now') }
function advance() { const { next } = st.get(); st.set({ now: next, next: null, pick: -1, answered: false }); if (!next || next.error) write('now') }
async function submit() {
  const s = st.get(), q = s.now?.q
  if (!q || s.pick < 0 || s.answered) return
  st.set({ answered: true, log: [...s.log, { ok: s.pick === q.correct, topic: q.topic, system: q.systems[0] ?? '' }] })
  write('next')
  const r = await attempt(ai.record(q, s.pick))
  if (r) { st.set({ rowId: r.id }); if (r.drafted) refresh() }
}
function setLevel(level: Level) { const s = st.get(); if (level === s.level) return; st.set({ level }); if (s.answered) { drop(s.next); write('next') } else if (s.now && !s.now.q) { drop(s.now); write('now') } }
function finish() { const s = st.get(); drop(s.now); drop(s.next); st.set({ now: null, next: null, ended: true }); refresh() }

export function PracticePage({ q, settings, change, onCard, editing }: { q: URLSearchParams; settings: Settings; change: (s: Partial<Settings>) => void; onCard: (d: NoteDraft) => void; editing: boolean }) {
  const s = st.use()
  if (s.on && !s.ended) return <Session s={s} change={change} onCard={onCard} editing={editing} />
  if (s.ended && s.log.length) return <Summary s={s} />
  return <Setup key={q.toString()} q={q} settings={settings} change={change} onCard={onCard} />
}

function Setup({ q, settings, change, onCard }: { q: URLSearchParams; settings: Settings; change: (s: Partial<Settings>) => void; onCard: (d: NoteDraft) => void }) {
  const model = useAi(), ready = model?.ready
  const item = Number(q.get('item')) || undefined
  const [system, setSystem] = useState(q.get('system') ?? ''), [specialty, setSpecialty] = useState(q.get('specialty') ?? '')
  const [past] = useData(() => api.practiceLog(), [])
  const [entry] = useData(async () => item ? api.item(item) : null, [item])
  const [look, setLook] = useState<Awaited<ReturnType<typeof api.practiceItem>> | null>(null)
  if (!past || (item && !entry)) return null
  const by = SYSTEMS.map(x => { const r = past.filter(p => p.systems.split(' ').includes(x.id)); return { ...x, n: r.length, ok: r.filter(p => p.ok).length } }).filter(x => x.n)
  return (
    <div className="page-body"><h1>Practice</h1>
      <p className="quiet">{entry ? <>Questions from <b>{entry.title || 'this entry'}</b>. <button className="plain" onClick={() => go('practice')}>Use everything instead</button></> : 'New patients in the style of Level 3, drawn from what you have saved, what you are forgetting, and common intern-year admissions.'}</p>
      <h2>Difficulty</h2><Levels value={settings.level} onChange={level => change({ level })} />
      {ready && model?.provider === 'local' && settings.localModel === 'e4b' && <p className="quiet small">The light model often fails its own checks on questions. The heavy model does better. {model.installed.includes('26b') ? <button className="plain" onClick={() => change({ localModel: '26b' })}>Switch to it</button> : <button className="plain" onClick={() => go('settings')}>Get it in Settings</button>}</p>}
      {!entry && <><h2>Topic</h2><div className="row wrap"><select aria-label="Organ system" value={system} onChange={e => setSystem(e.target.value)}><option value="">All organ systems</option>{SYSTEMS.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select><select aria-label="Specialty" value={specialty} onChange={e => setSpecialty(e.target.value)}><option value="">All specialties</option>{SPECIALTIES.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div></>}
      <Gate settings={settings} change={change} />
      {ready && <button className="studyall" onClick={() => begin(item ? { itemId: item } : { system: system || undefined, specialty: specialty || undefined }, settings.level)}>Start practice</button>}
      {by.length > 0 && <><h2>How it is going</h2><table className="strength"><tbody>{by.map(b => <tr key={b.id}><td><SystemIcon id={b.id} />{b.name}</td><td><span className="meter"><i style={{ width: `${b.ok / b.n * 100}%` }} /></span>{b.ok} of {b.n} right</td><td className="right"><button onClick={() => begin({ system: b.id }, settings.level)} disabled={!ready}>Practice</button></td></tr>)}</tbody></table></>}
      {past.length > 0 && <><h2>Recent questions</h2><div className="list">{past.slice(0, 12).map(p => <div className="entry-row" key={p.id}><button onClick={async () => { const r = await attempt(api.practiceItem(p.id)); if (r) setLook(r) }}>{p.ok ? <Check size={17} aria-label="Right" /> : <X size={17} className="failed" aria-label="Missed" />}<span><b>{p.topic}</b></span><span className="side"><small>{LEVELS[p.level - 1].name}, {ago(p.created)}</small></span></button></div>)}</div></>}
      {look && <Dialog wide title="Past question" onClose={() => setLook(null)}><Face q={look.question} pick={look.choice} answered onPick={() => {}} onCard={d => { setLook(null); onCard(d) }} /></Dialog>}
    </div>
  )
}

function Face({ q, pick, answered, onPick, onCard }: { q: Question; pick: number; answered: boolean; onPick: (i: number) => void; onCard: (d: NoteDraft) => void }) {
  return (
    <div className="question"><p className="stem">{q.stem}</p><p className="lead">{q.ask}</p>
      <div className="options" role="radiogroup" aria-label="Answers">{q.options.map((o, i) => <div key={i} className={answered ? i === q.correct ? 'right-one' : i === pick ? 'wrong-one' : '' : i === pick ? 'picked' : ''}>
        <button role="radio" aria-checked={i === pick} disabled={answered} onClick={() => onPick(i)}><kbd>{'ABCDE'[i]}</kbd><span>{o.text}</span>{answered && i === q.correct && <Check size={18} aria-label="Correct answer" />}{answered && i === pick && i !== q.correct && <X size={18} aria-label="Your answer" />}</button>
        {answered && o.why && <p>{o.why}</p>}</div>)}</div>
      {answered && <div className="teach"><h3>{pick === q.correct ? 'Correct' : 'Not this time'}</h3><p>{q.explanation}</p>{q.point && <p className="point">{q.point}</p>}
        {q.sources.length ? <><h3>From your library</h3><Sources list={q.sources} onCard={onCard} /></> : <p className="quiet small">Written from the model's general knowledge. Nothing in your library was used.</p>}</div>}
    </div>
  )
}

function Session({ s, change, onCard, editing }: { s: State; change: (s: Partial<Settings>) => void; onCard: (d: NoteDraft) => void; editing: boolean }) {
  const q = s.now?.q, right = s.log.filter(l => l.ok).length
  const level = (l: Level) => { change({ level: l }); setLevel(l) }
  const wrong = async () => { if (!s.rowId) return; await attempt(ai.retract(s.rowId)); st.set({ log: s.log.slice(0, -1) }); refresh(); toast('Question removed from your results'); advance() }
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (typing(e) || editing || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
      const k = e.key.toLowerCase(), i = 'abcde'.indexOf(k) >= 0 ? 'abcde'.indexOf(k) : '12345'.indexOf(k)
      if (k === 'enter') { if ((e.target as HTMLElement).closest('.levels, .proceed, .passages, header')) return; e.preventDefault(); if (s.answered) advance(); else submit() }
      else if (k.length === 1 && i >= 0 && q && !s.answered && i < q.options.length) { e.preventDefault(); st.set({ pick: i }) }
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  })
  const where = s.scope.system ? systemName(s.scope.system) : s.scope.specialty ? specialtyName(s.scope.specialty) : s.scope.itemId ? 'From your entry' : 'Everything'
  return (
    <div className="study practice">
      <header><button className="plain" onClick={() => { finish(); if (!s.log.length) st.set(EMPTY) }}><ArrowLeft size={16} />End practice</button><span className="quiet">{where}</span><div className="tally">{right} of {s.log.length} right</div></header>
      <main key={s.now?.job}>{q ? <Face q={q} pick={s.pick} answered={s.answered} onPick={i => st.set({ pick: i })} onCard={onCard} />
        : s.now?.error ? <div className="empty"><p>{s.now.error}</p><button className="primary" onClick={() => write('now')}>Try again</button></div>
          : <div className="empty"><p className="working">{s.now?.stage}…</p><p className="small">Each question is written fresh, answered a second time, and its explanation is checked. This can take a minute or two. The next one is prepared while you read.</p></div>}</main>
      <footer><label className="inline">Difficulty <select value={s.level} onChange={e => level(+e.target.value as Level)}>{LEVELS.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <div className="row proceed">{!q ? null : s.answered ? <button className="primary show" onClick={advance}>Next question<ArrowRight size={17} /></button> : <button className="primary show" disabled={s.pick < 0} onClick={submit}>Check answer</button>}</div>
        <div className="left end">{s.answered && !!s.rowId && <button className="plain quiet" title="Removes it from your results and drops its draft card" onClick={wrong}>This question is wrong</button>}</div></footer>
    </div>
  )
}

function Summary({ s }: { s: State }) {
  const right = s.log.filter(l => l.ok).length, missed = s.log.filter(l => !l.ok)
  return (
    <div className="page-body narrow"><h1>{right} of {s.log.length} right</h1>
      {missed.length ? <><h2>Worth another look</h2><ul className="plainlist">{missed.map((m, i) => <li key={i}>{m.topic}</li>)}</ul><p className="quiet">{plural(missed.length, 'missed question')} became {missed.length === 1 ? 'a draft card' : 'draft cards'} for you to approve.</p></> : <p>You got every one. {s.level < 4 ? `Try ${LEVELS.find(l => l.id > s.level)?.name} next time.` : ''}</p>}
      <div className="row">{missed.length > 0 && <button className="primary" onClick={() => { st.set(EMPTY); go('drafts') }}>Review drafts</button>}<button onClick={() => begin(s.scope, s.level)}>Practice more</button><button onClick={() => st.set(EMPTY)}>Done</button></div>
    </div>
  )
}
