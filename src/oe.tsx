import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, ClipboardPaste, House, Pencil, Plus, RotateCw, Square, TriangleAlert } from 'lucide-react'
import type { Settings } from '../core/core.ts'
import type { Addition, Scan, Suggested } from '../core/ai/tasks.ts'
import { answerParts, type AnswerPart } from '../core/ai/answer.ts'
import type { Web } from '../electron/oe.ts'
import { CardChecked, LeftOut } from './guidance.tsx'
import { ai, api, attempt, go, native, refresh, toast } from './api.ts'
import { Gate, hear, jobId, keep, store, useAi } from './ai.tsx'
import { CardFace } from './cardview.tsx'
import { Html, plural } from './ui.tsx'
import type { NoteDraft } from './noteform.tsx'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const today = () => new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
interface Work { question: string; text: string; job: string; stage: string; error: string; when: string; result: Scan | null; note: number; done: Record<string, string> }
const EMPTY: Work = { question: '', text: '', job: '', stage: '', error: '', when: '', result: null, note: 0, done: {} }
const work = store<Work>(EMPTY)
const page = store<Web>({ url: '', title: '', loading: false, back: false, forward: false, failed: '' })
hear(e => { if (e.kind === 'web') page.set(e.web); if (e.kind === 'stage' && e.job === work.get().job) work.set({ stage: e.text }) })
const did = (k: string, v: string) => work.set({ done: { ...work.get().done, [k]: v } })
const origin = (w: Work) => `OpenEvidence, ${w.when}${w.question.trim() ? `. Asked: ${w.question.trim()}` : ''}`

async function review(text: string, settings: Settings) {
  if (work.get().job) return
  if (!answerParts(text).parts.length) return toast('There is no answer in what you copied. Copy the whole answer from OpenEvidence and try again.')
  const job = jobId('scan')
  work.set({ text, job, stage: 'Reading the answer', error: '', result: null, note: 0, done: {}, when: today() })
  try { const result = await ai.scan(job, { text, question: work.get().question, level: settings.level }); if (work.get().job === job) work.set({ result, job: '' }) } catch (e) { if (work.get().job === job) work.set({ job: '', error: (e as Error).message }) }
}

export function OpenEvidence({ settings, change, onCard }: { settings: Settings; change: (s: Partial<Settings>) => void; onCard: (d: NoteDraft) => void }) {
  const slot = useRef<HTMLDivElement>(null), w = page.use()
  useLayoutEffect(() => {
    const place = () => { const r = slot.current?.getBoundingClientRect(), covered = !!document.querySelector('dialog[open]'); native.webPlace(r && r.width > 40 && r.height > 40 && !covered ? { x: r.x, y: r.y, width: r.width, height: r.height } : null).then(s => s && page.set(s), () => {}) }
    const size = new ResizeObserver(place), look = new MutationObserver(place)
    size.observe(slot.current!); look.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] })
    place()
    return () => { size.disconnect(); look.disconnect(); native.webPlace(null).catch(() => {}) }
  }, [w.failed])
  const nav = (to: Parameters<typeof native.webGo>[0]) => attempt(native.webGo(to))
  const host = (() => { try { return new URL(w.url).hostname.replace(/^www\./, '') } catch { return '' } })()
  return (
    <div className="oe">
      <section className="oeweb" aria-label="OpenEvidence">
        <div className="row oebar"><button className="icon" aria-label="Back" disabled={!w.back} onClick={() => nav('back')}><ArrowLeft size={16} /></button><button className="icon" aria-label="Forward" disabled={!w.forward} onClick={() => nav('forward')}><ArrowRight size={16} /></button><button className="icon" aria-label="Reload" onClick={() => nav('reload')}><RotateCw size={15} /></button><button className="icon" aria-label="OpenEvidence home" onClick={() => nav('home')}><House size={15} /></button><span className={'grow quiet small clip' + (w.loading ? ' working' : '')}>{w.loading ? 'Loading…' : host}</span><button onClick={() => nav('browser')}>Open in browser<ArrowUpRight size={14} /></button></div>
        <div className="webslot" ref={slot}>{w.failed && <div className="empty"><p>{w.failed}</p><button onClick={() => nav('reload')}>Try again</button></div>}</div>
      </section>
      <Panel settings={settings} change={change} onCard={onCard} />
    </div>
  )
}

