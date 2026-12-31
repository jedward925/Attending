import { randomUUID } from 'node:crypto'
import type { Db } from './db.ts'
import type { BrowseRow, Card, Counts, Deck, DeckOptions, Note, NoteType, Rating, Scope, StudyCard, StudyState } from './types.ts'
import { DEFAULTS, label, outcomes } from './schedule.ts'
import { clozeNumbers, renderCloze } from './cloze.ts'
import { suggest, systemName, specialtyName } from './taxonomy.ts'
import { dayLabel, dayOf, dayStart, gap, strip, tagList, tagText } from './util.ts'

type Undo = { label: string; notes: number[]; rows: { notes: any[]; systems: any[]; cards: any[] }; review?: number; decks?: any[] }
type Candidate = Card & { note_status?: string }
const LEARN_AHEAD = 20 * 60000

export interface NoteInput {
  id?: number; type: NoteType; fields: Record<string, string>; tags?: string[]; systems?: string[]; specialty?: string
  deckId: number; itemId?: number | null; quote?: string; guide?: string; status?: 'active' | 'draft'; auto?: boolean
}

export class Cards {
  private undos: Undo[] = []
  constructor(private db: Db, private now: () => number = Date.now) {}

  private marks = (n: number[]) => n.map(() => '?').join(',')

  private capture(notes: number[]) {
    const m = this.marks(notes)
    return notes.length ? {
      notes: this.db.all(`select * from notes where id in (${m})`, ...notes),
      systems: this.db.all(`select * from note_systems where note_id in (${m})`, ...notes),
      cards: this.db.all(`select * from cards where note_id in (${m})`, ...notes),
    } : { notes: [], systems: [], cards: [] }
  }
  private track<T>(name: string, notes: number[], fn: (u: Undo) => T): T {
    const u: Undo = { label: name, notes: [...new Set(notes)], rows: this.capture([...new Set(notes)]) }
    const r = this.db.tx(() => fn(u))
    this.undos.push(u)
    if (this.undos.length > 60) this.undos.shift()
    return r
  }
  private notesOf(cards: number[]): number[] {
    return cards.length ? this.db.all(`select distinct note_id n from cards where id in (${this.marks(cards)})`, ...cards).map(r => r.n) : []
  }
  undoLabel() { return this.undos.at(-1)?.label ?? null }
  forgetUndo() { this.undos = [] }
  undo(): { label: string; cardId: number | null } | null {
    const u = this.undos.pop()
    if (!u) return null
    let cardId: number | null = null
    this.db.tx(() => {
      for (const d of u.decks ?? []) this.db.insert('decks', d)
      if (u.notes.length) {
        const m = this.marks(u.notes)
        this.db.run(`delete from cards where note_id in (${m})`, ...u.notes)
        this.db.run(`delete from note_systems where note_id in (${m})`, ...u.notes)
        this.db.run(`delete from notes where id in (${m})`, ...u.notes)
      }
      for (const r of u.rows.notes) this.db.insert('notes', r)
      for (const r of u.rows.systems) this.db.insert('note_systems', r)
      for (const r of u.rows.cards) this.db.insert('cards', r)
      if (u.review) {
        cardId = this.db.get('select card_id c from reviews where id=?', u.review)?.c ?? null
        this.db.run('delete from reviews where id=?', u.review)
      }
      for (const n of u.notes) this.index(n)
    })
    return { label: u.label, cardId }
  }

  index(noteId: number) {
    this.db.run(`delete from search where kind='card' and ref=?`, noteId)
    const n = this.db.get(`select * from notes where id=? and status='active'`, noteId)
    if (!n) return
    const f = JSON.parse(n.fields)
    this.db.run(`insert into search(kind, ref, title, body) values('card', ?, ?, ?)`, noteId, strip(this.headline(n.type, f)), strip(Object.entries(f).filter(([k]) => k !== 'shapes' && k !== 'image').map(x => x[1]).join(' ')) + ' ' + n.tags.replace(/[_:]+/g, ' '))
  }
  private headline(type: NoteType, f: Record<string, string>) {
    if (type === 'cloze') return renderCloze(f.text ?? '', -1, true)
    if (type === 'occlusion') return f.header || 'Image occlusion'
    return f.front ?? ''
  }

