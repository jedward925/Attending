import type { Db } from './db.ts'
import type { Cards } from './cards.ts'
import { renderCloze } from './cloze.ts'
import { recall } from './schedule.ts'
import { SYSTEMS } from './taxonomy.ts'
import type { ItemKind, TreeNode } from './types.ts'
import { strip } from './util.ts'

export interface GraphNode { id: string; kind: 'system' | 'entry' | 'card'; ref: number; label: string; itemKind?: ItemKind; systems: string[]; slipping?: boolean }
export interface GraphEdge { a: string; b: string; kind: 'system' | 'link' | 'source' | 'shared'; why: string }
export interface Graph { nodes: GraphNode[]; edges: GraphEdge[] }

const COMMON = new Set('about above acute adult after also always among another answer appropriate around avoid based because become been before being below best between both called calculate case cause caused causes check chronic clinical common commonly compared consider could daily days decreased defined develop diagnosed diagnosis diagnostic differential disease does done drug dose each effect either else every example fail features finding findings first following follows from general given gives goes have having help high higher history hours however immediately important include includes including increase increased increases indicated indication initial initially into known last less level levels likely line look lower made main major make management many mean means measure medication medicine mild minutes moderate months more most much must near need needs never next none normal often once only onset other over part past patient patients people performed person place present presentation presents prevent prevention primary rate reduce reduced reduces related requires response result results risk rule same screening second secondary seen severe should show shows sign signs since some start started state step still stop such suspected symptom symptoms take taken tell than that their them then there therapy these they thing third this those three through time times treat treated treatment triad type typical typically under unit until used useful uses using usually very week weeks well were what when where which while will with within without women work workup would year years your men initially main notes baseline standard trial syndrome alpha beta stopped outcome outcomes pattern positive negative infectious assess avoided study studies lead leads score scores urine serum blood output inhibitor inhibitors immediate checked ordered test tests tested testing'.split(' '))
export const root = (w: string) => w.length > 5 ? w.replace(/(ies|es|s)$/, '').replace(/(ic|al|ing|ed)$/, '') : w.replace(/s$/, '')
export const words = (s: string) => s.toLowerCase().match(/[\p{L}][\p{L}\d']{2,}/gu)?.map(w => w.replace(/['-]+$/, '').replace(/'s$/, '')).filter(w => (w.length > 3 || /^(aki|ckd|dka|hhs|mi|afib|tia|ild|gbs|dic|ttp|itp|hit|sle|ibd|uti|cmv|hiv|tb|dvt|vte|acs|cap|hap)$/.test(w)) && !COMMON.has(w)) ?? []

export function related(docs: { id: string; text: string; title: string }[], each = 4, least = 0.11): GraphEdge[] {
  const shown = new Map<string, Map<string, number>>()
  const bags = docs.map(d => {
    const bag = new Map<string, number>()
    for (const [w, n] of [...words(d.text).map(w => [w, 1] as const), ...words(d.title).map(w => [w, 2] as const)]) { const r = root(w); bag.set(r, (bag.get(r) ?? 0) + n); const s = shown.get(r) ?? new Map(); s.set(w, (s.get(w) ?? 0) + 1); shown.set(r, s) }
    return bag
  })
  const df = new Map<string, number>()
  for (const b of bags) for (const t of b.keys()) df.set(t, (df.get(t) ?? 0) + 1)
  const cap = Math.max(8, docs.length * 0.12), post = new Map<string, [number, number][]>()
  bags.forEach((b, i) => {
    const v = [...b].map(([t, n]) => [t, (1 + Math.log(n)) * Math.log(1 + docs.length / df.get(t)!)] as const), len = Math.hypot(...v.map(x => x[1])) || 1
    for (const [t, w] of v) if (df.get(t)! > 1 && df.get(t)! <= cap) { const p = post.get(t) ?? []; p.push([i, w / len]); post.set(t, p) }
  })
  const pairs = new Map<number, { s: number; t: [string, number][] }>(), size = docs.length
  for (const [t, p] of post) for (let x = 0; x < p.length; x++) for (let y = x + 1; y < p.length; y++) { const k = p[x][0] * size + p[y][0], g = p[x][1] * p[y][1], o = pairs.get(k) ?? { s: 0, t: [] }; o.s += g; o.t.push([t, g]); pairs.set(k, o) }
  const left = new Array(size).fill(each), out: GraphEdge[] = []
  for (const [k, o] of [...pairs].filter(x => x[1].s >= least).sort((a, b) => b[1].s - a[1].s)) {
    const i = Math.floor(k / size), j = k % size
    if (left[i] <= 0 || left[j] <= 0) continue
    left[i]--; left[j]--
    out.push({ a: docs[i].id, b: docs[j].id, kind: 'shared', why: o.t.sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => [...shown.get(x[0])!].sort((a, b) => b[1] - a[1])[0][0]).join(', ') })
  }
  return out
}

