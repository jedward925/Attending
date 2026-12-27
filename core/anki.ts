import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'
import type { Db } from './db.ts'
import type { Cards } from './cards.ts'
import type { DeckOptions, Rating } from './types.ts'
import { DEFAULTS, replay } from './schedule.ts'
import { suggest } from './taxonomy.ts'
import { dayOf, strip, tagText } from './util.ts'

export const ANKI_DIR = join(homedir(), 'Library/Application Support/Anki2')

type Fields = Map<number, (Buffer | number)[]>
export function protobuf(b: Uint8Array): Fields {
  const buf = Buffer.from(b), out: Fields = new Map()
  let i = 0
  const varint = () => { let r = 0, m = 1; for (;;) { const x = buf[i++]; r += (x & 127) * m; if (x < 128) return r; m *= 128 } }
  while (i < buf.length) {
    const t = varint(), f = Math.floor(t / 8), w = t & 7
    let v: Buffer | number
    if (w === 0) v = varint()
    else if (w === 1) { v = buf.readDoubleLE(i); i += 8 }
    else if (w === 2) { const n = varint(); v = buf.subarray(i, i + n); i += n }
    else if (w === 5) { v = buf.readFloatLE(i); i += 4 }
    else throw new Error('Unreadable Anki settings.')
    out.set(f, [...(out.get(f) ?? []), v])
  }
  return out
}
const floats = (v?: Buffer | number) => v instanceof Buffer ? Array.from({ length: v.length / 4 }, (_, k) => +v.readFloatLE(k * 4).toFixed(6)) : []

function open(profile: string) {
  const dir = mkdtempSync(join(tmpdir(), 'attending-anki-'))
  const src = join(ANKI_DIR, basename(profile), 'collection.anki2')
  return openCopy(src, dir)
}
function openCopy(src: string, dir: string) {
  for (const s of ['', '-wal']) if (existsSync(src + s)) copyFileSync(src + s, join(dir, 'c.anki2' + s))
  const path = join(dir, 'c.anki2')
  const patch = new DatabaseSync(path, { defensive: false } as object)
  patch.exec(`pragma writable_schema=on; update sqlite_master set sql=replace(replace(sql, 'COLLATE unicase', ''), 'collate unicase', '') where sql like '%unicase%'; pragma writable_schema=off`)
  patch.close()
  const sql = new DatabaseSync(path, { readOnly: true })
  return { sql, close: () => { sql.close(); rmSync(dir, { recursive: true, force: true }) } }
}
const deckName = (s: string) => s.split('\x1f').join('::')

export function ankiProfiles(): string[] {
  if (!existsSync(ANKI_DIR)) return []
  return readdirSync(ANKI_DIR).filter(p => existsSync(join(ANKI_DIR, p, 'collection.anki2')))
}
export function ankiDecks(profile: string): { id: string; name: string; cards: number; suspended: number; samples: string[] }[] {
  const a = open(profile)
  try {
    const n = a.sql.prepare('select cast(did as text) d, count(*) k, sum(queue=-1) s from cards group by did').all() as any[]
    return (a.sql.prepare('select cast(id as text) id, name from decks').all() as any[]).map(d => {
      const c = n.find(x => x.d === d.id)
      const samples = c ? (a.sql.prepare('select n.flds f from cards c join notes n on n.id=c.nid where c.did=cast(? as integer) order by c.id desc limit 3').all(d.id) as any[]).map(r => strip(r.f.split('\x1f')[0].replace(/\{\{c\d+::|\}\}/g, '')).slice(0, 110)) : []
      return { id: d.id as string, name: deckName(d.name), cards: c?.k ?? 0, suspended: c?.s ?? 0, samples }
    }).filter(d => d.cards).sort((x, y) => x.name.localeCompare(y.name))
  } finally { a.close() }
}

export interface ImportReport { notes: number; cards: number; reviews: number; media: number; missing: string[]; skipped: { reason: string; count: number }[]; already: number }

const MIME = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.avif', '.mp3', '.m4a', '.ogg', '.wav', '.mp4'])

