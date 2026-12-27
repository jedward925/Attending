import type { Db } from './db.ts'
import type { Library } from './library.ts'
import type { ItemKind } from './types.ts'
import { strip } from './util.ts'

export const PARTS = ['Overview', 'Causes and risk factors', 'Pathophysiology', 'Presentation', 'Diagnosis and workup', 'Treatment', 'Complications and follow-up', 'More'] as const
export type Part = typeof PARTS[number]
const CLUES: [Part, RegExp][] = [
  ['Causes and risk factors', /etiolog|cause|risk factor|trigger|precipita|\bwhy\b|predispos/],
  ['Pathophysiology', /pathophys|pathogen|mechanism|physiology/],
  ['Presentation', /present|symptom|\bsigns?\b|manifest|clinical (feature|picture|course)|physical exam|\bexam\b|history|\bwhen\b|\bwhat\?|lesion|extra-?articular/],
  ['Diagnosis and workup', /diagnos|evaluat|work-?up|\btests?\b|testing|\blabs?\b|laborator|imaging|criteria|scor|staging|severity|differential|\bddx\b|screen|\becg\b|\bekg\b|smear|biops|assess|\bstep \d/],
  ['Treatment', /treat|manag|therap|medicat|drug|gdmt|anticoag|dosing|replet|replace|prophyla|surg|prevent|antibiotic|\brate control|rhythm control|ablation|pharmac/],
  ['Complications and follow-up', /complication|prognos|mortality|follow-?up|monitor|disposition|discharge|outcome/],
  ['Overview', /overview|definition|introduction|classification|general|\btypes?\b|epidemiolog|\bwho\b|background|\bwhat\b|basics/],
]
const VOID = new Set(['br', 'img', 'hr', 'col', 'input', 'wbr'])

export function blocksOf(html: string): { tag: string; html: string }[] {
  const out: { tag: string; html: string }[] = []
  let depth = 0, from = 0, tag = ''
  for (const m of html.matchAll(/<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi)) {
    const name = m[2].toLowerCase(), at = m.index!, end = at + m[0].length
    if (!depth && !m[1]) { if (html.slice(from, at).trim()) out.push({ tag: '', html: html.slice(from, at) }); from = at; tag = name }
    if (VOID.has(name)) { if (!depth) { out.push({ tag, html: html.slice(from, end) }); from = end } continue }
    depth += m[1] ? -1 : 1
    if (depth <= 0) { depth = 0; out.push({ tag, html: html.slice(from, end) }); from = end }
  }
  if (html.slice(from).trim()) out.push({ tag: '', html: html.slice(from) })
  return out
}

export interface Piece { spot: string; section: number; heading: string; path: string[]; html: string; from: number; to: number }
export function pieces(sections: { label: string; html: string }[]): Piece[] {
  const out: Piece[] = [], seen = new Map<string, number>()
  sections.forEach((s, section) => {
    const all = blocksOf(s.html), headed = all.some(b => /^h[1-6]$/.test(b.tag))
    const rank = (b: { tag: string; html: string }) => /^h[1-6]$/.test(b.tag) ? +b.tag[1] : !headed && b.tag === 'details' ? 7 : !headed && b.tag === 'p' && /^<p>\s*<(strong|b)>(?:(?!<\/\1>).)*<\/\1>\s*<\/p>$/s.test(b.html) && strip(b.html).length < 90 ? 7 : 0
    const base = sections.length > 1 ? s.label : ''
    let trail: { rank: number; text: string }[] = [], cur: { heading: string; path: string[]; html: string; from: number; body: boolean } | null = null, at = 0
    const close = () => {
      if (cur?.body) {
        const key = [...cur.path, cur.heading].filter(Boolean).join(' > '), n = seen.get(key) ?? 0
        seen.set(key, n + 1)
        out.push({ spot: n ? `${key} #${n + 1}` : key, section, heading: cur.heading, path: cur.path, html: cur.html, from: cur.from, to: at })
      }
      cur = null
    }
    for (const b of all) {
      const start = s.html.indexOf(b.html, at), r = rank(b)
      if (r) {
        close()
        const text = strip(b.tag === 'details' ? b.html.match(/<summary[^>]*>([\s\S]*?)<\/summary>/)?.[1] ?? '' : b.html).replace(/[:\s]+$/, '')
        trail = trail.filter(t => t.rank < r)
        cur = { heading: text, path: [base, ...trail.map(t => t.text)].filter(Boolean), html: b.html, from: start, body: b.tag === 'details' }
        trail.push({ rank: r, text })
      } else {
        cur ??= { heading: '', path: [base].filter(Boolean), html: '', from: start, body: false }
        cur.html += b.html
        if (strip(b.html) || /<img/.test(b.html)) cur.body = true
      }
      at = start + b.html.length
    }
    close()
  })
  return out
}