const branches = (t: TreeNode[]): string => t.map(n => n.text + ' ' + branches(n.children)).join(' ')
export function graph(db: Db, cards: Cards, now = Date.now()): Graph {
  const nodes: GraphNode[] = [], edges: GraphEdge[] = [], docs: { id: string; text: string; title: string }[] = [], used = new Set<string>()
  const place = (n: GraphNode, inherit: string[] = []) => { nodes.push(n); for (const s of n.systems) { used.add(s); if (!inherit.includes(s)) edges.push({ a: n.id, b: 's:' + s, kind: 'system', why: '' }) } }
  const own = new Map<number, string[]>()
  for (const i of db.all('select * from items where trashed=0')) {
    const systems = db.all('select system s from item_systems where item_id=?', i.id).map(r => r.s as string)
    own.set(i.id, systems)
    place({ id: 'i:' + i.id, kind: 'entry', ref: i.id, label: i.title || 'Untitled', itemKind: i.kind, systems })
    if (i.kind !== 'review') docs.push({ id: 'i:' + i.id, title: i.title, text: [i.topic, ...JSON.parse(i.sections).filter((s: { key: string }) => s.key !== 'fulltext').map((s: { html: string }) => strip(s.html)), branches(JSON.parse(i.tree))].join(' ').slice(0, 12000) })
  }
  for (const l of db.all('select from_id a, to_id b from links')) if (own.has(l.a) && own.has(l.b)) edges.push({ a: 'i:' + l.a, b: 'i:' + l.b, kind: 'link', why: 'You linked these' })
  const tags = new Map<number, string[]>()
  for (const r of db.all('select note_id n, system s from note_systems')) tags.set(r.n, [...(tags.get(r.n) ?? []), r.s])
  const slip = new Set<number>()
  for (const c of db.all(`select * from cards where state>0 and suspended=0`)) if (recall(c, now, cards.optionsOf(c.deck_id)) < 0.8 || c.state === 3) slip.add(c.note_id)
  for (const n of db.all(`select * from notes where status='active'`)) {
    const f = JSON.parse(n.fields), text = strip(n.type === 'cloze' ? renderCloze(f.text ?? '', -1, true) : [f.header, f.front, f.back].filter(Boolean).join(' '))
    const parent = n.item_id && own.has(n.item_id) ? n.item_id as number : 0
    place({ id: 'c:' + n.id, kind: 'card', ref: n.id, label: text || 'Image card', systems: tags.get(n.id) ?? [], slipping: slip.has(n.id) }, parent ? own.get(parent) : [])
    if (parent) edges.push({ a: 'c:' + n.id, b: 'i:' + parent, kind: 'source', why: 'Card from this entry' })
    if (text) docs.push({ id: 'c:' + n.id, title: '', text })
  }
  for (const s of SYSTEMS) if (used.has(s.id)) nodes.push({ id: 's:' + s.id, kind: 'system', ref: 0, label: s.name, systems: [s.id] })
  const tied = new Set(edges.map(e => e.a + e.b))
  return { nodes, edges: [...edges, ...related(docs).filter(e => !tied.has(e.a + e.b) && !tied.has(e.b + e.a))] }
}