export function ankiImport(db: Db, cards: Cards, mediaDir: string, profile: string, deckIds: string[], source?: string): ImportReport {
  const a = source ? openCopy(source, mkdtempSync(join(tmpdir(), 'attending-anki-'))) : open(profile)
  const from = join(ANKI_DIR, basename(profile), 'collection.media')
  const rep: ImportReport = { notes: 0, cards: 0, reviews: 0, media: 0, missing: [], skipped: [], already: 0 }
  const skip = (reason: string, count = 1) => { const s = rep.skipped.find(x => x.reason === reason); if (s) s.count += count; else rep.skipped.push({ reason, count }) }
  try {
    const all = (q: string, ...p: any[]) => { const s = a.sql.prepare(q); s.setReadBigInts(true); return (s.all(...p) as any[]).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'bigint' ? Number(v) : v]))) as any[] }
    const crt = dayOf(all('select crt from col')[0].crt * 1000)
    const fields = new Map<number, string[]>()
    for (const f of all('select ntid, ord, name from fields')) { const l = fields.get(f.ntid) ?? []; l[f.ord] = f.name; fields.set(f.ntid, l) }
    const templates = new Map<number, number>()
    for (const t of all('select ntid, ord from templates')) templates.set(t.ntid, Math.max(templates.get(t.ntid) ?? 0, t.ord + 1))
    const configs = new Map<number, Partial<DeckOptions>>()
    for (const c of all('select id, config from deck_config')) {
      const p = protobuf(c.config)
      const o: Partial<DeckOptions> = {}
      const r = p.get(37)?.[0]
      if (typeof r === 'number' && r >= 0.7 && r <= 0.99) o.retention = +r.toFixed(2)
      const w = [6, 5, 3].map(k => floats(p.get(k)?.[0])).find(x => [17, 19, 21].includes(x.length))
      if (w) o.weights = w
      const l = floats(p.get(1)?.[0]).filter(x => x > 0 && x < 1440), rl = floats(p.get(2)?.[0]).filter(x => x > 0 && x < 1440)
      if (l.length) o.learningSteps = l
      if (rl.length) o.relearningSteps = rl
      configs.set(c.id, o)
    }
    const decks = new Map<number, { name: string; options: Partial<DeckOptions> }>()
    for (const d of all('select id, name, kind from decks')) {
      const normal = protobuf(d.kind).get(1)?.[0]
      const conf = normal instanceof Buffer ? Number(protobuf(normal).get(1)?.[0] ?? 1) : 1
      decks.set(d.id, { name: deckName(d.name), options: configs.get(conf) ?? {} })
    }
    const picked = deckIds.map(Number).filter(d => decks.has(d))
    if (!picked.length) return rep
    const copied = new Map<string, string>()
    const media = (raw: string) => {
      let name = raw.replace(/&amp;/g, '&')
      try { name = decodeURIComponent(name) } catch { name = raw }
      name = basename(name)
      const hit = copied.get(name)
      if (hit) return hit
      const path = join(from, name), ext = extname(name).toLowerCase()
      if (!existsSync(path) || !MIME.has(ext)) { if (!rep.missing.includes(name)) rep.missing.push(name); return '' }
      const data = readFileSync(path)
      const stored = createHash('sha256').update(data).digest('hex').slice(0, 24) + ext
      if (!existsSync(join(mediaDir, stored))) writeFileSync(join(mediaDir, stored), data)
      rep.media++
      copied.set(name, '/media/' + stored)
      return '/media/' + stored
    }
    const local = (h: string) => h.replace(/(<img[^>]*?\ssrc=)(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi, (m, pre, x, y, z) => {
      const s = x ?? y ?? z
      if (/^(https?:|data:)/i.test(s)) return m
      const l = media(s)
      return l ? `${pre}"${l}"` : m
    }).replace(/\[sound:([^\]]+)\]/g, (_, s) => { const l = media(s); return l ? `<audio controls src="${l}"></audio>` : '' })

    db.tx(() => {
      const target = new Map<number, number>()
      for (const d of picked) {
        const { name, options } = decks.get(d)!
        const have = db.get('select id from decks where name=? collate nocase', name)
        target.set(d, have?.id ?? cards.saveDeck({ name, options }))
        if (have && !db.get('select options o from decks where id=?', have.id)!.o) db.run('update decks set options=? where id=?', JSON.stringify(options), have.id)
      }
      let pos = db.get('select coalesce(max(position),0) p from cards')!.p
      const qs = picked.map(() => '?').join(',')
      const rows = all(`select * from cards where did in (${qs}) or odid in (${qs}) order by id`, ...picked, ...picked)
      const byNote = new Map<number, any[]>()
      for (const c of rows) byNote.set(c.nid, [...(byNote.get(c.nid) ?? []), c])
      for (const [nid, cs] of byNote) {
        const n = all('select * from notes where id=?', nid)[0]
        if (!n) { skip('Card with no content', cs.length); continue }
        if (db.get('select 1 x from notes where guid=?', n.guid)) { rep.already += cs.length; continue }
        const names = fields.get(n.mid) ?? [], values = (n.flds as string).split('\x1f')
        const main = values.findIndex(v => /\{\{c\d+::/.test(v))
        if (values.some(v => v.includes('{{c') && v.includes('image-occlusion:'))) { skip('Anki image occlusion card', cs.length); continue }
        const cloze = main >= 0
        const used = new Set(cloze ? [main] : [0, 1])
        const extras = values.map((v, k) => ({ k, v: v.trim(), name: names[k] ?? '' })).filter(x => x.v && !used.has(x.k) && !/^(one by one|ankihub_id)$/i.test(x.name) && (strip(x.v) || /<img|\[sound:/i.test(x.v)))
        const extra = extras.map(x => (/^(extra|back extra)$/i.test(x.name) ? '' : `<p><b>${x.name}</b></p>`) + x.v).join('<br>')
        const type = cloze ? 'cloze' : (templates.get(n.mid) ?? 1) > 1 ? 'reversed' : 'basic'
        const f = Object.fromEntries(Object.entries(cloze ? { text: values[main], extra } : { front: values[0] ?? '', back: values[1] ?? '', extra }).map(([k, v]) => [k, local(v)]))
        const usable = cs.filter(c => cloze || c.ord < 2)
        if (usable.length < cs.length) skip('Extra card templates', cs.length - usable.length)
        if (!usable.length) continue
        const tags = (n.tags as string).split(' ').filter(Boolean)
        const s = suggest(strip(Object.values(f).join(' ')) + ' ' + tags.join(' '))
        const id = db.run('insert into notes(guid, type, fields, tags, specialty, created, modified) values(?,?,?,?,?,?,?)', n.guid, type, JSON.stringify(f), tagText(tags), s.specialty, n.id, n.mod * 1000)
        for (const x of s.systems) db.run('insert into note_systems(note_id, system) values(?,?)', id, x)
        rep.notes++
        for (const c of usable) {
          const deckId = target.get(c.odid || c.did) ?? target.get(c.did)!
          const o = { ...DEFAULTS, ...decks.get(c.odid || c.did)?.options }
          const log = all('select * from revlog where cid=? order by id', c.id)
          const real = log.filter(r => r.ease >= 1 && r.ease <= 4 && r.type <= 3)
          let d: any = {}
          try { d = JSON.parse(c.data || '{}') } catch { d = {} }
          const due = c.odid ? c.odue : c.due
          const state = c.type as number
          const last = d.lrt ? d.lrt * 1000 : real.at(-1)?.id ?? 0
          let mem = { stability: d.s ?? 0, difficulty: d.d ?? 0 }
          if (state && !mem.stability && real.length) mem = replay(real.map(r => ({ at: r.id, rating: r.ease as Rating })), o)
          const learning = state === 1 || state === 3
          const reset = state !== 0 && !mem.stability
          const at = learning ? (due > 1e9 ? due * 1000 : (crt + due) * 86400000) : 0
          const card = db.run('insert into cards(note_id, ord, deck_id, state, due_at, due_day, stability, difficulty, reps, lapses, interval, step, last_review, suspended, flag, position) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            id, cloze ? c.ord + 1 : c.ord, deckId, reset ? 0 : state, reset ? 0 : at, reset ? 0 : state === 2 ? crt + due : learning ? dayOf(at) : 0, mem.stability, mem.difficulty, c.reps, c.lapses, state === 2 && !reset ? c.ivl : 0, 0, reset ? 0 : last, c.queue === -1 ? 1 : 0, c.flags & 7, ++pos)
          rep.cards++
          const kinds = [1, 2, 3, 2]
          for (const [k, r] of real.entries()) {
            let rid = r.id
            while (db.get('select 1 x from reviews where id=?', rid)) rid++
            db.insert('reviews', { id: rid, card_id: card, deck_id: deckId, rating: r.ease, state: k === 0 && r.type === 0 ? 0 : kinds[r.type], interval: Math.max(0, r.ivl), last_interval: Math.max(0, r.lastIvl), ms: r.time, day: dayOf(r.id) })
            rep.reviews++
          }
        }
        cards.index(id)
      }
    })
    return rep
  } finally { a.close() }
}
