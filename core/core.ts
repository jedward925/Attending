import { createHash } from 'node:crypto'
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Db, SCHEMA_VERSION } from './db.ts'
import { Cards, type NoteInput } from './cards.ts'
import { Library } from './library.ts'
import { Reviews } from './portions.ts'
import { ankiDecks, ankiImport, ankiProfiles } from './anki.ts'
import { stats } from './stats.ts'
import { suggest } from './taxonomy.ts'
import { abstractHtml, doiOf, find, sameArticle } from './clip.ts'
import { graph } from './graph.ts'
import { Near } from './near.ts'
import type { LocalId, ProviderId } from './ai/providers.ts'
import type { Level } from './ai/topics.ts'
import type { DeckOptions, Item, ItemKind, ItemPatch, Rating, Scope } from './types.ts'

export interface Settings { provider: ProviderId; localModel: LocalId; models: Partial<Record<ProviderId, string>>; baseUrl: string; level: Level; theme: 'system' | 'light' | 'dark'; group: 'system' | 'specialty'; textSize: number; mirror: string; confirmDelete: boolean }
const SETTINGS: Settings = { provider: 'local', localModel: 'e4b', models: { anthropic: 'claude-opus-5-6' }, baseUrl: '', level: 2, theme: 'system', group: 'system', textSize: 18, mirror: '', confirmDelete: true }
const IMAGES: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp' }
const KEEP = 30

export class Core {
  db: Db; cards: Cards; library: Library; reviews: Reviews; near: Near
  readonly media: string; readonly files: string; readonly backups: string
  constructor(public dir: string, private now: () => number = Date.now) {
    this.media = join(dir, 'media'); this.files = join(dir, 'files'); this.backups = join(dir, 'backups')
    for (const d of [dir, this.media, this.files, this.backups]) mkdirSync(d, { recursive: true, mode: 0o700 })
    this.db = new Db(join(dir, 'attending.db'))
    this.cards = new Cards(this.db, now); this.library = new Library(this.db, now); this.reviews = new Reviews(this.db, this.library); this.near = new Near(this.db)
  }

  settings(): Settings { return { ...SETTINGS, ...Object.fromEntries(this.db.all('select * from settings').filter(r => r.key in SETTINGS).map(r => [r.key, JSON.parse(r.value)])) } }
  setSettings(s: Partial<Settings>) { for (const [k, v] of Object.entries(s)) if (k in SETTINGS) this.db.insert('settings', { key: k, value: JSON.stringify(v) }) }

