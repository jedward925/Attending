import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { Core } from '../core/core.ts'
import { emptyBlank, renderCloze, wayOut } from '../core/cloze.ts'
import { DEFAULTS, outcomes } from '../core/schedule.ts'
import { suggest } from '../core/taxonomy.ts'
import { beside, homeOf } from '../core/screens.ts'
import { dayOf, dayStart, unbreak } from '../core/util.ts'
import type { Card, Rating } from '../core/types.ts'

let dir: string, core: Core, clock: number
const MIN = 60000, DAY = 86400000
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'attending-')); clock = new Date(2027, 0, 4, 10).getTime(); core = new Core(dir, () => clock) })
afterEach(() => { core.db.close(); rmSync(dir, { recursive: true, force: true }) })
const add = (front: string, x: object = {}) => core.cards.saveNote({ type: 'basic', fields: { front, back: 'b' }, deckId: 1, ...x }).id
const next = (s = {}) => core.cards.study(s)
const answer = (r: Rating) => { const c = next().next!; core.cards.answer(c.card.id, r); return c.card.id }

test('a blank can be made first and filled in, and an empty one is noticed', () => {
  expect(wayOut('Give {{c1::', '}} now')).toBe(2); expect(wayOut('Give {{c1::insulin', '}} now')).toBe(2); expect(wayOut('{{c1::a ', '{{c2::b}} c}} d')).toBe(13)
  expect(wayOut('Give {{c1::insulin}} ', 'now')).toBe(-1); expect(wayOut('Give ', '{{c1::insulin}}')).toBe(-1); expect(wayOut('{{c1::a', ' never closed')).toBe(-1)
  for (const t of ['<p>{{c1::}}</p>', '{{c2:: &nbsp;}}', '{{c1::a}} {{c2::::hint}}', '{{c1::<strong></strong>}}']) expect(emptyBlank(t)).toBe(true)
  for (const t of ['{{c1::a}}', '{{c1::a::hint}}', '{{c1::{{c2::b}}}}', 'none']) expect(emptyBlank(t)).toBe(false)
})
test('cloze: nesting, hints, inactive text', () => {
  const t = 'A {{c1::b {{c2::c::hint}}}} d'
  expect(renderCloze(t, 1, false)).toBe('A <span class="cloze">[...]</span> d')
  expect(renderCloze(t, 2, false)).toBe('A b <span class="cloze">[hint]</span> d')
  expect(renderCloze(t, 2, true)).toBe('A b <span class="cloze">c</span> d')
  expect(renderCloze('x {{c1::y', 1, false)).toBe('x {{c1::y')
})

test('a new card walks the learning steps then graduates', () => {
  add('q')
  answer(3)
  expect(next().next).not.toBeNull()
  expect(next().next!.card.state).toBe(1)
  expect(next().next!.card.due_at - clock).toBe(10 * MIN)
  clock += 10 * MIN
  answer(3)
  expect(next().next).toBeNull()
  const c = core.db.get<Card>('select * from cards')!
  expect(c.state).toBe(2)
  expect(c.due_day).toBe(dayOf(clock) + c.interval)
  clock = dayStart(c.due_day) + 1
  expect(next().counts.review).toBe(1)
})

test('again puts the card back at one minute; learn ahead applies only when nothing else is left', () => {
  add('one'); add('two')
  const first = answer(1)
  expect(next().next!.card.id).not.toBe(first)
  answer(4)
  expect(next().next!.card.id).toBe(first)
})

test('buttons keep their order and the preview matches the result', () => {
  add('q'); answer(4)
  for (let i = 0; i < 6; i++) {
    const c = core.db.get<Card>('select * from cards')!
    clock = dayStart(c.due_day) + 3600000
    const o = outcomes(c, clock, DEFAULTS)
    expect(o[2].interval).toBeLessThan(o[3].interval)
    expect(o[3].interval).toBeLessThan(o[4].interval)
    core.cards.answer(c.id, 3)
    expect(core.db.get<Card>('select * from cards')!.interval).toBe(o[3].interval)
  }
})

test('the study day turns over at 4 am', () => {
  expect(dayOf(new Date(2027, 0, 5, 3, 59).getTime())).toBe(dayOf(new Date(2027, 0, 4, 12).getTime()))
  expect(dayOf(new Date(2027, 0, 5, 4, 0).getTime())).toBe(dayOf(new Date(2027, 0, 4, 12).getTime()) + 1)
  for (const d of [new Date(2027, 2, 14, 12), new Date(2027, 10, 7, 12)]) expect(dayOf(dayStart(dayOf(d.getTime())))).toBe(dayOf(d.getTime()))
})