export function partOf(p: Pick<Piece, 'heading' | 'path'>): Part {
  for (const text of [p.heading, ...p.path.toReversed()]) {
    const t = text.toLowerCase()
    const hit = CLUES.map(([part, re]) => ({ part, at: t.search(re) })).filter(x => x.at >= 0).sort((a, b) => a.at - b.at)[0]
    if (hit) return hit.part
  }
  return 'More'
}

export interface Portion { id: string; itemId: number; title: string; kind: ItemKind; heading: string; path: string[]; html: string; words: number; part: Part; on: boolean; filled: boolean }
const STOP = new Set('the and for with from that this what when which how does did are was were can has have had into than then them their there about after before between during who why your you not patient patients syndrome disease acute chronic'.split(' '))
const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim()
const root = (w: string) => w.length > 5 ? w.replace(/(ies|es|s)$/, '').replace(/(ic|al|ing|ed|y)$/, '') : w.replace(/s$/, '')
const roots = (s: string) => { const w = fold(s).split(' ').filter(x => x.length > 1), k = w.filter(x => !STOP.has(x)); return [...new Set((k.length ? k : w).map(root))] }
const SHORT: Record<string, string> = { afib: 'atrial fibrillation', af: 'atrial fibrillation', chf: 'heart failure', hf: 'heart failure', pe: 'pulmonary embolism', dvt: 'deep vein thrombosis', vte: 'thrombosis', aki: 'kidney injury', cap: 'community pneumonia', uti: 'urinary infection', ra: 'rheumatoid arthritis', sle: 'lupus', gn: 'glomerulonephritis', dm: 'diabetes', aps: 'phospholipid', apls: 'phospholipid', cop: 'organizing pneumonia', aml: 'myeloid leukemia', apl: 'promyelocytic leukemia', ards: 'respiratory distress', copd: 'copd' }

const INNER = /<a [^>]*href="#\/item\/[^>]*>[\s\S]*?<\/a>/g
const same = (a: string, b: string) => { const f = (h: string) => strip(h).replace(/\s+/g, ' ').trim() + (h.match(/<img[^>]*src="[^"]*"/g) ?? []).map(x => x.match(/src="([^"]*)"/)![1]).join(); return f(a) === f(b) }

export function gather(library: Library, o: { topic?: string; system?: string; items?: number[] }): Portion[] {
  const list = library.list({ system: o.system || undefined, sort: 'title' }).filter(i => i.kind !== 'review' && (!o.items?.length || o.items.includes(i.id)))
  const topic = (o.topic ?? '').trim(), long = topic.split(/\s+/).map(w => SHORT[fold(w)] ?? w).join(' ')
  const wants = topic ? [...new Set([topic, long])].map(roots).filter(w => w.length) : []
  const at = (r: string) => r.length < 4 ? ` ${r} ` : ' ' + r
  const has = (text: string, w: string[]) => { const t = ` ${fold(text)} `; return w.every(r => t.includes(at(r))) }
  const out: (Portion & { score: number })[] = []
  for (const s of list) {
    const it = library.get(s.id)
    const parts = pieces(it.sections.filter(x => x.key !== 'abstract' && x.key !== 'fulltext'))
    const made = library.filled(s.id), names = new Set(it.sections.filter(x => made.has(x.key)).map(x => x.label))
    const named = wants.some(w => has(it.title, w))
    for (const p of parts) {
      const text = strip(p.html)
      if (!/<img/.test(p.html) && !strip(p.html.replace(INNER, '')).replace(p.heading, '').replace(/[\s:]+/g, '')) continue
      const where = [...p.path, p.heading].join(' ')
      const headed = wants.some(w => has(`${it.title} ${where}`, w)), told = wants.some(w => has(text, w))
      const often = wants.length ? Math.max(...wants.map(w => Math.min(...w.map(r => ` ${fold(text)} `.split(at(r)).length - 1)))) : 0
      if (wants.length && !named && !headed && !told) continue
      out.push({ id: `${it.id}|${p.spot}`, itemId: it.id, title: it.title || 'Untitled', kind: it.kind, heading: p.heading, path: p.path, html: p.html, words: text.split(' ').filter(Boolean).length, part: partOf(p), filled: names.has(p.path[0]), on: !names.has(p.path[0]) && (!wants.length || named || headed || often > 1), score: named ? 3 : headed ? 2 : often > 1 ? 1 : 0 })
    }
  }
  const best = new Map<number, number>()
  for (const p of out) best.set(p.itemId, Math.max(best.get(p.itemId) ?? 0, p.score))
  return out.map((p, i) => ({ p, i })).sort((a, b) => best.get(b.p.itemId)! - best.get(a.p.itemId)! || a.i - b.i).map(({ p: { score: _, ...p } }) => p)
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const lower = (html: string) => html.replace(/^<h([1-6])((?:"[^"]*"|[^>"])*)>([\s\S]*?)<\/h\1>/, (_, n: string, a: string, t: string) => { const k = Math.min(6, Math.max(3, +n + 1)); return `<h${k}${a}>${t}</h${k}>` })