  private stamp() { const d = new Date(this.now()); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}` }
  backup(): string {
    const name = `Attending ${this.stamp()}.db`
    const out = join(this.backups, name)
    if (!existsSync(out)) this.db.sql.prepare('vacuum into ?').run(out)
    for (const f of this.listBackups().slice(KEEP)) rmSync(join(this.backups, f.name), { force: true })
    const { mirror } = this.settings()
    if (mirror && existsSync(mirror)) {
      const to = join(mirror, 'Attending backup')
      mkdirSync(to, { recursive: true })
      copyFileSync(out, join(to, 'Attending.db.part'))
      renameSync(join(to, 'Attending.db.part'), join(to, 'Attending.db'))
      for (const d of ['media', 'files']) cpSync(join(this.dir, d), join(to, d), { recursive: true, force: false, errorOnExist: false })
    }
    return name
  }
  dailyBackup() { const b = this.listBackups()[0]; if (!b || this.now() - b.at > 20 * 3600000) this.backup() }
  listBackups() { return readdirSync(this.backups).filter(f => /^Attending .*\.db$/.test(f)).map(name => { const s = statSync(join(this.backups, name)); return { name, at: s.mtimeMs, bytes: s.size } }).sort((a, b) => b.name.localeCompare(a.name)) }
  restore(name: string) {
    const src = join(this.backups, basename(name))
    if (!existsSync(src)) throw new Error('That backup is missing.')
    const t = new DatabaseSync(src, { readOnly: true })
    try {
      const ok = Object.values(t.prepare('pragma quick_check').get() as object)[0] === 'ok' && (t.prepare('pragma user_version').get() as any).user_version <= SCHEMA_VERSION
      if (!ok) throw new Error('That backup is damaged and was not used.')
    } finally { t.close() }
    this.backup()
    this.db.close()
    const path = join(this.dir, 'attending.db')
    for (const s of ['-wal', '-shm']) rmSync(path + s, { force: true })
    copyFileSync(src, path + '.new'); renameSync(path + '.new', path)
    this.db = new Db(path); this.cards = new Cards(this.db, this.now); this.library = new Library(this.db, this.now); this.reviews = new Reviews(this.db, this.library); this.near = new Near(this.db)
  }

  saveImage(data: Uint8Array, mime: string): string {
    const ext = IMAGES[mime]
    if (!ext) throw new Error('Attending can store PNG, JPEG, GIF and WebP images.')
    const name = createHash('sha256').update(data).digest('hex').slice(0, 24) + ext
    if (!existsSync(join(this.media, name))) writeFileSync(join(this.media, name), data)
    return '/media/' + name
  }
  attach(itemId: number, name: string, data: Uint8Array): number {
    if (Buffer.from(data.subarray(0, 1024)).indexOf('%PDF-') < 0) throw new Error(`${name} is not a PDF.`)
    const stored = createHash('sha256').update(data).digest('hex').slice(0, 24) + '.pdf'
    if (!existsSync(join(this.files, stored))) writeFileSync(join(this.files, stored), data)
    return this.db.tx(() => { this.library.awaited(itemId); return this.library.addFile(itemId, basename(name), stored) })
  }
  settle(id: number): number {
    const it = this.library.get(id), f = it.files[0], text = (f && this.db.get('select text from files where id=?', f.id)?.text as string) || '', doi = it.source.doi || doiOf(text.slice(0, 8000))
    const to = f && doi ? find(this, { doi, pmid: '', title: '' }, id) : 0
    if (!to || !sameArticle('', doi, text) || this.library.get(to).files.length) return id
    this.db.tx(() => { this.library.awaited(to); this.library.clearFill(to, true); this.library.moveFile(f.id, to); this.sweep(this.library.destroy(id)) })
    return to
  }
  filePath(id: number): string {
    const f = this.db.get('select stored from files where id=?', id)
    if (!f) throw new Error('That file is missing.')
    return join(this.files, f.stored)
  }
  private sweep(stored: string[]) { for (const s of stored) if (s && extname(s) === '.pdf' && !this.db.get('select 1 x from files where stored=?', s)) rmSync(join(this.files, basename(s)), { force: true }) }
  read(kind: 'media' | 'files', name: string): Uint8Array { return readFileSync(join(kind === 'media' ? this.media : this.files, basename(name))) }

  api = {
    settings: () => this.settings(),
    setSettings: (s: Partial<Settings>) => this.setSettings(s),
    overview: () => {
      const o = this.library.overview()
      for (const [id, v] of Object.entries(o.systems)) if (v.cards) { const c = this.cards.counts({ system: id }); v.due = c.fresh + c.learning + c.review }
      for (const [id, v] of Object.entries(o.specialties)) if (v.cards) { const c = this.cards.counts({ specialty: id }); v.due = c.fresh + c.learning + c.review }
      return { ...o, due: this.cards.counts({}), drafts: this.db.get(`select count(*) n from notes where status='draft'`)!.n as number }
    },
    items: (f: Parameters<Library['list']>[0]) => this.library.list(f),
    item: (id: number) => this.library.get(id),
    createItem: (kind: ItemKind, preset?: Partial<Item>) => this.library.create(kind, preset),
    saveItem: (i: ItemPatch) => this.library.save(i),
    trashItem: (id: number, on: boolean) => this.library.trash(id, on),
    near: (id: number) => this.near.to(id),
    waiting: () => this.library.waiting(),
    clearFill: (id: number, again: boolean) => this.library.clearFill(id, again),
    clipped: () => this.library.clipped(),
    dropRecap: (id: number) => this.library.dropRecap(id),
    retype: (id: number, kind: ItemKind) => this.library.retype(id, kind),
    destroyItem: (id: number) => this.sweep(this.library.destroy(id)),
    emptyTrash: () => this.sweep(this.library.list({ trashed: true }).flatMap(i => this.library.destroy(i.id))),
    attach: (itemId: number, name: string, data: Uint8Array) => this.attach(itemId, name, data),
    settle: (id: number) => this.settle(id),
    setFileText: (id: number, text: string, pages: number) => this.library.setFileText(id, text, pages),
    keepsPdf: (id: number, fileId: number) => { const it = this.library.get(id), f = it.files.find(f => f.id === fileId), text = this.db.get('select text from files where id=?', fileId)?.text as string ?? ''; if (!f || sameArticle(it.title, it.source.doi ?? '', text)) return true; this.sweep([this.library.removeFile(fileId)]); if (it.source.abs) this.library.addPart(id, { key: 'abstract', label: 'Abstract', html: abstractHtml(it.source.abs) }); return false },
    swapFile: (from: number, to: number, at: Parameters<Library['moveMarks']>[2]) => {
      const a = this.db.get('select item_id i from files where id=?', from), b = this.db.get('select item_id i from files where id=?', to)
      if (from === to || !a || a.i !== b?.i) throw new Error('That file is missing.')
      this.sweep(this.db.tx(() => { this.library.moveMarks(from, to, at); return [this.library.removeFile(from)] }))
    },
    removeFile: (id: number) => this.sweep([this.library.removeFile(id)]),
    marks: (itemId: number) => this.library.marks(itemId),
    addMark: (m: Parameters<Library['addMark']>[0]) => this.library.addMark(m),
    setMark: (...a: Parameters<Library['setMark']>) => this.library.setMark(...a),
    dropMark: (id: number) => this.library.dropMark(id),
    saveImage: (data: Uint8Array, mime: string) => this.saveImage(data, mime),
    search: (q: string) => this.library.search(q),
    suggest: (t: string, title?: string) => suggest(t, title),
    decks: () => this.cards.decks(),
    saveDeck: (d: { id?: number; name: string; options?: Partial<DeckOptions> | null }) => this.cards.saveDeck(d),
    deleteDeck: (id: number) => this.cards.deleteDeck(id),
    extraNew: (id: number, n: number) => this.cards.extraNew(id, n),
    study: (s: Scope, prefer?: number | null) => this.cards.study(s, prefer),
    answer: (id: number, r: Rating, ms: number) => this.cards.answer(id, r, ms),
    undo: () => this.cards.undo(),
    undoLabel: () => this.cards.undoLabel(),
    card: (id: number) => this.cards.card(id),
    history: (id: number) => this.cards.history(id),
    note: (id: number) => ({ ...this.cards.note(id), deckId: this.cards.deckOfNote(id) }),
    saveNote: (n: NoteInput) => this.cards.saveNote(n),
    bulk: (...a: Parameters<Cards['bulk']>) => this.cards.bulk(...a),
    browse: (q: string) => this.cards.browse(q),
    tags: () => this.cards.tags(),
    graph: () => graph(this.db, this.cards, this.now()),
    drafts: () => this.cards.drafts(),
    accept: (ids: number[]) => this.cards.accept(ids),
    deleteNotes: (ids: number[]) => this.cards.deleteNotes(ids),
    gather: (o: Parameters<Reviews['gather']>[0]) => this.reviews.gather(o),
    makeReview: (title: string, picks: { id: string; part: string }[]) => this.reviews.make(title, picks),
    reviewChanges: (id: number) => this.reviews.changes(id),
    updateReview: (id: number) => this.reviews.update(id),
    insert: (itemId: number, spot: string, html: string) => this.reviews.insert(itemId, spot, html),
    stats: () => stats(this.db, this.cards, this.now()),
    ankiProfiles: () => ankiProfiles(),
    ankiDecks: (p: string) => ankiDecks(p),
    ankiImport: (p: string, d: string[]) => { this.backup(); const r = ankiImport(this.db, this.cards, this.media, p, d); this.cards.forgetUndo(); return r },
    backups: () => this.listBackups(),
    backupNow: () => this.backup(),
    restore: (n: string) => this.restore(n),
    folder: () => this.dir,
  }
}
export type Api = { [K in keyof Core['api']]: (...a: Parameters<Core['api'][K]>) => Promise<Awaited<ReturnType<Core['api'][K]>>> }