function Panel({ settings, change, onCard }: { settings: Settings; change: (s: Partial<Settings>) => void; onCard: (d: NoteDraft) => void }) {
  const w = work.use(), s = useAi(), [paste, setPaste] = useState<string | null>(null), top = useRef<HTMLElement>(null)
  useEffect(() => { top.current?.scrollTo(0, 0) }, [w.job, w.result])
  const use = async () => { const t = await attempt(native.copied()); if (t === undefined) return; if (!t.trim()) return toast('Nothing is copied yet. Copy the answer in OpenEvidence first.'); review(t, settings) }
  const save = async () => { if (w.note) return go('item/' + w.note); const title = w.question.trim() || answerParts(w.text).parts[0]?.heading || 'OpenEvidence answer'; const id = await attempt(keep(title, `${w.text}\n\n*${origin({ ...w, question: '' })}*`, [], ['openevidence'])); if (id) { work.set({ note: id }); toast('Saved to your library', { label: 'Open', run: () => go('item/' + id) }) } }
  if (!s) return <aside className="oeside" />
  const r = w.result, rest = r ? r.parts.map((_, i) => i).filter(i => !r.additions.some(a => a.part === i)) : []
  return (
    <aside className="oeside" ref={top} aria-label="Use the answer">
      {!w.job && !r && !w.error && <>
        <h2>Use an answer</h2>
        <ol className="plainlist"><li>Ask your question in OpenEvidence.</li><li>Copy the answer there.</li><li>Press the button below. You get suggested flash cards and additions to your pages, and you choose which to keep.</li></ol>
        <label className="opt tall"><span>What did you ask?<small>Optional. It is saved beside anything you keep.</small></span><input value={w.question} onChange={e => work.set({ question: e.target.value })} /></label>
        {s.ready && (paste === null ? <div className="row wrap"><button className="primary" onClick={use}><ClipboardPaste size={15} />Use what I copied</button><button onClick={() => setPaste('')}>Paste it instead</button></div>
          : <><textarea className="pastebox" autoFocus aria-label="The answer" placeholder="Paste the answer here" value={paste} onChange={e => setPaste(e.target.value)} /><div className="row"><button className="primary" disabled={!paste.trim()} onClick={() => { const t = paste; setPaste(null); review(t, settings) }}>Check this answer</button><button onClick={() => setPaste(null)}>Cancel</button></div></>)}
        <Gate settings={settings} change={change} />
        <p className="quiet small">Leave out anything that identifies a patient. OpenEvidence answers can be wrong, so check what matters.{s.provider !== 'local' && ' The answer and your related pages go to the service you connected.'}</p></>}
      {w.job && <><h2>Checking the answer</h2><p className="quiet working">{w.stage}…</p><button onClick={() => { ai.cancel(w.job); work.set({ job: '', result: null }) }}><Square size={13} />Stop</button></>}
      {w.error && <><p className="failed">{w.error}</p><div className="row wrap"><button className="primary" onClick={() => review(w.text, settings)}>Try again</button><button onClick={save}>{w.note ? 'Open the note' : 'Save the answer as a note'}</button><button onClick={() => work.set(EMPTY)}>Start over</button></div></>}
      {r && <>
        <div className="row apart"><h2>Suggestions</h2><button onClick={() => work.set(EMPTY)}>New question</button></div>
        <button onClick={save}>{w.note ? <><Check size={15} />Open the saved note</> : 'Save the whole answer as a note'}</button>
        <h3>{r.additions.length ? `${plural(r.additions.length, 'addition')} to your pages` : 'Additions to your pages'}</h3>
        {!r.additions.length && <p className="quiet">{r.targets.length ? 'Nothing here looked new next to what your pages already say.' : 'None of your pages cover this yet. Save the answer as a note to start one.'}</p>}
        {r.additions.map(a => <Add key={a.part} n={a.part} a={a} scan={r} />)}
        {r.targets.length > 0 && rest.length > 0 && <details><summary>Other parts of the answer</summary>{rest.map(i => <Add key={i} n={i} scan={r} />)}</details>}
        <h3>{r.cards.length ? plural(r.cards.length, 'flash card') : 'Flash cards'}</h3>
        {!r.cards.length && <p className="quiet">No cards passed the source check.</p>}
        {r.outdated.length > 0 && <LeftOut list={r.outdated} />}
        {r.cards.map((c, i) => <Card key={i} n={i} c={c} scan={r} onCard={onCard} />)}</>}
    </aside>
  )
}

const cite = (p: AnswerPart, w: Work, refs: Record<string, string>) => `<blockquote>${p.html}<p><em>${esc(origin(w))}</em></p>${p.refs.filter(n => refs[n]).map(n => `<p><em>[${n}] ${esc(refs[n])}</em></p>`).join('')}</blockquote>`