export interface Change { row: number; title: string; heading: string; state: 'ready' | 'edited' | 'gone' }
export class Reviews {
  constructor(private db: Db, private library: Library) {}
  gather(o: Parameters<typeof gather>[1]) { return gather(this.library, o) }
  make(title: string, picks: { id: string; part: string }[]): number {
    const cache = new Map<number, { title: string; all: Piece[]; systems: string[]; specialty: string }>()
    const load = (id: number) => { let x = cache.get(id); if (!x) { const it = this.library.get(id); x = { title: it.title || 'Untitled', all: pieces(it.sections.filter(s => s.key !== 'abstract' && s.key !== 'fulltext')), systems: it.systems, specialty: it.specialty }; cache.set(id, x) } return x }
    const chosen = picks.map(p => { const cut = p.id.indexOf('|'), item = +p.id.slice(0, cut), spot = p.id.slice(cut + 1), piece = load(item).all.find(x => x.spot === spot); return { item, spot, part: PARTS.includes(p.part as Part) ? p.part as Part : 'More' as Part, piece } })
    if (chosen.some(c => !c.piece)) throw new Error('One of these notes changed while you were choosing. Gather the portions again.')
    if (!chosen.length) throw new Error('Choose at least one portion first.')
    const count = <T,>(l: T[]) => [...l.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<T, number>())].sort((a, b) => b[1] - a[1]).map(x => x[0])
    const sections = PARTS.filter(part => chosen.some(c => c.part === part)).map(part => {
      const mine = chosen.filter(c => c.part === part)
      return { key: part.toLowerCase().replace(/[^a-z]+/g, '-'), label: part, html: count(mine.map(c => c.item)).map(id => `<h2><a href="#/item/${id}">${esc(load(id).title)}</a></h2>${mine.filter(c => c.item === id).map(c => lower(c.piece!.html)).join('')}`).join('') }
    })
    return this.db.tx(() => {
      const id = this.library.create('review', { title: title.trim() || 'Review', sections, systems: count([...cache.values()].flatMap(c => c.systems)).slice(0, 3), specialty: count([...cache.values()].map(c => c.specialty).filter(Boolean))[0] ?? '' })
      for (const c of chosen) this.db.run('insert into portions(review_id, item_id, spot, part, html) values(?,?,?,?,?)', id, c.item, c.spot, c.part, lower(c.piece!.html))
      return id
    })
  }
  changes(id: number): Change[] {
    const page = this.library.get(id).sections.map(s => s.html).join('')
    const cache = new Map<number, { title: string; all: Piece[] } | null>()
    return this.db.all('select * from portions where review_id=? order by id', id).flatMap((r): Change[] => {
      if (!cache.has(r.item_id)) { const x = this.db.get('select trashed t from items where id=?', r.item_id); cache.set(r.item_id, x && !x.t ? { title: this.library.get(r.item_id).title, all: pieces(this.library.get(r.item_id).sections.filter(s => s.key !== 'abstract' && s.key !== 'fulltext')) } : null) }
      const src = cache.get(r.item_id), heading = String(r.spot).split(' > ').at(-1)!, now = src?.all.find(p => p.spot === r.spot)
      if (now && same(lower(now.html), r.html)) return []
      if (!page.includes(r.html)) return now ? [{ row: r.id as number, title: src!.title, heading, state: 'edited' }] : []
      return [{ row: r.id as number, title: src?.title ?? '', heading, state: now ? 'ready' : 'gone' }]
    })
  }
  update(id: number): number {
    return this.db.tx(() => {
      const ready = this.changes(id).filter(c => c.state === 'ready'), it = this.library.get(id)
      let sections = it.sections
      for (const c of ready) {
        const r = this.db.get('select * from portions where id=?', c.row)!
        const now = lower(pieces(this.library.get(r.item_id).sections.filter(s => s.key !== 'abstract' && s.key !== 'fulltext')).find(p => p.spot === r.spot)!.html)
        let done = false
        sections = sections.map(s => { if (done || !s.html.includes(r.html)) return s; done = true; const at = s.html.indexOf(r.html); return { ...s, html: s.html.slice(0, at) + now + s.html.slice(at + r.html.length) } })
        this.db.run('update portions set html=? where id=?', now, r.id)
      }
      if (ready.length) this.library.save({ id, sections })
      return ready.length
    })
  }
  insert(itemId: number, spot: string, html: string): void {
    const it = this.library.get(itemId), p = pieces(it.sections).find(x => x.spot === spot), n = p?.section ?? it.sections.length - 1
    this.library.save({ id: itemId, sections: it.sections.map((s, i) => i !== n ? s : p ? { ...s, html: s.html.slice(0, p.to) + html + s.html.slice(p.to) } : { ...s, html: s.html + html }) })
  }
}