  note(id: number): Note {
    const n = this.db.get('select * from notes where id=?', id)
    if (!n) throw new Error('That card no longer exists.')
    return { ...n, fields: JSON.parse(n.fields), tags: tagList(n.tags), systems: this.db.all('select system s from note_systems where note_id=?', id).map(r => r.s) }
  }
  deckOfNote(id: number): number { return this.db.get('select deck_id d from cards where note_id=? order by ord limit 1', id)?.d ?? 1 }

  private ords(type: NoteType, f: Record<string, string>): number[] {
    if (type === 'cloze') return clozeNumbers(f.text ?? '')
    if (type === 'reversed') return [0, 1]
    if (type === 'occlusion') return [...new Set((JSON.parse(f.shapes || '[]') as { n: number }[]).map(s => s.n))].sort((a, b) => a - b)
    return [0]
  }
  private check(i: NoteInput) {
    const has = (s?: string) => !!s && (strip(s) !== '' || /<img/i.test(s))
    if (i.type === 'cloze' && !clozeNumbers(i.fields.text ?? '').length) throw new Error('Add at least one blank first. Press Add blank and type in it, or select words and press Hide.')
    if ((i.type === 'basic' || i.type === 'reversed') && !has(i.fields.front)) throw new Error('The front of the card is empty.')
    if (i.type === 'reversed' && !has(i.fields.back)) throw new Error('The back is empty, so there is nothing to reverse.')
    if (i.type === 'occlusion' && !this.ords('occlusion', i.fields).length) throw new Error('Draw at least one box on the image first.')
  }

  saveNote(i: NoteInput): { id: number; duplicate: boolean } {
    this.check(i)
    const now = this.now()
    const text = Object.entries(i.fields).filter(([k]) => k !== 'shapes' && k !== 'image').map(x => x[1]).join(' ')
    const guess = i.auto !== false && !i.systems?.length && !i.specialty ? suggest(strip(text) + ' ' + (i.tags ?? []).join(' ')) : null
    const systems = i.systems?.length ? i.systems : guess?.systems ?? []
    const specialty = i.specialty || guess?.specialty || ''
    const key = strip(this.headline(i.type, i.fields))
    const duplicate = !i.id && !!key && !!this.db.get(`select 1 x from search where kind='card' and title=?`, key)
    const out = this.track(i.id ? 'Edit card' : 'Add card', i.id ? [i.id] : [], u => {
      let id = i.id ?? 0
      const row = { type: i.type, fields: JSON.stringify(i.fields), tags: tagText(i.tags ?? []), specialty, modified: now }
      if (id) this.db.run('update notes set guide=case when fields=? then guide else \'\' end, type=?, fields=?, tags=?, specialty=?, modified=? where id=?', row.fields, row.type, row.fields, row.tags, row.specialty, now, id)
      else id = this.db.run('insert into notes(guid, type, fields, tags, specialty, status, item_id, quote, guide, created, modified) values(?,?,?,?,?,?,?,?,?,?,?)', randomUUID(), row.type, row.fields, row.tags, row.specialty, i.status ?? 'active', i.itemId ?? null, i.quote ?? '', i.guide ?? '', now, now)
      this.setSystems(id, systems)
      const want = this.ords(i.type, i.fields)
      const have = this.db.all('select id, ord from cards where note_id=?', id)
      for (const c of have) if (!want.includes(c.ord)) this.db.run('delete from cards where id=?', c.id)
      let pos = this.db.get('select coalesce(max(position),0) p from cards')!.p
      for (const ord of want) if (!have.some(c => c.ord === ord)) this.db.run('insert into cards(note_id, ord, deck_id, position) values(?,?,?,?)', id, ord, i.deckId, ++pos)
      if (i.id) this.db.run('update cards set deck_id=? where note_id=?', i.deckId, id)
      this.index(id)
      u.notes = [id]
      return { id, duplicate }
    })
    if (!i.id && i.status === 'draft') this.undos.pop()
    return out
  }
  private setSystems(note: number, systems: string[]) {
    this.db.run('delete from note_systems where note_id=?', note)
    for (const s of new Set(systems)) this.db.run('insert into note_systems(note_id, system) values(?,?)', note, s)
  }
  deleteNotes(ids: number[]) {
    this.track(ids.length > 1 ? 'Delete cards' : 'Delete card', ids, () => {
      const m = this.marks(ids)
      this.db.run(`delete from cards where note_id in (${m})`, ...ids)
      this.db.run(`delete from note_systems where note_id in (${m})`, ...ids)
      this.db.run(`delete from notes where id in (${m})`, ...ids)
      for (const i of ids) this.index(i)
    })
  }

