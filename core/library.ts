import type { Db } from './db.ts'
import type { FileRow, Item, ItemKind, ItemSummary, TreeNode } from './types.ts'
import { kindOf } from './taxonomy.ts'
import { strip, tagList, tagText } from './util.ts'

const treeText = (t: TreeNode[]): string => t.map(n => n.text + ' ' + treeText(n.children)).join(' ')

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
  get(id: number): Item & { files: FileRow[]; backlinks: { id: number; title: string; kind: ItemKind }[]; cards: number } {
    const r = this.db.get('select * from items where id=?', id)
    if (!r) throw new Error('That entry no longer exists.')
    return {
      ...this.row(r), files: this.db.all(`select id, item_id, name, stored, pages, text<>'' has_text from files where item_id=?`, id),
      backlinks: this.db.all('select i.id, i.title, i.kind from links l join items i on i.id=l.from_id where l.to_id=? and i.trashed=0 order by i.title', id),
      cards: this.db.get(`select count(*) k from notes where item_id=? and status='active'`, id)!.k,
    }
  }
  save(i: Pick<Item, 'id'> & Partial<Item>) {
    this.db.tx(() => {
      const old = this.db.get('select * from items where id=?', i.id)
      if (!old) throw new Error('That entry no longer exists.')
      this.db.run('update items set title=?, specialty=?, topic=?, tags=?, sections=?, tree=?, source=?, pinned=?, modified=? where id=?', i.title ?? old.title, i.specialty ?? old.specialty, i.topic ?? old.topic, i.tags ? tagText(i.tags) : old.tags,
        i.sections ? JSON.stringify(i.sections) : old.sections, i.tree ? JSON.stringify(i.tree) : old.tree, i.source ? JSON.stringify(i.source) : old.source, i.pinned === undefined ? old.pinned : +i.pinned, this.now(), i.id)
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
      for (const q of ['delete from files where item_id=?', 'delete from item_systems where item_id=?', 'delete from links where from_id=?', 'delete from links where to_id=?', 'delete from portions where review_id=?', 'update notes set item_id=null where item_id=?', 'delete from items where id=?']) this.db.run(q, id)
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
    this.db.run(`insert into search(kind, ref, title, body) values('item', ?, ?, ?)`, id, it.title, [it.topic, it.tags.join(' ').replace(/[_:]+/g, ' '), strip(html), treeText(it.tree), Object.values(it.source).join(' '), ...files.map(f => f.name + ' ' + f.text)].join(' '))
  }
  list(f: { kind?: ItemKind; system?: string; specialty?: string; trashed?: boolean; sort?: 'modified' | 'title' } = {}): ItemSummary[] {
    const where = [f.trashed ? 'i.trashed>0' : 'i.trashed=0'], a: any[] = []
    if (f.kind) { where.push('i.kind=?'); a.push(f.kind) }
    if (f.specialty) { where.push('i.specialty=?'); a.push(f.specialty === 'none' ? '' : f.specialty) }
    if (f.system === 'none') where.push('not exists(select 1 from item_systems s where s.item_id=i.id)')
    else if (f.system) { where.push('exists(select 1 from item_systems s where s.item_id=i.id and s.system=?)'); a.push(f.system) }
    return this.db.all(`select i.*, (select count(*) from notes n where n.item_id=i.id and n.status='active') cards, (select count(*) from files x where x.item_id=i.id) files
      from items i where ${where.join(' and ')} order by i.pinned desc, ${f.sort === 'title' ? 'i.title collate nocase' : 'i.modified desc'}`, ...a).map(r => {
      const { sections, tree, ...rest } = this.row(r)
      return { ...rest, cards: r.cards, files: r.files, excerpt: (treeText(tree) + ' ' + strip(sections.map(s => s.html).join(' '))).trim().slice(0, 180) }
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
  removeFile(id: number): string {
    const f = this.db.get('select * from files where id=?', id)
    if (!f) return ''
    this.db.run('delete from files where id=?', id)
    this.index(f.item_id)
    return f.stored
  }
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
