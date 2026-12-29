import { useState } from 'react'
import { BellRing, BookOpenCheck, ExternalLink, Plus, TriangleAlert } from 'lucide-react'
import { when, type Guideline } from '../core/guidelines.ts'
import { HOW, READABLE, sayBacked, sayCheck, type CardCheck, type Check, type Outdated } from '../core/ai/current.ts'
import { ai, attempt, go, refresh, toast, useData } from './api.ts'

const brief = (t: string) => t.replace(/:\s+(a (joint )?(report|guideline) (of|from) the|on behalf of|developed by)\b.*$/i, '')
function Guidelines({ list, leave, note }: { list: Guideline[]; leave?: () => void; note?: (x: Guideline) => string }) {
  const [busy, setBusy] = useState(''), [saved, setSaved] = useState<Record<string, number>>({})
  const add = async (x: Guideline) => { setBusy(x.pmid); const r = await attempt(ai.addPaper(x.pmid)); setBusy(''); if (!r) return; setSaved(s => ({ ...s, [x.pmid]: r.id })); refresh(); toast(r.existed ? 'Already in your library' : r.full ? 'Saved with its full text' : 'Saved under Need the PDF. The full text is not free to download.') }
  return <ul>{list.map(x => <li key={x.pmid || x.url}>
    <div><b title={x.title}>{brief(x.title)}</b><small>{[x.org.split(', ').join('/'), when(x.date), x.part && 'Covers part of the topic', note?.(x)].filter(Boolean).join('. ')}</small>{x.concern && <small className="warn"><TriangleAlert size={13} />{x.concern.withdrawn ? 'Retracted' : 'The journal has posted a notice of concern'}. <button className="plain" onClick={() => ai.openPaper(x.concern!.pmid)}>Read the notice</button></small>}</div>
    <div className="row">{x.pmid ? <button onClick={() => ai.openPaper(x.pmid)}><ExternalLink size={14} />PubMed</button> : <button onClick={() => ai.openYearly(x.org)}><ExternalLink size={14} />Website</button>}
      {x.pmid && (saved[x.pmid] ? <button onClick={() => { leave?.(); go('item/' + saved[x.pmid]) }}>Open the guideline</button> : <button disabled={!!busy} onClick={() => add(x)}><Plus size={14} />{busy === x.pmid ? 'Saving…' : 'Save this guideline'}</button>)}</div>
  </li>)}</ul>
}
const open = (g: Guideline) => { g.pmid ? ai.openPaper(g.pmid) : ai.openYearly(g.org) }
export function LessonCheck({ check: c, backed }: { check: Check; backed: Record<string, number> }) {
  if (c.state === 'failed') return <p className="notice">{sayCheck(c)} Compare this lesson with a current guideline before you rely on it.</p>
  if (c.state !== 'found') return <p className="checked quiet small">{sayCheck(c)}</p>
  const read = c.guides.some(g => READABLE.includes(g.read)), used = Object.values(backed).some(n => n > 0), shut = c.guides.some(g => ['closed', 'summary', 'bare'].includes(g.read))
  return (
    <aside className={used ? 'banner calm' : 'banner'} aria-label="Guidelines checked">
      <h3>{used ? <BookOpenCheck size={16} /> : <BellRing size={16} />}{used ? `Checked against the newest guidelines on ${c.topic}` : read ? `The newest guidelines on ${c.topic} did not cover this lesson` : `The newest guidelines on ${c.topic} could not be read`}</h3>
      <p>{!used && 'This lesson may be out of date. Compare it with the guidelines below before you rely on it. '}{shut && 'To have a guideline read in full, save it to your library and add its PDF.'}</p>
      <Guidelines list={c.guides} note={g => { const { read, pmid } = g as Check['guides'][number]; return READABLE.includes(read) ? `${HOW[read]}. ${sayBacked(backed[pmid] ?? 0)}` : HOW[read] }} />
    </aside>
  )
}
export function CardChecked({ check: c }: { check: CardCheck }) {
  const lead = c.guides[0], by = c.guides.find(g => g.pmid === c.by), first = c.guides.find(g => READABLE.includes(g.read))
  if (c.state === 'topic') return <p className="quiet small">Not checked against guidelines, because no disease was recognized in the title.</p>
  if (c.state === 'none') return <p className="quiet small">{c.since ? `No newer guideline on ${c.topic} was found.` : sayCheck(c)}</p>
  if (c.state === 'failed') return <p className="notice small">{sayCheck(c)} Compare this card with a current guideline before you approve it.</p>
  if (by) return <><blockquote className="quote small">{c.says}</blockquote><p className="quiet small">No disagreement was found with <button className="plain" onClick={() => open(by)}>{brief(by.title)}</button> ({when(by.date)}).</p></>
  const g = first ?? lead
  return <p className="notice small">{first ? 'Nothing on this point was found in ' : `${c.since ? 'A newer' : 'An official'} guideline exists, and it could not be read: `}<button className="plain" onClick={() => open(g)}>{brief(g.title)}</button>{g.date && ` (${when(g.date)})`}{first && ', as far as its text could be read'}. Compare this card with it before you approve it.</p>
}
export const LeftOut = ({ list, what = 'card' }: { list: Outdated[]; what?: string }) => <details className="leftout"><summary>{list.length === 1 ? `1 ${what} was left out` : `${list.length} ${what}s were left out`} because a newer guideline differs</summary>{list.map((x, i) => <div key={i}><p><b>{x.front}</b> {x.answer}</p>{x.says && <blockquote className="quote small">{x.says}</blockquote>}<p className="quiet small"><button className="plain" onClick={() => open(x.guide)}>{brief(x.guide.title)}</button>{x.guide.date && ` (${when(x.guide.date)})`}</p></div>)}</details>

export function Guidance({ title, pmid = '', year = '', leave }: { title: string; pmid?: string; year?: string; leave?: () => void }) {
  const [g, again, error] = useData(() => ai.guidance({ title, pmid, year }), [title, pmid, year])
  if (error && !g) return <p className="checked quiet small">Could not check for newer guidelines. {error} <button className="plain" onClick={again}>Try again</button></p>
  if (!g) return <p className="checked quiet small">Checking for newer guidelines…</p>
  if (g.state === 'topic') return <p className="checked quiet small">Not checked for newer guidelines, because the topic was not recognized from the title.</p>
  if (g.state === 'date') return <p className="checked quiet small">Add the year this was published to check for newer guidelines on {g.topic}.</p>
  if (g.state === 'none') return <p className="checked quiet small">No newer guideline on {g.topic} was found on PubMed on {new Date(g.checked).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}. This check can miss one.</p>
  const part = g.list.every(x => x.part)
  return (
    <aside className="banner" aria-label="Newer guidance">
      <h3><BellRing size={16} />{part ? `Newer guidance on part of this topic: ${g.topic}` : `Newer guidance on ${g.topic}`}</h3>
      <p>This article is from {when(g.since)}. The guidance below came out later. Where the two differ on definitions, diagnosis or treatment, the newer guidance usually takes priority.</p>
      <Guidelines list={g.list} leave={leave} />
    </aside>
  )
}
