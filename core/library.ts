import type { Db } from './db.ts'
import type { FileRow, Fill, FillLine, Item, ItemKind, ItemPatch, ItemSummary, Mark, MarkColor, Section, Source, TreeNode } from './types.ts'
import { kindOf, WEB_PARTS, withParts, wordsOf } from './taxonomy.ts'
import { strip, tagList, tagText } from './util.ts'
import { studyOf, type Study } from './studies.ts'
import { lacksPaper } from './where.ts'

const treeText = (t: TreeNode[]): string => t.map(n => n.text + ' ' + treeText(n.children)).join(' ')
const READ = (k: ItemKind) => k === 'case' || k === 'article'
const blank = (html: string) => !strip(html) && !/<(img|table)/.test(html)
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const COLORS: MarkColor[] = ['yellow', 'green', 'blue', 'pink']
export const lineHtml = (item: number, key: string, lines: FillLine[]) => lines.length ? `<ul>${lines.map((l, i) => `<li><p>${esc(l.text)} <a href="#/item/${item}?page=${l.page}&amp;line=${key}.${i}">${l.page ? `p. ${l.page}` : 'source'}</a></p></li>`).join('')}</ul>` : ''

export class Library {
  constructor(private db: Db, private now: () => number = Date.now) {}

  private row(r: any): Item {
    return { ...r, tags: tagList(r.tags), sections: JSON.parse(r.sections), tree: JSON.parse(r.tree), source: JSON.parse(r.source), pinned: !!r.pinned, trashed: !!r.trashed, systems: this.db.all('select system s from item_systems where item_id=?', r.id).map(x => x.s) }
  }
  create(kind: ItemKind, preset: Partial<Item> = {}): number {
    const now = this.now()
    return this.db.tx(() => {
      const id = this.db.run('insert into items(kind, title, specialty, topic, tags, sections, tree, source, created, modified) values(?,?,?,?,?,?,?,?,?,?)', kind, preset.title ?? '', preset.specialty ?? '', preset.topic ?? '', tagText(preset.tags ?? []),
        JSON.stringify(preset.sections ?? kindOf(kind).sections()), JSON.stringify(preset.tree ?? []), JSON.stringify(preset.source ?? {}), now, now)
      for (const s of preset.systems ?? []) this.db.run('insert or ignore into item_systems(item_id, system) values(?,?)', id, s)
      this.index(id)
      return id
    })
  }
  get(id: number): Item & { files: FileRow[]; backlinks: { id: number; title: string; kind: ItemKind }[]; cards: number; fills: Fill[]; waiting: boolean; study: Study | '' } {
    const r = this.db.get('select * from items where id=?', id)
    if (!r) throw new Error('That entry no longer exists.')
    const it = this.row(r)
    return {
      ...it, fills: this.fills(it), waiting: this.gaps(it).length > 0 || this.recapDue(it), study: this.study(it), files: this.db.all(`select id, item_id, name, stored, pages, text<>'' has_text from files where item_id=?`, id),
      backlinks: this.db.all('select i.id, i.title, i.kind from links l join items i on i.id=l.from_id where l.to_id=? and i.trashed=0 order by i.title', id),
      cards: this.db.get(`select count(*) k from notes where item_id=? and status='active'`, id)!.k,
    }
  }
  private study(it: Item, head?: string): Study | '' {
    if (!READ(it.kind)) return ''
    return it.source.study ?? studyOf({ kind: it.kind, title: it.title, text: (head ?? this.db.get('select substr(text,1,9000) t from files where item_id=? limit 1', it.id)?.t) || strip(it.sections.find(s => s.key === 'abstract')?.html ?? '') })
  }
  setStudy(id: number, study: Study | '') { if (study) this.db.run(`update items set source=json_set(source, '$.study', ?) where id=?`, study, id) }
  untyped(): { id: number; kind: ItemKind; pmid: string }[] { return this.db.all(`select id, kind, json_extract(source, '$.pmid') pmid from items where trashed=0 and kind in ('case', 'article') and json_extract(source, '$.pmid')<>'' and json_extract(source, '$.study') is null`) }
  material(it: Item): (FillLine & { key: string })[] {
    const paper = this.fills(it).filter(f => f.state !== 'none').flatMap(f => { const now = strip(it.sections.find(s => s.key === f.key)!.html); return f.lines.filter(l => now.includes(l.text)).map(l => ({ ...l, key: f.key })) })
    if (paper.length >= 3) return paper
    const own = it.sections.filter(s => s.key !== 'abstract' && s.key !== 'fulltext' && !this.db.get('select 1 x from fills where item_id=? and key=?', it.id, s.key)).flatMap(s => s.html.split(/<\/(?:p|li|h\d|td|summary)>/)).map(h => strip(h).replace(/\s+/g, ' ').trim()).filter(t => t.length > 12).map(text => ({ text, quote: text, page: 0, own: true, key: '' }))
    return own.reduce((n, l) => n + l.text.length, 0) > 200 ? [...paper, ...own].slice(0, 80) : []
  }
  recapDue(it: Item): boolean { return READ(it.kind) && !it.trashed && it.tags.includes('read') && !this.db.get(`select 1 x from fills where item_id=? and key='recap'`, it.id) && this.material(it).length > 0 }
  dropRecap(id: number) { this.db.run(`update fills set lines='[]' where item_id=? and key='recap'`, id) }
  private fills(it: Item): Fill[] {
    return this.db.all('select * from fills where item_id=?', it.id).map(f => { const now = it.sections.find(s => s.key === f.key)?.html ?? ''; return { key: f.key, lines: JSON.parse(f.lines), model: f.model, made: f.made, state: !f.html || blank(now) ? 'none' : strip(now) === strip(f.html) ? 'filled' : 'edited' } })
  }
  filled(id: number): Set<string> { return new Set(this.fills(this.row(this.db.get('select * from items where id=?', id))).filter(f => f.state === 'filled').map(f => f.key)) }
  gaps(it: Item): Section[] {
    if (!READ(it.kind) || it.trashed) return []
    const source = this.db.get('select 1 x from files where item_id=? and length(text)>400', it.id) || it.sections.some(s => (s.key === 'abstract' || s.key === 'fulltext') && !blank(s.html)) || it.source.pmid
    if (!source) return []
    const done = new Set(this.db.all('select key from fills where item_id=?', it.id).map(r => r.key))
    return kindOf(it.kind).sections().filter(t => (it.source.study !== 'web' || WEB_PARTS.includes(t.key)) && !done.has(t.key) && blank(it.sections.find(s => s.key === t.key)?.html ?? ''))
  }
  waiting(): number[] { return this.db.all(`select * from items where trashed=0 and kind in ('case', 'article') order by modified desc`).map(r => this.row(r)).filter(i => this.gaps(i).length || this.recapDue(i)).map(i => i.id) }
  fill(id: number, found: { key: string; lines: FillLine[] }[], model: string): number {
    return this.db.tx(() => {
      const r = this.db.get('select * from items where id=?', id)
      if (!r) throw new Error('That entry no longer exists.')
      const it = this.row(r), open = this.gaps(it).filter(g => found.some(f => f.key === g.key)), base = kindOf(it.kind).sections()
      let n = 0
      for (const g of open) {
        const { lines } = found.find(f => f.key === g.key)!, html = lineHtml(id, g.key, lines)
        this.db.insert('fills', { item_id: id, key: g.key, html, lines: JSON.stringify(lines), model, made: this.now() })
        n += lines.length
        if (!html) continue
        const at = it.sections.findIndex(s => s.key === g.key)
        if (at >= 0) it.sections[at] = { ...it.sections[at], html }
        else {
          const order = base.map(s => s.key), after = it.sections.reduce((k, s, i) => { const p = order.indexOf(s.key); return p >= 0 && p < order.indexOf(g.key) ? i : k }, -1)
          const first = it.sections.findIndex(s => order.includes(s.key))
          it.sections.splice(after >= 0 ? after + 1 : first >= 0 ? first : it.sections.filter(s => s.key === 'notes').length, 0, { ...g, html })
        }
      }
      const recap = found.find(f => f.key === 'recap')
      if (recap && !this.db.get(`select 1 x from fills where item_id=? and key='recap'`, id)) { this.db.insert('fills', { item_id: id, key: 'recap', html: '', lines: JSON.stringify(recap.lines), model, made: this.now() }); n += recap.lines.length }
      this.db.run('update items set sections=? where id=?', JSON.stringify(it.sections), id)
      this.index(id)
      return n
    })
  }
  clearFill(id: number, again: boolean) {
    this.db.tx(() => {
      const it = this.row(this.db.get('select * from items where id=?', id)), mine = this.fills(it)
      const drop = new Set(mine.filter(f => f.state === 'filled').map(f => f.key))
      if (drop.size) this.db.run('update items set sections=? where id=?', JSON.stringify(it.sections.map(s => drop.has(s.key) ? { ...s, html: '' } : s)), id)
      if (!again) this.dropRecap(id)
      if (again) this.db.run(`delete from fills where item_id=? and key in (select value from json_each(?))`, id, JSON.stringify(mine.filter(f => f.state !== 'edited').map(f => f.key)))
      this.index(id)
    })
  }
  mark(id: number, title: string) { this.db.run(`update items set source=json_set(source, '$.clip', ?) where id=?`, title, id) }
  made(id: number, what: string) { this.db.run(`update items set source=json_set(source, '$.made', ?) where id=?`, what, id) }
  clipped(): number[] { return this.db.all(`select id from items where trashed=0 and json_extract(source, '$.clip') is not null order by id`).map(r => r.id) }
  addPart(id: number, part: Section) {
    const it = this.row(this.db.get('select * from items where id=?', id))
    if (it.sections.some(s => s.key === part.key && !blank(s.html))) return
    this.db.run('update items set sections=? where id=?', JSON.stringify([...it.sections.filter(s => s.key !== part.key), part]), id)
    this.index(id)
  }
  learned(id: number, p: { title?: string; source: Partial<Source>; systems: string[]; specialty: string }) {
    const it = this.row(this.db.get('select * from items where id=?', id)), { clip = '', abs: _, ...old } = it.source
    this.db.tx(() => {
      this.db.run('update items set title=?, source=?, specialty=? where id=?', p.title && (it.title === clip || !it.title) ? p.title : it.title, JSON.stringify({ ...p.source, ...Object.fromEntries(Object.entries(old).filter(([k, v]) => v && !(k in p.source && ['authors', 'journal', 'year'].includes(k)))), ...(old.study !== undefined ? { study: old.study } : {}) }), it.specialty || p.specialty, id)
      if (!it.systems.length) for (const s of p.systems) this.db.run('insert or ignore into item_systems(item_id, system) values(?,?)', id, s)
      this.index(id)
    })
  }
  retype(id: number, kind: ItemKind) {
    const it = this.row(this.db.get('select * from items where id=?', id))
    const text = it.sections.filter(s => s.key === 'abstract' || s.key === 'fulltext')
    if (it.kind === kind || it.sections.some(s => !blank(s.html) && !text.includes(s))) return
    this.db.run('update items set kind=?, sections=? where id=?', kind, JSON.stringify([...kindOf(kind).sections(), ...text]), id)
    this.index(id)
  }
  save(i: ItemPatch) {
    this.db.tx(() => {
      const old = this.db.get('select * from items where id=?', i.id)
      if (!old) throw new Error('That entry no longer exists.')
      const sections = i.sections ?? (i.parts ? withParts(JSON.parse(old.sections), i.parts) : null)
      this.db.run('update items set title=?, specialty=?, topic=?, tags=?, sections=?, tree=?, source=?, pinned=?, modified=? where id=?', i.title ?? old.title, i.specialty ?? old.specialty, i.topic ?? old.topic, i.tags ? tagText(i.tags) : old.tags,
        sections ? JSON.stringify(sections) : old.sections, i.tree ? JSON.stringify(i.tree) : old.tree, i.source ? JSON.stringify(i.source) : old.source, i.pinned === undefined ? old.pinned : +i.pinned, this.now(), i.id)
      if (i.systems) {
        this.db.run('delete from item_systems where item_id=?', i.id)
        for (const s of new Set(i.systems)) this.db.run('insert into item_systems(item_id, system) values(?,?)', i.id, s)
      }
      this.index(i.id)
    })
  }
  trash(id: number, on: boolean) { this.db.tx(() => { this.db.run('update items set trashed=? where id=?', on ? this.now() : 0, id); this.index(id) }) }
  destroy(id: number): string[] {
    return this.db.tx(() => {
      const stored = this.db.all('select stored s from files where item_id=?', id).map(r => r.s)
      for (const q of ['delete from marks where file_id in (select id from files where item_id=?)', 'delete from files where item_id=?', 'delete from item_systems where item_id=?', 'delete from links where from_id=?', 'delete from links where to_id=?', 'delete from portions where review_id=?', 'delete from fills where item_id=?', 'update notes set item_id=null where item_id=?', 'delete from items where id=?']) this.db.run(q, id)
      this.index(id)
      return stored
    })
  }
  index(id: number) {
    this.db.run(`delete from search where kind='item' and ref=?`, id)
    this.db.run('delete from links where from_id=?', id)
    const r = this.db.get('select * from items where id=?', id)
    if (!r) return
    const it = this.row(r)
    const html = it.sections.map(s => s.html).join(' ')
    for (const m of html.matchAll(/href="#\/item\/(\d+)"/g)) if (+m[1] !== id) this.db.run('insert or ignore into links(from_id, to_id) values(?,?)', id, +m[1])
    if (it.trashed) return
    const files = this.db.all('select name, text from files where item_id=?', id)
    this.db.run(`insert into search(kind, ref, title, body) values('item', ?, ?, ?)`, id, it.title, [it.topic, it.tags.join(' ').replace(/[_:]+/g, ' '), strip(html), treeText(it.tree), Object.entries(it.source).filter(([k]) => k !== 'clip' && k !== 'made').map(x => x[1]).join(' '), ...this.db.all('select note from marks where file_id in (select id from files where item_id=?)', id).map(m => m.note), ...files.map(f => f.name + ' ' + f.text)].join(' '))
  }
  list(f: { kind?: ItemKind | 'papers'; system?: string; specialty?: string; trashed?: boolean; sort?: 'modified' | 'title' } = {}): ItemSummary[] {
    const where = [f.trashed ? 'i.trashed>0' : 'i.trashed=0'], a: any[] = []
    if (f.kind === 'papers') where.push(`i.kind in ('case', 'article')`)
    else if (f.kind) { where.push('i.kind=?'); a.push(f.kind) }
    if (f.specialty) { where.push('i.specialty=?'); a.push(f.specialty === 'none' ? '' : f.specialty) }
    if (f.system === 'none') where.push('not exists(select 1 from item_systems s where s.item_id=i.id)')
    else if (f.system) { where.push('exists(select 1 from item_systems s where s.item_id=i.id and s.system=?)'); a.push(f.system) }
    return this.db.all(`select i.*, (select count(*) from notes n where n.item_id=i.id and n.status='active') cards, (select count(*) from files x where x.item_id=i.id) files,
      case when i.kind in ('case', 'article') then (select substr(x.text,1,9000) from files x where x.item_id=i.id limit 1) end head
      from items i where ${where.join(' and ')} order by i.pinned desc, ${f.sort === 'title' ? 'i.title collate nocase' : 'i.modified desc'}`, ...a).map(r => {
      const { head, ...own } = r, it = this.row(own), { sections, tree, ...rest } = it
      return { ...rest, study: this.study(it, head ?? ''), cards: r.cards, files: r.files, readable: r.files > 0 || !!wordsOf(sections), lacks: lacksPaper(it, r.files), excerpt: (treeText(tree) + ' ' + strip(sections.map(s => s.html).join(' ').replace(/ ?<a href="#\/item\/\d+\?page=[^>]*>[^<]*<\/a>/g, ''))).trim().slice(0, 180) }
    })
  }
  addFile(itemId: number, name: string, stored: string): number {
    const id = this.db.run('insert into files(item_id, name, stored, created) values(?,?,?,?)', itemId, name, stored, this.now())
    this.index(itemId)
    return id
  }
  setFileText(id: number, text: string, pages: number) {
    this.db.run('update files set text=?, pages=? where id=?', text, pages, id)
    this.index(this.db.get('select item_id i from files where id=?', id)!.i)
  }
  awaited(id: number) {
    const r = this.db.get('select * from items where id=?', id), it = r && this.row(r)
    if (!it || !lacksPaper(it, this.db.get('select count(*) k from files where item_id=?', id)!.k)) return
    this.clearFill(id, true)
    if (!it.tags.includes('read') && !it.tags.includes('to-read')) this.db.run('update items set tags=? where id=?', tagText([...it.tags, 'to-read']), id)
  }
  moveFile(id: number, to: number) { this.db.run('update files set item_id=? where id=?', to, id); this.index(to) }
  moveMarks(from: number, to: number, at: Pick<Mark, 'id' | 'page' | 'y' | 'rects'>[]) {
    const pages = this.db.get('select pages p from files where id=?', to)?.p || 1
    this.db.run('update marks set file_id=?, rects=?, page=min(page, ?) where file_id=?', to, '[]', pages, from)
    for (const m of at) this.db.run('update marks set page=?, y=?, rects=? where id=? and file_id=?', m.page, m.y, JSON.stringify(m.rects), m.id, to)
  }
  removeFile(id: number): string {
    const f = this.db.get('select * from files where id=?', id)
    if (!f) return ''
    this.db.run('delete from marks where file_id=?', id)
    this.db.run('delete from files where id=?', id)
    this.index(f.item_id)
    return f.stored
  }
  marks(itemId: number): Mark[] {
    return this.db.all('select m.*, n.id card from marks m join files f on f.id=m.file_id left join notes n on n.id=m.note_id where f.item_id=? order by m.file_id, m.page, m.y, m.id', itemId)
      .map(m => ({ id: m.id, fileId: m.file_id, page: m.page, y: m.y, rects: JSON.parse(m.rects), quote: m.quote, color: m.color, note: m.note, cardId: m.card ?? 0 }))
  }
  private owner(fileId: number): number { const f = this.db.get('select item_id i from files where id=?', fileId); if (!f) throw new Error('That file is missing.'); return f.i }
  addMark(m: Omit<Mark, 'id' | 'cardId'> & { id?: number; cardId?: number }): number {
    const item = this.owner(m.fileId), unit = (n: number) => Math.min(1, Math.max(0, +n || 0)), free = m.id && !this.db.get('select 1 x from marks where id=?', m.id)
    const rects = m.rects.map(r => ({ x: unit(r.x), y: unit(r.y), w: unit(r.w), h: unit(r.h) })).filter(r => r.w && r.h)
    return this.db.tx(() => {
      const id = this.db.run('insert into marks(id, file_id, page, y, rects, quote, color, note, note_id, created) values(?,?,?,?,?,?,?,?,?,?)', free ? m.id : null, m.fileId, m.page, unit(m.y), JSON.stringify(rects), m.quote, COLORS.includes(m.color) ? m.color : COLORS[0], m.note, m.cardId ?? 0, this.now())
      if (m.note) this.index(item)
      return id
    })
  }
  setMark(id: number, p: { note?: string; color?: MarkColor; cardId?: number }) {
    const m = this.db.get('select * from marks where id=?', id)
    if (!m) return
    this.db.tx(() => {
      this.db.run('update marks set note=?, color=?, note_id=? where id=?', p.note ?? m.note, p.color && COLORS.includes(p.color) ? p.color : m.color, p.cardId ?? m.note_id, id)
      if (p.note !== undefined && p.note !== m.note) this.index(this.owner(m.file_id))
    })
  }
  dropMark(id: number) { const m = this.db.get('select * from marks where id=?', id); if (m) this.db.tx(() => { this.db.run('delete from marks where id=?', id); if (m.note) this.index(this.owner(m.file_id)) }) }
  search(q: string, limit = 40): { kind: 'item' | 'card'; ref: number; title: string; snippet: string; itemKind?: ItemKind }[] {
    const terms = q.toLowerCase().match(/[\p{L}\p{N}]+/gu)
    if (!terms?.length) return []
    return this.db.all(`select kind, ref, title, snippet(search, 3, '\u0001', '\u0002', '…', 18) snippet from search where search match ? order by bm25(search, 0, 0, 8, 1) limit ?`, terms.map(t => `"${t}"*`).join(' '), limit)
      .map(r => r.kind === 'item' ? { ...r, itemKind: this.db.get('select kind from items where id=?', r.ref)?.kind } : r)
  }
  overview(): { systems: Record<string, { items: number; cards: number; due: number }>; specialties: Record<string, { items: number; cards: number; due: number }>; kinds: Record<string, number>; none: { systems: number; specialties: number }; trashed: number } {
    const map = (items: any[], cards: any[]) => {
      const o: Record<string, { items: number; cards: number; due: number }> = {}
      for (const r of items) (o[r.k] ??= { items: 0, cards: 0, due: 0 }).items = r.n
      for (const r of cards) Object.assign(o[r.k] ??= { items: 0, cards: 0, due: 0 }, { cards: r.n })
      return o
    }
    return {
      systems: map(this.db.all('select s.system k, count(*) n from item_systems s join items i on i.id=s.item_id where i.trashed=0 group by 1'), this.db.all(`select s.system k, count(*) n from note_systems s join cards c on c.note_id=s.note_id join notes n on n.id=c.note_id where n.status='active' group by 1`)),
      specialties: map(this.db.all(`select specialty k, count(*) n from items where trashed=0 and specialty<>'' group by 1`), this.db.all(`select n.specialty k, count(*) n from notes n join cards c on c.note_id=n.id where n.status='active' and n.specialty<>'' group by 1`)),
      kinds: Object.fromEntries(this.db.all('select kind k, count(*) n from items where trashed=0 group by 1').map(r => [r.k, r.n])),
      none: { systems: this.db.get('select count(*) n from items i where trashed=0 and not exists(select 1 from item_systems s where s.item_id=i.id)')!.n, specialties: this.db.get(`select count(*) n from items where trashed=0 and specialty=''`)!.n },
      trashed: this.db.get('select count(*) n from items where trashed>0')!.n,
    }
  }
}
