import { fsrs, generatorParameters, get_fuzz_range, createEmptyCard, type Card as FCard, type Grade } from 'ts-fsrs'
import type { Card, DeckOptions, Rating } from './types.ts'
import { DAY, ROLLOVER, dayOf, dayStart, gap } from './util.ts'

export const DEFAULTS: DeckOptions = {
  newPerDay: 20, reviewsPerDay: 200, learningSteps: [1, 10], relearningSteps: [10], retention: 0.9, maxInterval: 36500,
  leechThreshold: 8, leechSuspend: true, burySiblings: true, newOrder: 'added', weights: null,
}

const asStudyClock = (ms: number) => {
  const d = new Date(ms)
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() - ROLLOVER, d.getMinutes(), d.getSeconds(), d.getMilliseconds())
}

const engines = new Map<string, ReturnType<typeof fsrs>>()
function engine(o: DeckOptions) {
  const key = JSON.stringify([o.retention, o.maxInterval, o.learningSteps, o.relearningSteps, o.weights])
  let e = engines.get(key)
  if (!e) {
    e = fsrs(generatorParameters({
      request_retention: o.retention, maximum_interval: o.maxInterval, enable_fuzz: false, enable_short_term: true,
      learning_steps: o.learningSteps.map(m => `${m}m` as const), relearning_steps: o.relearningSteps.map(m => `${m}m` as const),
      ...(o.weights ? { w: o.weights } : {}),
    }))
    if (engines.size > 50) engines.clear()
    engines.set(key, e)
  }
  return e
}

function toFsrs(c: Card, now: number): FCard {
  if (c.state === 0) return createEmptyCard(new Date(asStudyClock(now)))
  return {
    due: new Date(asStudyClock(c.state === 2 ? dayStart(c.due_day) : c.due_at)), stability: c.stability, difficulty: c.difficulty,
    scheduled_days: c.interval, reps: c.reps, lapses: c.lapses, learning_steps: c.step, state: c.state as number, last_review: new Date(asStudyClock(c.last_review)),
  } as FCard
}

function seed(n: number) {
  let t = (n + 0x6d2b79f5) | 0
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export type Outcome = Pick<Card, 'state' | 'due_at' | 'due_day' | 'stability' | 'difficulty' | 'reps' | 'lapses' | 'interval' | 'step' | 'last_review'>

export function outcomes(c: Card, now: number, o: DeckOptions, fuzz = true): Record<Rating, Outcome> {
  const clock = asStudyClock(now)
  const e = engine(o)
  const base = toFsrs(c, now)
  const elapsed = c.last_review ? Math.max(0, dayOf(now) - dayOf(c.last_review)) : 0
  const roll = seed(c.id * 31 + c.reps)
  const out = {} as Record<Rating, Outcome>
  let floor = 0
  for (const r of [1, 2, 3, 4] as Rating[]) {
    const n = e.next(base, new Date(clock), r as unknown as Grade).card
    let interval = n.scheduled_days
    if ((n.state as number) === 2) {
      if (fuzz && interval >= 2.5) {
        const { min_ivl, max_ivl } = get_fuzz_range(interval, elapsed, o.maxInterval)
        interval = Math.floor(min_ivl + roll * (max_ivl - min_ivl + 1))
      }
      interval = Math.min(o.maxInterval, Math.max(interval, r > 1 ? floor + 1 : 1))
      if (r > 1) floor = interval
    }
    const wait = n.due.getTime() - clock
    out[r] = {
      state: n.state as number as Card['state'], stability: n.stability, difficulty: n.difficulty, reps: n.reps, lapses: n.lapses, step: n.learning_steps, interval,
      due_at: (n.state as number) === 2 ? 0 : now + wait, due_day: (n.state as number) === 2 ? dayOf(now) + interval : dayOf(now + wait), last_review: now,
    }
  }
  return out
}

export const label = (o: Outcome, now: number) => gap(o.state === 2 ? o.interval * DAY : o.due_at - now)

export function recall(c: Pick<Card, 'state' | 'stability' | 'difficulty' | 'last_review'>, now: number, o: DeckOptions): number {
  if (!c.state || !c.stability) return 0
  const days = Math.max(0, dayOf(now) - dayOf(c.last_review))
  const w20 = engine(o).parameters.w[20]
  const factor = Math.exp(Math.log(0.9) / -w20) - 1
  return Math.pow(1 + factor * days / c.stability, -w20)
}

export function replay(history: { at: number; rating: Rating }[], o: DeckOptions): { stability: number; difficulty: number } {
  let card: FCard = createEmptyCard(new Date(0))
  for (const h of history) card = engine(o).next(card, new Date(asStudyClock(h.at)), h.rating as unknown as Grade).card
  return { stability: card.stability, difficulty: card.difficulty }
}