test('an evening review and a morning review one night apart count as one day', () => {
  add('q'); answer(4)
  const c = core.db.get<Card>('select * from cards')!
  const night = new Date(2027, 1, 1, 23).getTime(), base = { ...c, last_review: night }
  const morning = outcomes(base, new Date(2027, 1, 2, 6).getTime(), DEFAULTS, false)[3]
  const evening = outcomes(base, new Date(2027, 1, 2, 23).getTime(), DEFAULTS, false)[3]
  expect(morning.stability).toBeCloseTo(evening.stability, 8)
})

test('undo restores the card, the log and the counts exactly', () => {
  add('q')
  const before = core.db.all('select * from cards')
  answer(3)
  expect(core.cards.undo()!.label).toBe('Answer')
  expect(core.db.all('select * from cards')).toEqual(before)
  expect(core.db.get('select count(*) n from reviews')!.n).toBe(0)
  core.cards.undo()
  expect(core.db.get('select count(*) n from notes')!.n).toBe(0)
  expect(core.library.search('q')).toHaveLength(0)
})

test('daily limits hold per deck, through parents, and extra cards lift them', () => {
  const p = core.cards.saveDeck({ name: 'P', options: { newPerDay: 3 } })
  const k = core.cards.saveDeck({ name: 'P::K', options: { newPerDay: 2 } })
  for (let i = 0; i < 5; i++) { add('p' + i, { deckId: p }); add('k' + i, { deckId: k }) }
  expect(core.cards.counts({ deckId: p }).fresh).toBe(3)
  expect(core.cards.counts({ deckId: k }).fresh).toBe(2)
  for (let i = 0; i < 3; i++) { const c = core.cards.study({ deckId: p }).next!; core.cards.answer(c.card.id, 4) }
  expect(core.cards.counts({ deckId: p }).fresh).toBe(0)
  expect(core.cards.study({ deckId: p }).heldBack.fresh).toBe(7)
  core.cards.extraNew(p, 4)
  expect(core.cards.counts({ deckId: p }).fresh).toBeGreaterThan(0)
})

test('siblings wait until tomorrow', () => {
  core.cards.saveNote({ type: 'reversed', fields: { front: 'a', back: 'b' }, deckId: 1 })
  expect(next().counts.fresh).toBe(1)
  answer(4)
  expect(next().next).toBeNull()
  clock += DAY
  expect(next().next!.card.ord).toBe(1)
})

test('a card that keeps failing becomes a leech and is suspended', () => {
  add('q'); answer(4)
  core.db.run('update cards set lapses=7, due_day=?', dayOf(clock))
  const c = next().next!
  expect(core.cards.answer(c.card.id, 1).leech).toBe(true)
  expect(core.cards.browse('is:leech is:suspended').total).toBe(1)
})

test('editing a cloze keeps history on the parts that remain', () => {
  const { id } = core.cards.saveNote({ type: 'cloze', fields: { text: '{{c1::a}} {{c2::b}}' }, deckId: 1 })
  answer(4)
  core.cards.saveNote({ id, type: 'cloze', fields: { text: '{{c1::a}} b {{c3::c}}' }, deckId: 1 })
  const cs = core.db.all<Card>('select * from cards order by ord')
  expect(cs.map(c => [c.ord, c.reps])).toEqual([[1, 1], [3, 0]])
  core.cards.undo()
  expect(core.db.all<Card>('select * from cards order by ord').map(c => c.ord)).toEqual([1, 2])
})

test('study and browse by organ system', () => {
  add('Which valve causes a diastolic murmur in rheumatic heart disease?')
  add('First step in DKA with a potassium of 3.0 and high glucose?')
  expect(core.cards.counts({ system: 'cardiovascular' }).fresh).toBe(1)
  expect(core.cards.browse('system:endocrine').total).toBe(1)
  expect(core.cards.browse('-system:endocrine').total).toBe(1)
  expect(() => core.cards.browse('is:nonsense')).toThrow()
  expect(core.cards.browse('100% "a_b"').total).toBe(0)
})

test('deleting a deck can be undone in full', () => {
  const d = core.cards.saveDeck({ name: 'X::Y' })
  add('q', { deckId: d })
  core.cards.deleteDeck(core.db.get(`select id from decks where name='X'`)!.id)
  expect(core.cards.decks().map(x => x.name)).toEqual(['My cards'])
  core.cards.undo()
  expect(core.cards.decks().map(x => x.name)).toEqual(['My cards', 'X', 'X::Y'])
  expect(core.cards.counts({ deckId: d }).fresh).toBe(1)
})

