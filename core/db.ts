import { DatabaseSync } from 'node:sqlite'

export const SCHEMA_VERSION = 7

const V1 = `
create table settings(key text primary key, value text not null);
create table items(id integer primary key, kind text not null, title text not null, specialty text not null default '', topic text not null default '',
  tags text not null default '', sections text not null, tree text not null default '[]', source text not null default '{}',
  created integer not null, modified integer not null, pinned integer not null default 0, trashed integer not null default 0);
create table item_systems(item_id integer not null, system text not null, primary key(item_id, system)) without rowid;
create table links(from_id integer not null, to_id integer not null, primary key(from_id, to_id)) without rowid;
create table files(id integer primary key, item_id integer not null, name text not null, stored text not null, pages integer not null default 0, text text not null default '', created integer not null);
create table decks(id integer primary key, name text not null unique, options text, extra_day integer not null default 0, extra_new integer not null default 0);
create table notes(id integer primary key, guid text not null unique, type text not null, fields text not null, tags text not null default '', specialty text not null default '',
  status text not null default 'active', item_id integer, quote text not null default '', created integer not null, modified integer not null);
create table note_systems(note_id integer not null, system text not null, primary key(note_id, system)) without rowid;
create table cards(id integer primary key, note_id integer not null, ord integer not null, deck_id integer not null, state integer not null default 0,
  due_at integer not null default 0, due_day integer not null default 0, stability real not null default 0, difficulty real not null default 0,
  reps integer not null default 0, lapses integer not null default 0, interval integer not null default 0, step integer not null default 0, last_review integer not null default 0,
  suspended integer not null default 0, buried_until integer not null default 0, flag integer not null default 0, position integer not null default 0, unique(note_id, ord));
create table reviews(id integer primary key, card_id integer not null, deck_id integer not null, rating integer not null, state integer not null, interval integer not null,
  last_interval integer not null, stability real not null default 0, difficulty real not null default 0, ms integer not null default 0, day integer not null);
create index cards_due on cards(state, suspended, due_day);
create index cards_deck on cards(deck_id);
create index reviews_day on reviews(day);
create index reviews_card on reviews(card_id);
create index files_item on files(item_id);
create index notes_item on notes(item_id);
create virtual table search using fts5(kind unindexed, ref unindexed, title, body, tokenize='porter unicode61');
insert into decks(id, name) values (1, 'My cards');
`
const V2 = 'create table pages(system text primary key, text text not null, sources text not null, made integer not null);'
const V3 = `
drop table if exists practice;
create table reading(pmid text primary key, topic text not null, known integer not null, system text not null default '', status text not null default 'new', paper text not null, found integer not null);
create table portions(id integer primary key, review_id integer not null, item_id integer not null, spot text not null, part text not null, html text not null);
create index portions_review on portions(review_id);
`
const V4 = `create table fills(item_id integer not null, key text not null, html text not null, lines text not null, model text not null, made integer not null, primary key(item_id, key)) without rowid;`
const V5 = 'create table guidance(key text primary key, found text not null, checked integer not null) without rowid;'
const V7 = `alter table notes add column guide text not null default ''`
const V6 = `
create table marks(id integer primary key, file_id integer not null, page integer not null, y real not null, rects text not null, quote text not null, color text not null, note text not null default '', note_id integer not null default 0, created integer not null);
create index marks_file on marks(file_id);
`

export class Db {
  sql: DatabaseSync
  private cache = new Map<string, ReturnType<DatabaseSync['prepare']>>()
  private depth = 0
  constructor(public path: string) {
    this.sql = new DatabaseSync(path)
    this.sql.exec('pragma journal_mode=wal; pragma synchronous=normal; pragma busy_timeout=3000;')
    const v = (this.sql.prepare('pragma user_version').get() as { user_version: number }).user_version
    if (v > SCHEMA_VERSION) throw new Error('This library was saved by a newer version of Attending.')
    if (v < 1) this.tx(() => { this.sql.exec(V1); this.sql.exec('pragma user_version=1') })
    if (v < 2) this.tx(() => { this.sql.exec(V2); this.sql.exec('pragma user_version=2') })
    if (v < 3) this.tx(() => { this.sql.exec(V3); this.sql.exec('pragma user_version=3') })
    if (v < 4) this.tx(() => { this.sql.exec(V4); this.sql.exec('pragma user_version=4') })
    if (v < 5) this.tx(() => { this.sql.exec(V5); this.sql.exec('pragma user_version=5') })
    if (v < 6) this.tx(() => { this.sql.exec(V6); this.sql.exec('pragma user_version=6') })
    if (v < 7) this.tx(() => { this.sql.exec(V7); this.sql.exec('pragma user_version=7') })
  }
  private stmt(q: string) {
    let s = this.cache.get(q)
    if (!s) { s = this.sql.prepare(q); if (this.cache.size < 300) this.cache.set(q, s) }
    return s
  }
  all<T = any>(q: string, ...p: any[]): T[] { return this.stmt(q).all(...p) as T[] }
  get<T = any>(q: string, ...p: any[]): T | undefined { return this.stmt(q).get(...p) as T | undefined }
  run(q: string, ...p: any[]): number { return Number(this.stmt(q).run(...p).lastInsertRowid) }
  tx<T>(fn: () => T): T {
    if (this.depth) return fn()
    this.depth++
    this.sql.exec('begin immediate')
    try { const r = fn(); this.sql.exec('commit'); return r } catch (e) { this.sql.exec('rollback'); throw e } finally { this.depth-- }
  }
  insert(table: string, row: Record<string, any>) {
    const k = Object.keys(row)
    return this.run(`insert or replace into ${table}(${k.join(',')}) values(${k.map(() => '?').join(',')})`, ...k.map(x => row[x]))
  }
  close() { this.cache.clear(); this.sql.close() }
}
