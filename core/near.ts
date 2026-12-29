import type { Db } from './db.ts'
import type { ItemKind, Section, TreeNode } from './types.ts'
import { root, words } from './graph.ts'
import { pageTexts } from './paper.ts'
import { strip } from './util.ts'

export interface Match { id: number; title: string; kind: ItemKind; why: string; linked: boolean; unread: boolean; named: boolean; score: number }
interface Doc { id: number; kind: ItemKind; title: string; stamp: string; names: string[][]; bag: Map<string, number>; shown: Map<string, string>; line: string; systems: string[]; unread: boolean; caps: Set<string> }

const READ: ItemKind[] = ['case', 'article']
const PLAIN = /\b(diagnostic|clinical manifestations?|thought train|illness|general principles.*|overview|approach to|schema|script|guide( for)?|markers|notes? on|notes?|case study|case \d+-\d+|an? \d+.year.old.*|a review)\b/gi
const SHORT: Record<string, string> = { copd: 'chronic obstructive pulmonary disease', gerd: 'gastroesophageal reflux', cmv: 'cytomegalovirus', aml: 'acute myeloid leukemia', apml: 'acute promyelocytic leukemia' }
const branches = (t: TreeNode[]): string => t.map(n => n.text + ' ' + branches(n.children)).join(' ')
const folded = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’]s\b/g, '').replace(/(\w)-(\w)/g, '$1 $2').match(/[a-z0-9]+/g)?.map(root) ?? []

function namesOf(title: string): string[][] {
  const inner = [...title.matchAll(/\(([^)]*)\)/g)].map(m => m[1]), all = [title.replace(/\([^)]*\)/g, ' ').split(/ - |[:/]/), inner].flat()
  const out = all.map(t => t.replace(PLAIN, ' ').trim()).filter(Boolean)
  return [...out, ...out.flatMap(t => SHORT[t.toLowerCase()] ?? [])].map(folded).filter(w => w.length && w.join('').length > 2)
}

const within = (names: string[][], title: string) => { const t = ` ${folded(title).join(' ')} `; return names.some(n => t.includes(` ${n.join(' ')} `)) }

export class Near {
  private docs = new Map<number, Doc>()
  constructor(private db: Db) {}

  private load(): Doc[] {
    const live = new Set<number>()
    for (const r of this.db.all(`select i.id, i.modified, i.kind, i.tags, i.sections, i.title, (select group_concat(id||':'||length(text)) from files f where f.item_id=i.id) f from items i where i.trashed=0 and i.kind<>'review'`)) {
      live.add(r.id)
      const stamp = `${r.modified}|${r.f}|${r.sections.length}|${r.title}|${r.tags}`
      if (this.docs.get(r.id)?.stamp === stamp) continue
      const it = this.db.get('select topic, tree from items where id=?', r.id)!
      const sections = (JSON.parse(r.sections) as Section[]).filter(s => s.key !== 'related')
      const body = [it.topic, ...sections.filter(s => s.key !== 'fulltext').map(s => strip(s.html)), branches(JSON.parse(it.tree))].join(' ')
      const pdf = [...sections.filter(s => s.key === 'fulltext').map(s => strip(s.html)), ...this.db.all('select text from files where item_id=?', r.id).flatMap(f => pageTexts(f.text).map(p => p.text))].join(' ')
      const bag = new Map<string, number>(), shown = new Map<string, string>()
      const add = (text: string, n: number) => { for (const w of words(text)) { const k = root(w); bag.set(k, (bag.get(k) ?? 0) + n); if (!shown.has(k) || w.length < shown.get(k)!.length) shown.set(k, w) } }
      add(r.title, 4); add(body, READ.includes(r.kind) ? 3 : 1); add(pdf, 1)
      const line = ` ${folded([r.title, body, pdf].join(' ')).join(' ')} `
      this.docs.set(r.id, { id: r.id, kind: r.kind, title: r.title, stamp, names: namesOf(r.title), bag, shown, caps: new Set([r.title, body, pdf].join(' ').match(/\b[A-Z]{3,5}\b/g) ?? []), line, systems: this.db.all('select system s from item_systems where item_id=?', r.id).map(x => x.s), unread: ` ${r.tags} `.includes(' to-read ') })
    }
    for (const id of this.docs.keys()) if (!live.has(id)) this.docs.delete(id)
    return [...this.docs.values()]
  }

  to(id: number): Match[] {
    const docs = this.load(), me = this.docs.get(id)
    if (!me) return []
    const reading = READ.includes(me.kind), pool = docs.filter(d => d.id !== id && READ.includes(d.kind) !== reading)
    const df = new Map<string, number>()
    for (const d of docs) for (const k of d.bag.keys()) df.set(k, (df.get(k) ?? 0) + 1)
    const idf = (k: string) => Math.log(1 + docs.length / df.get(k)!)
    const vector = (d: Doc) => { const v = new Map([...d.bag].map(([k, n]) => [k, (1 + Math.log(n)) * idf(k)])); return { v, len: Math.hypot(...v.values()) || 1 } }
    const mine = vector(me), links = new Set(this.db.all('select from_id a, to_id b from links where from_id=? or to_id=?', id, id).map(l => l.a === id ? l.b : l.a))
    const papers = docs.filter(d => READ.includes(d.kind))
    const said = (names: string[][], d: Doc) => Math.max(0, ...names.map(n => d.line.split(` ${n.join(' ')} `).length - 1))
    const rare = (names: string[][]) => Math.log(1 + papers.length / (1 + papers.filter(p => said(names, p)).length))
    return pool.map((d): Match => {
      const his = vector(d), both = [...mine.v].filter(([k]) => his.v.has(k)).map(([k, w]) => ({ k, w: w * his.v.get(k)! / mine.len / his.len })).sort((a, b) => b.w - a.w)
      const note = reading ? d : me, paper = reading ? me : d, count = said(note.names, paper)
      const score = both.reduce((n, x) => n + x.w, 0) + (count ? Math.min(0.5, Math.log2(1 + count) * rare(note.names) * 0.045) : 0) + (d.systems.some(s => me.systems.includes(s)) ? 0.015 : 0)
      const linked = links.has(d.id), named = within(note.names, paper.title) || within(paper.names, note.title)
      return { id: d.id, title: d.title || 'Untitled', kind: d.kind, linked, named, unread: d.unread, score, why: linked ? 'You linked these' : both.slice(0, 3).map(x => { const w = me.shown.get(x.k)!; return me.caps.has(w.toUpperCase()) || d.caps.has(w.toUpperCase()) ? w.toUpperCase() : w }).join(', ') }
    }).filter(m => m.linked || m.named || m.score >= 0.2).sort((a, b) => +b.linked - +a.linked || b.score - a.score).filter((m, i, l) => l.slice(0, i).filter(x => x.kind === m.kind || !READ.includes(m.kind)).length < 6)
  }
}