const Yours = ({ scan, n }: { scan: Scan; n: number }) => {
  const w = work.use(), l = scan.near[n]?.slice(0, 2) ?? [], bad = scan.differs.includes(n)
  if (!l.length || w.done['p' + n]) return null
  return <div className={bad ? 'notice small yours' : 'small yours'}>{bad && <b><TriangleAlert size={14} />This looks different from your notes</b>}<span className="quiet">Closest lines in your notes</span>{l.map((x, i) => <button key={i} className="plain" title={`Open ${x.title}`} onClick={() => go('item/' + x.itemId)}>{x.title}: {x.text}</button>)}</div>
}

function Add({ n, a, scan }: { n: number; a?: Addition; scan: Scan }) {
  const w = work.use(), p = scan.parts[n], first = scan.targets.find(t => t.id === a?.itemId) ?? scan.targets[0]
  const [to, setTo] = useState(first?.id ?? 0), [spot, setSpot] = useState(a?.spot ?? first?.spots.at(-1)?.spot ?? ''), [busy, setBusy] = useState(false)
  const page = scan.targets.find(t => t.id === to), key = 'p' + n, added = w.done[key]
  const add = async () => {
    setBusy(true)
    const ok = await attempt(async () => {
      const before = (await api.item(to)).sections
      await api.insert(to, spot, cite(p, w, scan.refs))
      did(key, String(to)); refresh()
      const after = JSON.stringify((await api.item(to)).sections)
      toast('Added to ' + (page?.title ?? 'your page'), { label: 'Undo', run: () => attempt(async () => { if (JSON.stringify((await api.item(to)).sections) !== after) throw new Error('That page changed since, so take the passage out on the page itself.'); await api.saveItem({ id: to, sections: before }); did(key, ''); refresh() }) })
      return true
    })
    setBusy(false)
    return ok
  }
  return (
    <div className="pick"><Html html={(p.heading ? `<p><strong>${esc(p.heading)}</strong></p>` : '') + p.html} />
      <Yours scan={scan} n={n} />
      {added ? <div className="row"><span className="quiet"><Check size={14} />Added</span><button className="plain" onClick={() => go('item/' + added)}>Open page</button></div>
        : <><label className="opt"><span>Page</span><select value={to} onChange={e => { const id = +e.target.value; setTo(id); setSpot(scan.targets.find(t => t.id === id)?.spots.at(-1)?.spot ?? '') }}>{scan.targets.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
          {(page?.spots.length ?? 0) > 1 && <label className="opt"><span>After</span><select value={spot} onChange={e => setSpot(e.target.value)}>{page!.spots.map(x => <option key={x.spot} value={x.spot}>{x.heading}</option>)}</select></label>}
          <div className="row"><button disabled={busy} onClick={add}><Plus size={15} />Add to page</button><button className="plain" onClick={() => go('item/' + to)}>See page</button></div></>}
    </div>
  )
}

function Card({ n, c, scan, onCard }: { n: number; c: Suggested; scan: Scan; onCard: (d: NoteDraft) => void }) {
  const w = work.use(), key = 'c' + n, state = w.done[key], plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), from = scan.parts.findIndex(p => plain(p.text).includes(plain(c.quote)) || plain(c.quote).includes(plain(p.text)))
  const quote = `${c.quote} ${origin(w)}`, extra = { itemId: w.note || null, systems: scan.systems, specialty: scan.specialty, quote }
  const add = async () => { const r = await attempt(async () => { const decks = await api.decks(); return api.saveNote({ type: c.type, fields: c.fields, deckId: decks[0].id, ...extra }) }); if (r) { did(key, 'added'); refresh(); toast('Card added', { label: 'Edit', run: () => onCard({ id: r.id }) }) } }
  return (
    <div className="pick"><CardFace note={{ type: c.type, fields: c.fields }} ord={c.type === 'cloze' ? 1 : 0} answer /><blockquote className="quote small">{c.quote}</blockquote>
      {!state && c.guide && <CardChecked check={c.guide} />}
      {!state && from >= 0 && scan.differs.includes(from) && <Yours scan={scan} n={from} />}
      {state ? <span className="quiet"><Check size={14} />{state === 'added' ? 'Added to your cards' : 'Opened in the card editor'}</span> : <div className="row"><button onClick={add}><Plus size={15} />Add card</button><button onClick={() => { did(key, 'editing'); onCard({ type: c.type, fields: c.fields, ...extra }) }}><Pencil size={14} />Edit first</button></div>}
    </div>
  )
}
