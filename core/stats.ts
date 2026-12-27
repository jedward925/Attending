import type { Db } from './db.ts'
import { SYSTEMS } from './taxonomy.ts'
import { DAY, dayOf } from './util.ts'
import type { Cards } from './cards.ts'
import { recall } from './schedule.ts'

export function stats(db: Db, cards: Cards, now = Date.now()) {
  const today = dayOf(now)
  const days = db.all('select day, count(*) n, sum(ms) ms from reviews where day>? group by day', today - 371)
  const map = new Map(days.map(d => [d.day as number, d.n as number]))
  let streak = 0
  for (let d = map.has(today) ? today : today - 1; db.get('select 1 x from reviews where day=? limit 1', d); d--) streak++
  const t = db.get('select count(*) n, coalesce(sum(ms),0) ms, coalesce(sum(rating=1),0) again from reviews where day=?', today)!
  const live = db.all(`select c.*, (select group_concat(system) from note_systems s where s.note_id=c.note_id) sys from cards c join notes n on n.id=c.note_id where n.status='active'`)
  const active = live.filter(c => !c.suspended)
  const forecast = Array.from({ length: 30 }, (_, k) => ({ day: today + k, n: active.filter(c => c.state && (k ? c.due_day === today + k : c.due_day <= today)).length }))
  const kept = (since: number) => { const r = db.get('select count(*) n, coalesce(sum(rating>1),0) ok from reviews where state=2 and day>?', today - since)!; return { n: r.n as number, rate: r.n ? r.ok / r.n : null } }
  const opts = new Map<number, ReturnType<Cards['optionsOf']>>()
  const strength = SYSTEMS.map(s => {
    const all = live.filter(c => (c.sys ?? '').split(',').includes(s.id)), seen = all.filter(c => c.state)
    const known = seen.map(c => { if (!opts.has(c.deck_id)) opts.set(c.deck_id, cards.optionsOf(c.deck_id)); return recall(c, now, opts.get(c.deck_id)!) })
    return { id: s.id, name: s.name, cards: all.length, seen: seen.length, recall: known.length ? known.reduce((a, x) => a + x, 0) / known.length : null }
  }).filter(s => s.cards)
  return {
    today, streak, reviewsToday: t.n as number, minutesToday: t.ms / 60000, againToday: t.again as number,
    calendar: Array.from({ length: 371 }, (_, k) => ({ day: today - 370 + k, n: map.get(today - 370 + k) ?? 0 })),
    forecast, retention: { month: kept(30), year: kept(365) }, strength,
    states: { fresh: active.filter(c => !c.state).length, learning: active.filter(c => c.state === 1 || c.state === 3).length, young: active.filter(c => c.state === 2 && c.interval < 21).length, mature: active.filter(c => c.state === 2 && c.interval >= 21).length, suspended: live.length - active.length },
    total: db.get('select count(*) n from reviews')!.n as number, dayMs: DAY,
  }
}