test('library: search, links, trash and restore', () => {
  const a = core.library.create('script', { title: 'Gout', systems: ['musculoskeletal'], specialty: 'rheumatology' })
  const b = core.library.create('note', { title: 'Monoarthritis', sections: [{ key: 'n', label: 'Notes', html: `<p>See <a href="#/item/${a}">Gout</a> and pseudogout</p>` }] })
  expect(core.library.get(a).backlinks.map(x => x.id)).toEqual([b])
  expect(core.library.search('pseudog').map(x => x.ref)).toEqual([b])
  expect(core.library.search('" OR (').length).toBe(0)
  expect(core.library.list({ system: 'musculoskeletal' })).toHaveLength(1)
  core.library.trash(a, true)
  expect(core.library.search('gout').map(x => x.ref)).toEqual([b])
  core.library.trash(a, false)
  expect(core.library.list()).toHaveLength(2)
})

test('files: only PDFs, and a shared file survives until its last use', () => {
  const pdf = Buffer.from('%PDF-1.4 x')
  const a = core.library.create('article'), b = core.library.create('article')
  expect(() => core.attach(a, 'x.pdf', Buffer.from('hello'))).toThrow()
  const f = core.attach(a, 'x.pdf', pdf), g = core.attach(b, 'y.pdf', pdf), path = core.filePath(f)
  core.api.removeFile(f); expect(existsSync(path)).toBe(true)
  core.api.removeFile(g); expect(existsSync(path)).toBe(false)
})

test('backup and restore bring everything back', () => {
  add('keep me')
  const name = core.backup()
  clock += 5000
  core.cards.deleteNotes(core.db.all('select id from notes').map(r => r.id))
  core.restore(name)
  expect(core.cards.browse('keep').total).toBe(1)
  expect(core.listBackups().length).toBe(2)
})

test('suggestions read whole words', () => {
  expect(suggest('ST elevation after a myocardial infarction').systems[0]).toBe('cardiovascular')
  expect(suggest('A FIB-4 score reliably rules out liver fibrosis').systems[0]).toBe('gastrointestinal')
  expect(suggest('hello there').systems).toEqual([])
})
test('a review page copies portions word for word, links back, and follows its notes', () => {
  const html = '<h1>Presentation</h1><p>Orthopnea and <span data-ink="red">edema</span>.</p><h1>Treatment</h1><ul><li><p>Diuretics</p></li></ul><h2>Doses</h2><p>Start low.</p>'
  const a = core.library.create('note', { title: 'Heart Failure & congestion', systems: ['cardiovascular'], sections: [{ key: 'notes', label: 'Notes', html }] })
  const b = core.library.create('note', { title: 'Cirrhosis', systems: ['gastrointestinal'], sections: [{ key: 'notes', label: 'Notes', html: '<p>Not the same as heart failure.</p>' }] })
  core.library.create('note', { title: 'Peptic ulcer', sections: [{ key: 'notes', label: 'Notes', html: '<p>Perforation and pericardial pain.</p>' }] })
  expect(core.api.gather({ topic: 'PE' })).toEqual([])
  const g = core.api.gather({ topic: 'heart failure' })
  expect(g.map(p => [p.itemId, p.heading, p.part, p.on])).toEqual([[a, 'Presentation', 'Presentation', true], [a, 'Treatment', 'Treatment', true], [a, 'Doses', 'Treatment', true], [b, '', 'More', false]])
  expect(core.api.gather({ topic: 'HF' }).length).toBe(4)
  const id = core.api.makeReview('HF', g.filter(p => p.on)), page = core.library.get(id)
  expect(page.kind).toBe('review'); expect(page.systems).toEqual(['cardiovascular'])
  expect(page.sections.map(s => s.label)).toEqual(['Presentation', 'Treatment'])
  expect(page.sections[0].html).toBe(`<h2><a href="#/item/${a}">Heart Failure &amp; congestion</a></h2><h3>Presentation</h3><p>Orthopnea and <span data-ink="red">edema</span>.</p>`)
  expect(core.library.get(a).backlinks.map(x => x.id)).toEqual([id])
  expect(core.api.reviewChanges(id)).toEqual([])
  expect(core.api.gather({ topic: 'heart failure' }).some(p => p.itemId === id)).toBe(false)
  const put = (h: string) => core.library.save({ id: a, sections: [{ key: 'notes', label: 'Notes', html: h }] })
  put(html.replace('Orthopnea', 'Severe orthopnea'))
  expect(core.api.reviewChanges(id)).toMatchObject([{ heading: 'Presentation', state: 'ready' }])
  expect(core.api.updateReview(id)).toBe(1)
  expect(core.library.get(id).sections[0].html).toContain('Severe orthopnea')
  core.library.save({ id, sections: core.library.get(id).sections.map(s => ({ ...s, html: s.html.replace('Start low.', 'My own words.') })) })
  put(html.replace('Orthopnea', 'Severe orthopnea').replace('Start low.', 'Start high.').replace('<h1>Treatment</h1><ul><li><p>Diuretics</p></li></ul>', ''))
  expect(core.api.reviewChanges(id).map(c => [c.heading, c.state])).toEqual([['Treatment', 'gone']])
  expect(core.api.updateReview(id)).toBe(0)
  expect(core.library.get(id).sections[1].html).toContain('My own words.')
  core.library.destroy(id)
  expect(core.db.get('select count(*) n from portions')!.n).toBe(0)
})

