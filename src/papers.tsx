import { useEffect, type ReactNode } from 'react'
import { GROUPS, STUDIES, type Study } from '../core/studies.ts'
import type { FillLine, ItemSummary } from '../core/types.ts'
import { ai, refresh } from './api.ts'

let asked = 0
const label = async () => { if (Date.now() - asked < 600000) return; asked = Date.now(); try { if (await ai.sortPapers()) refresh() } catch { asked = 0 } }

export function ByType({ items, row }: { items: ItemSummary[]; row: (i: ItemSummary) => ReactNode }) {
  const untyped = items.some(i => i.source.pmid && i.source.study === undefined)
  useEffect(() => { if (untyped) label() }, [untyped])
  return <>{GROUPS.map(g => {
    const all = items.filter(i => g.types.includes(i.study))
    if (!all.length) return null
    const list = (l: ItemSummary[]) => <div className="list">{l.map(row)}</div>
    return <section className="bytype" key={g.id} aria-label={g.name}><h2>{g.name}<small>{all.length}</small></h2>
      {g.types.length === 1 ? list(all) : g.types.map(t => { const l = all.filter(i => i.study === t); return t && l.length > 0 && <div key={t}><h3>{STUDIES[t].plural}<small>{l.length}</small></h3>{list(l)}</div> })}</section>
  })}</>
}

export const StudyPick = ({ value, onChange }: { value: Study | ''; onChange: (v: Study | '') => void }) => (
  <select className="chip" aria-label="Type of paper" value={value} onChange={e => onChange(e.target.value as Study | '')}>
    <option value="">Choose type</option>{Object.entries(STUDIES).map(([id, s]) => <option key={id} value={id}>{s.name}</option>)}
  </select>
)

export const Recap = ({ id, lines, file }: { id: number; lines: FillLine[]; file: boolean }) => (
  <ul>{lines.map((l, i) => <li key={i}>{l.text} {l.own && file ? <span className="quiet">your notes</span> : <a href={`#/item/${id}?page=${l.page}&line=recap.${i}`}>{l.own ? 'your notes' : l.page ? `p. ${l.page}` : 'source'}</a>}</li>)}</ul>
)