  bulk(ids: number[], action: 'suspend' | 'unsuspend' | 'bury' | 'unbury' | 'flag' | 'deck' | 'addTag' | 'removeTag' | 'systems' | 'specialty' | 'delete' | 'reset', value?: any) {
    if (!ids.length) return
    const notes = this.notesOf(ids)
    if (action === 'delete') return this.deleteNotes(notes)
    const m = this.marks(ids)
    const names = { suspend: 'Suspend', unsuspend: 'Unsuspend', bury: 'Bury', unbury: 'Unbury', flag: 'Flag', deck: 'Move', addTag: 'Add tag', removeTag: 'Remove tag', systems: 'Set organ system', specialty: 'Set specialty', reset: 'Reset' }
    this.track(names[action], notes, () => {
      const set = (q: string, ...v: any[]) => this.db.run(`update cards set ${q} where id in (${m})`, ...v, ...ids)
      if (action === 'suspend') set('suspended=1')
      if (action === 'unsuspend') set('suspended=0')
      if (action === 'bury') set('buried_until=?', dayOf(this.now()) + 1)
      if (action === 'unbury') set('buried_until=0')
      if (action === 'flag') set('flag=?', value)
      if (action === 'deck') set('deck_id=?', value)
      if (action === 'reset') set('state=0, due_at=0, due_day=0, stability=0, difficulty=0, reps=0, lapses=0, interval=0, step=0, last_review=0, buried_until=0')
      if (action === 'systems') for (const n of notes) this.setSystems(n, value)
      if (action === 'specialty') for (const n of notes) this.db.run('update notes set specialty=? where id=?', value, n)
      if (action === 'addTag' || action === 'removeTag') for (const n of notes) {
        const have = tagList(this.db.get('select tags t from notes where id=?', n)!.t)
        const tags = tagList(tagText(tagList(value)))
        this.db.run('update notes set tags=? where id=?', tagText(action === 'addTag' ? [...have, ...tags] : have.filter(t => !tags.includes(t))), n)
        this.index(n)
      }
    })
  }