test('highlights and comments stay with their file, are searchable, and remember their card', () => {
  const a = core.library.create('article', { title: 'Gout trial' }), f = core.attach(a, 'x.pdf', Buffer.from('%PDF-1.4 m')), g = core.attach(a, 'y.pdf', Buffer.from('%PDF-1.4 n')), mark = { fileId: f, page: 2, y: 0.4, rects: [{ x: 0.1, y: 0.4, w: 0.5, h: 0.02 }], quote: 'Colchicine helped', color: 'green' as const, note: '' }
  const id = core.library.addMark(mark), other = core.library.addMark({ ...mark, fileId: g, page: 1, rects: [], quote: '', note: 'Allopurinol zebra' })
  expect(core.library.marks(a).map(m => m.id)).toEqual([id, other]); expect(core.library.search('zebra')[0].ref).toBe(a); expect(core.library.search('quokka')).toEqual([])
  core.library.setMark(id, { note: 'Renal dose quokka' }); core.library.setMark(id, { color: 'pink' }); expect(core.library.search('quokka')[0].ref).toBe(a)
  const card = core.cards.saveNote({ type: 'basic', fields: { front: 'Dose?', back: 'x' }, deckId: 1, itemId: a }).id; core.library.setMark(id, { cardId: card }); expect(core.library.marks(a)[0]).toMatchObject({ note: 'Renal dose quokka', color: 'pink', cardId: card, rects: mark.rects })
  core.cards.deleteNotes([card]); const kept = core.library.marks(a)[0]; expect(kept.cardId).toBe(0)
  core.library.dropMark(id); expect(core.library.search('quokka')).toEqual([]); expect(core.library.addMark(kept)).toBe(id); expect(core.library.marks(a)[0].note).toBe('Renal dose quokka')
  core.library.removeFile(f); expect(core.library.marks(a).map(m => m.id)).toEqual([other]); core.library.destroy(a); expect(core.db.get('select count(*) n from marks')!.n).toBe(0); expect(() => core.library.addMark(mark)).toThrow('missing')
})

test('words split at the end of a line are joined, and real hyphens stay', () => {
  const page = 'a low-dose regimen was used; the preserved ejection fraction'
  expect(unbreak('with pre-\nserved strength', page)).toBe('with preserved strength'); expect(unbreak('He was evalu-\n ated early', '')).toBe('He was evaluated early')
  expect(unbreak('on low-\ndose aspirin', page)).toBe('on low-dose aspirin'); expect(unbreak('CMV-\nDNA and 5-\nyear\nsurvival', '')).toBe('CMV-DNA and 5-year survival')
})

test('notes typed beside an article become its first section, and other sections stay', () => {
  const id = core.library.create('article', { title: 'Gout' }), before = core.library.get(id).sections
  core.library.save({ id, parts: { notes: '' } }); expect(core.library.get(id).sections).toEqual(before)
  core.library.save({ id, parts: { notes: '<p>Start low.</p>', results: '<p>Fewer flares.</p>' } }); core.library.save({ id, parts: { notes: '<p>Start low, go slow.</p>' } })
  const now = core.library.get(id).sections
  expect(now.map(s => s.key)).toEqual(['notes', ...before.map(s => s.key)]); expect(now[0].html).toBe('<p>Start low, go slow.</p>'); expect(now.find(s => s.key === 'results')!.html).toBe('<p>Fewer flares.</p>'); expect(core.library.search('go slow')[0].ref).toBe(id)
})

test('the second window goes to the screen the app is not on', () => {
  const left = { id: 7, area: { x: -1920, y: -200, width: 1920, height: 1055 } }, main = { id: 1, area: { x: 0, y: 33, width: 1512, height: 949 } }
  expect(homeOf([main, left], { x: -300, y: 50, width: 1280, height: 860 }).id).toBe(1); expect(homeOf([main, left], { x: -1500, y: 0, width: 1280, height: 860 }).id).toBe(7)
  const two = beside([main, left], { x: 100, y: 50, width: 1280, height: 860 }); expect(two.full).toBe(true); expect(homeOf([main, left], two.at).id).toBe(7)
  expect(homeOf([main, left], beside([main, left], { x: -1500, y: 0, width: 1280, height: 860 }).at).id).toBe(1)
  expect(beside([main], { x: 0, y: 33, width: 1512, height: 949 })).toEqual({ at: { x: 756, y: 33, width: 756, height: 949 }, full: false })
})