  decksRaw(): { id: number; name: string; options: string | null; extra_day: number; extra_new: number }[] {
    return this.db.all('select * from decks').sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }))
  }
  private resolver() {
    const raw = this.decksRaw()
    const byName = new Map(raw.map(d => [d.name, d]))
    const byId = new Map(raw.map(d => [d.id, d]))
    const memo = new Map<string, DeckOptions>()
    const options = (name: string): DeckOptions => {
      const hit = memo.get(name)
      if (hit) return hit
      const own = byName.get(name)?.options
      const cut = name.lastIndexOf('::')
      const o = { ...(cut > 0 ? options(name.slice(0, cut)) : DEFAULTS), ...(own ? JSON.parse(own) : {}) }
      memo.set(name, o)
      return o
    }
    return { raw, byId, byName, options }
  }
  optionsOf(deckId: number): DeckOptions {
    const r = this.resolver()
    return r.options(r.byId.get(deckId)?.name ?? '')
  }
  saveDeck(d: { id?: number; name: string; options?: Partial<DeckOptions> | null }): number {
    const name = d.name.split('::').map(x => x.trim()).filter(Boolean).join('::')
    if (!name) throw new Error('Give the deck a name.')
    return this.db.tx(() => {
      const clash = this.db.get('select id from decks where name=? collate nocase', name)
      if (clash && clash.id !== d.id) throw new Error('A deck with that name already exists.')
      const parts = name.split('::')
      for (let i = 1; i < parts.length; i++) if (!this.db.get('select 1 x from decks where name=?', parts.slice(0, i).join('::'))) this.db.run('insert into decks(name) values(?)', parts.slice(0, i).join('::'))
      if (d.id) {
        const old = this.db.get('select name from decks where id=?', d.id)!.name as string
        if (name.startsWith(old + '::')) throw new Error('A deck cannot go inside itself.')
        for (const c of this.decksRaw()) if (c.name === old || c.name.startsWith(old + '::')) this.db.run('update decks set name=? where id=?', name + c.name.slice(old.length), c.id)
        if (d.options !== undefined) this.db.run('update decks set options=? where id=?', d.options ? JSON.stringify(d.options) : null, d.id)
        return d.id
      }
      return this.db.run('insert into decks(name, options) values(?,?)', name, d.options ? JSON.stringify(d.options) : null)
    })
  }
  deleteDeck(id: number) {
    const d = this.db.get('select name from decks where id=?', id)
    if (!d) return
    const gone = this.decksRaw().filter(x => x.id === id || x.name.startsWith(d.name + '::'))
    const m = this.marks(gone.map(x => x.id))
    const notes = this.db.all(`select distinct note_id n from cards where deck_id in (${m})`, ...gone.map(x => x.id)).map(r => r.n)
    this.track('Delete deck', notes, u => {
      u.decks = gone
      this.db.run(`delete from cards where deck_id in (${m})`, ...gone.map(x => x.id))
      for (const n of notes) if (!this.db.get('select 1 x from cards where note_id=?', n)) {
        this.db.run('delete from notes where id=?', n)
        this.db.run('delete from note_systems where note_id=?', n)
        this.index(n)
      }
      this.db.run(`delete from decks where id in (${m})`, ...gone.map(x => x.id))
      if (!this.db.get('select 1 x from decks')) this.db.run(`insert into decks(id, name) values(1, 'My cards')`)
    })
  }
  extraNew(deckId: number, n: number) {
    const today = dayOf(this.now())
    const d = this.db.get('select * from decks where id=?', deckId)!
    this.db.run('update decks set extra_day=?, extra_new=? where id=?', today, (d.extra_day === today ? d.extra_new : 0) + n, deckId)
  }

  private pool() {
    const now = this.now(), today = dayOf(now)
    const rows = this.db.all<Candidate>(`select c.* from cards c join notes n on n.id=c.note_id where n.status='active' and c.suspended=0 and c.buried_until<=?
      and (c.state in (0,1,3) or c.due_day<=?)`, today, today)
    const done = this.db.all(`select deck_id d, sum(state=0) fresh, sum(state=2) review from reviews where day=? group by deck_id`, today)
    return { rows, done: new Map(done.map(r => [r.d as number, r as { fresh: number; review: number }])), now, today, r: this.resolver() }
  }

  private gather(p: ReturnType<Cards['pool']>, scope: Scope) {
    const root = scope.deckId ? p.r.byId.get(scope.deckId)?.name : undefined
    const inside = (name: string, top: string) => name === top || name.startsWith(top + '::')
    let ids: Set<number> | null = null
    if (scope.system) ids = new Set(this.db.all('select note_id n from note_systems where system=?', scope.system).map(r => r.n))
    if (scope.specialty) ids = new Set(this.db.all('select id n from notes where specialty=?', scope.specialty).map(r => r.n))
    if (scope.itemId) ids = new Set(this.db.all('select id n from notes where item_id=?', scope.itemId).map(r => r.n))
    const rows = p.rows.filter(c => (!root || inside(p.r.byId.get(c.deck_id)?.name ?? '', root)) && (!ids || ids.has(c.note_id)))
    const room = new Map<string, { fresh: number; review: number }>()
    for (const d of p.r.raw) {
      const o = p.r.options(d.name)
      let fresh = o.newPerDay + (d.extra_day === p.today ? d.extra_new : 0), review = o.reviewsPerDay
      for (const x of p.r.raw) if (inside(x.name, d.name)) {
        const k = p.done.get(x.id)
        fresh -= k?.fresh ?? 0; review -= k?.review ?? 0
        if (x.id !== d.id && x.extra_day === p.today) fresh += x.extra_new
      }
      room.set(d.name, { fresh, review })
    }
    const chain = (name: string) => {
      const out = [name]
      while (name !== root && name.includes('::')) { name = name.slice(0, name.lastIndexOf('::')); out.push(name) }
      return out.map(n => room.get(n)).filter(Boolean) as { fresh: number; review: number }[]
    }
    const chains = new Map(p.r.raw.map(d => [d.id, chain(d.name)]))
    const take = (list: Candidate[], k: 'fresh' | 'review') => list.filter(c => {
      const ch = chains.get(c.deck_id) ?? []
      if (ch.some(x => x[k] <= 0)) return false
      for (const x of ch) x[k]--
      return true
    })
    const mix = (n: number) => { let h = (n ^ (p.today * 2654435761)) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0; return (h ^ (h >>> 16)) >>> 0 }
    const reviews = rows.filter(c => c.state === 2).sort((a, b) => a.due_day - b.due_day || mix(a.id) - mix(b.id))
    const random = new Map(p.r.raw.map(d => [d.id, p.r.options(d.name).newOrder === 'random']))
    const seenNote = new Set<number>()
    const buries = new Map(p.r.raw.map(d => [d.id, p.r.options(d.name).burySiblings]))
    const once = (c: Candidate) => { if (!buries.get(c.deck_id)) return true; if (seenNote.has(c.note_id)) return false; seenNote.add(c.note_id); return true }
    const learning = rows.filter(c => c.state === 1 || c.state === 3).sort((a, b) => a.due_at - b.due_at)
    for (const c of learning) if (buries.get(c.deck_id)) seenNote.add(c.note_id)
    const allReview = reviews.filter(once)
    const allFresh = rows.filter(c => c.state === 0).sort((a, b) => random.get(a.deck_id) && random.get(b.deck_id) ? mix(a.note_id) - mix(b.note_id) || a.ord - b.ord : a.position - b.position || a.ord - b.ord).filter(once)
    const review = take(allReview, 'review'), fresh = take(allFresh, 'fresh')
    return { learning, review, fresh, held: { fresh: allFresh.length - fresh.length, learning: 0, review: allReview.length - review.length } }
  }

  counts(scope: Scope): Counts {
    const p = this.pool()
    const g = this.gather(p, scope)
    return { fresh: g.fresh.length, learning: g.learning.filter(c => c.due_day <= p.today).length, review: g.review.length }
  }
  decks(): Deck[] {
    const p = this.pool()
    const totals = this.db.all('select deck_id d, count(*) k from cards group by deck_id')
    return p.r.raw.map(d => {
      const g = this.gather(p, { deckId: d.id })
      return {
        id: d.id, name: d.name, options: p.r.options(d.name), inherits: !d.options,
        counts: { fresh: g.fresh.length, learning: g.learning.filter(c => c.due_day <= p.today).length, review: g.review.length },
        total: totals.filter(t => { const n = p.r.byId.get(t.d)?.name ?? ''; return n === d.name || n.startsWith(d.name + '::') }).reduce((a, t) => a + t.k, 0),
      }
    })
  }

  study(scope: Scope, prefer?: number | null): StudyState {
    const p = this.pool()
    const g = this.gather(p, scope)
    const dueNow = g.learning.find(c => c.due_at <= p.now)
    const nR = g.review.length, nF = g.fresh.length
    let pick: Candidate | undefined = prefer ? [...g.learning, ...g.review, ...g.fresh].find(c => c.id === prefer) : undefined
    pick ??= dueNow
    if (!pick && (nR || nF)) {
      const done = [...p.done.values()].reduce((a, x) => ({ f: a.f + x.fresh, r: a.r + x.review }), { f: 0, r: 0 })
      pick = !nR ? g.fresh[0] : !nF ? g.review[0] : done.f / (done.f + nF) < done.r / (done.r + nR) ? g.fresh[0] : g.review[0]
    }
    const ahead = g.learning[0]
    if (!pick && ahead && ahead.due_at <= p.now + LEARN_AHEAD) pick = ahead
    return {
      next: pick ? this.present(pick, p.now) : null, waitUntil: !pick && ahead ? ahead.due_at : 0, undo: this.undoLabel(), heldBack: g.held,
      counts: { fresh: nF, learning: g.learning.filter(c => c.due_day <= p.today).length, review: nR },
    }
  }
  present(c: Card, now = this.now()): StudyCard {
    const o = this.optionsOf(c.deck_id)
    const out = outcomes(c, now, o)
    const note = this.note(c.note_id)
    return {
      card: c, note, deck: this.db.get('select name from decks where id=?', c.deck_id)?.name ?? '', leech: note.tags.includes('leech'),
      itemTitle: note.item_id ? this.db.get('select title from items where id=? and trashed=0', note.item_id)?.title ?? '' : '',
      previews: { 1: label(out[1], now), 2: label(out[2], now), 3: label(out[3], now), 4: label(out[4], now) },
    }
  }
  card(id: number): StudyCard {
    const c = this.db.get<Card>('select * from cards where id=?', id)
    if (!c) throw new Error('That card no longer exists.')
    return this.present(c)
  }

  answer(cardId: number, rating: Rating, ms = 0): { leech: boolean } {
    const c = this.db.get<Card>('select * from cards where id=?', cardId)
    if (!c) throw new Error('That card no longer exists.')
    if (![1, 2, 3, 4].includes(rating)) throw new Error('Unknown answer.')
    const now = this.now(), today = dayOf(now), o = this.optionsOf(c.deck_id)
    const out = outcomes(c, now, o)[rating]
    return this.track('Answer', [c.note_id], u => {
      const failed = c.state === 2 && rating === 1
      const over = out.lapses - o.leechThreshold
      const leech = failed && o.leechThreshold > 0 && over >= 0 && over % Math.max(1, Math.ceil(o.leechThreshold / 2)) === 0
      this.db.run('update cards set state=?, due_at=?, due_day=?, stability=?, difficulty=?, reps=?, lapses=?, interval=?, step=?, last_review=?, buried_until=0 where id=?',
        out.state, out.due_at, out.due_day, out.stability, out.difficulty, out.reps, out.lapses, out.interval, out.step, now, cardId)
      if (leech) {
        const n = this.db.get('select tags t from notes where id=?', c.note_id)!
        this.db.run('update notes set tags=? where id=?', tagText([...tagList(n.t), 'leech']), c.note_id)
        if (o.leechSuspend) this.db.run('update cards set suspended=1 where id=?', cardId)
      }
      if (o.burySiblings) this.db.run('update cards set buried_until=? where note_id=? and id<>? and state in (0,2)', today + 1, c.note_id, cardId)
      let id = now
      while (this.db.get('select 1 x from reviews where id=?', id)) id++
      this.db.insert('reviews', { id, card_id: cardId, deck_id: c.deck_id, rating, state: c.state, interval: out.interval, last_interval: c.interval, stability: out.stability, difficulty: out.difficulty, ms: Math.min(Math.max(0, Math.round(ms)), 60000), day: today })
      u.review = id
      return { leech }
    })
  }

  drafts(): (Note & { deckId: number; itemTitle: string })[] {
    return this.db.all(`select id from notes where status='draft' order by id`).map(r => { const n = this.note(r.id); return { ...n, deckId: this.deckOfNote(r.id), itemTitle: n.item_id ? this.db.get('select title from items where id=?', n.item_id)?.title ?? '' : '' } })
  }
  accept(ids: number[]) {
    this.track(ids.length > 1 ? 'Accept cards' : 'Accept card', ids, () => {
      let pos = this.db.get('select coalesce(max(position),0) p from cards')!.p
      for (const id of ids) {
        this.db.run(`update notes set status='active', created=? where id=?`, this.now(), id)
        for (const c of this.db.all('select id from cards where note_id=? order by ord', id)) this.db.run('update cards set position=? where id=?', ++pos, c.id)
        this.index(id)
      }
    })
  }

  history(cardId: number) {
    return this.db.all('select id at, rating, state, interval, ms from reviews where card_id=? order by id desc', cardId).map(r => ({ ...r, gap: r.interval ? gap(r.interval * 86400000) : '' }))
  }

  question(type: NoteType, f: Record<string, string>, ord: number): string {
    if (type === 'cloze') return strip(renderCloze(f.text ?? '', ord, false))
    if (type === 'occlusion') return `${strip(f.header ?? '') || 'Image'} (box ${ord})`
    return strip((ord ? f.back : f.front) ?? '') || '(image)'
  }

  browse(query: string, limit = 500): { rows: BrowseRow[]; total: number } {
    const today = dayOf(this.now())
    const where: string[] = [`n.status='active'`], args: any[] = []
    const like = (s: string) => `%${s.replace(/[\\%_]/g, m => '\\' + m).replace(/\*/g, '%')}%`
    for (const m of query.matchAll(/(-?)(?:(\w+):)?(?:"([^"]*)"|(\S+))/g)) {
      const not = m[1] ? 'not ' : '', key = m[2]?.toLowerCase(), v = m[3] ?? m[4]
      const add = (q: string, ...a: any[]) => { where.push(`${not}(${q})`); args.push(...a) }
      if (key === 'deck') add(`d.name=? collate nocase or d.name like ? escape '\\'`, v, like(v + '::').slice(1))
      else if (key === 'tag') add(`n.tags like ? escape '\\'`, `% ${like(v).slice(1, -1)} %`)
      else if (key === 'system') add(v === 'none' ? 'not exists(select 1 from note_systems s where s.note_id=n.id)' : 'exists(select 1 from note_systems s where s.note_id=n.id and s.system=?)', ...(v === 'none' ? [] : [v]))
      else if (key === 'specialty') add('n.specialty=?', v === 'none' ? '' : v)
      else if (key === 'item') add('n.item_id=?', +v)
      else if (key === 'flag') add('c.flag=?', +v)
      else if (key === 'note') add('n.id=?', +v)
      else if (key === 'type') add('n.type=?', v)
      else if (key === 'added') add('n.created>=?', dayStart(today - Number(v) + 1))
      else if (key === 'rated') add('c.id in (select card_id from reviews where day>?)', today - Number(v))
      else if (key === 'is') {
        const q = ({ new: 'c.state=0', learning: 'c.state in (1,3)', review: 'c.state=2', suspended: 'c.suspended=1', buried: `c.buried_until>${today}`, due: `c.suspended=0 and ((c.state=2 and c.due_day<=${today}) or (c.state in (1,3) and c.due_day<=${today}))`, leech: `n.tags like '% leech %'` } as Record<string, string>)[v]
        if (!q) throw new Error(`"is:${v}" is not something Attending can search for.`)
        add(q)
      } else add(`n.fields like ? escape '\\' or n.tags like ? escape '\\'`, like((key ? key + ':' : '') + v), like((key ? key + ':' : '') + v))
    }
    const from = `from cards c join notes n on n.id=c.note_id join decks d on d.id=c.deck_id where ${where.join(' and ')}`
    const total = this.db.get(`select count(*) k ${from}`, ...args)!.k
    const rows = this.db.all(`select c.*, n.type, n.fields, n.tags, n.specialty, n.modified, d.name deck, (select group_concat(system) from note_systems s where s.note_id=n.id) systems ${from} order by c.position desc, c.id desc limit ?`, ...args, limit)
    return {
      total, rows: rows.map(r => ({
        id: r.id, note_id: r.note_id, ord: r.ord, type: r.type, question: this.question(r.type, JSON.parse(r.fields), r.ord).slice(0, 300), deck: r.deck, deck_id: r.deck_id, state: r.state,
        due: r.state === 0 ? 'New' : r.state === 2 ? dayLabel(r.due_day) : 'Learning', suspended: r.suspended, buried: r.buried_until > today, flag: r.flag, interval: r.interval, lapses: r.lapses, reps: r.reps,
        tags: r.tags.trim(), systems: (r.systems ?? '').split(',').filter(Boolean).map(systemName).join(', '), specialty: r.specialty ? specialtyName(r.specialty) : '', modified: r.modified,
      })),
    }
  }
  tags(): string[] { return [...new Set(this.db.all(`select tags t from notes where tags<>'' union select tags from items where tags<>''`).flatMap(r => tagList(r.t)))].sort() }
}
