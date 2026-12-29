import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { Core } from '../core/core.ts'
import { clean, clip, sameArticle } from '../core/clip.ts'
import { placeOf } from '../core/where.ts'
import { Tasks } from '../core/ai/tasks.ts'
import { PubMed } from '../core/pubmed.ts'
import { start } from '../scripts/fake-model.ts'
import { answer, chromeSetup, EXTENSION, fromChrome, inboxOf, read } from '../electron/chrome.ts'

let dir: string, core: Core, fake: Awaited<ReturnType<typeof start>>, tasks: Tasks
beforeEach(async () => { dir = mkdtempSync(join(tmpdir(), 'attending-clip-')); core = new Core(join(dir, 'library')); fake = await start(); tasks = new Tasks(() => core, async () => '', new PubMed(fake.url)) })
afterEach(() => { core.db.close(); fake.stop(); rmSync(dir, { recursive: true, force: true }) })
const pdf = Buffer.from('%PDF-1.4 sample'), page = { title: 'Diuretics compared in heart failure | NEJM', doi: 'https://doi.org/10.1000/abc', pmid: '', url: 'https://www.nejm.org/doi/full/10.1000/abc', authors: 'Doe, Jane; Richard Q. Roe', journal: 'N Engl J Med', year: '2025', abstract: 'Congestion is common.' }

test('page details are tidied and bad ones dropped', () => {
  expect(clean(page)).toMatchObject({ title: 'Diuretics compared in heart failure', doi: '10.1000/abc', authors: 'Doe J, Roe RQ' })
  expect(clean({ title: 5, doi: 'nope', pmid: '12x', url: 'javascript:alert(1)', year: '20256', abstract: null })).toEqual({ title: '', doi: '', pmid: '', url: '', authors: '', journal: '', year: '', abstract: '' })
})
test('an article is saved once, and a later PDF joins the copy already there', async () => {
  const one = clip(core, clean(page)), it = core.library.get(one.id)
  expect(one.status).toBe('saved'); expect(it.tags).toEqual(['to-read']); expect(it.sections.find(s => s.key === 'abstract')!.html).toBe('<p>Congestion is common.</p>'); expect(core.library.clipped()).toEqual([one.id])
  expect(clip(core, clean(page))).toMatchObject({ status: 'have', id: one.id })
  expect(clip(core, clean({ ...page, doi: '10.1000/ABC', title: '' }), pdf)).toMatchObject({ status: 'added', id: one.id }); expect(core.library.get(one.id).files.length).toBe(1)
  expect(clip(core, clean(page), pdf).status).toBe('have'); expect(core.library.list({ kind: 'papers' }).length).toBe(1)
  expect(clip(core, clean({ ...page, doi: '10.1000/other' })).status).toBe('saved')
})
test('an article without its PDF says so, points to the journal, and leaves that list when a PDF arrives', () => {
  const see = (id: number) => core.library.list({ kind: 'papers' }).find(i => i.id === id)!, body = (doi: string) => `Sample review. doi: ${doi} ${'Congestion improved in adults with a sample illness. '.repeat(12)}`
  const id = clip(core, clean({ ...page, title: 'Sample disease' })).id
  core.library.save({ id, tags: [] }); expect(see(id)).toMatchObject({ lacks: true, files: 0 }); expect(clip(core, clean(page))).toMatchObject({ status: 'have', lacks: true })
  core.library.fill(id, [{ key: 'bottom-line', lines: [{ text: 'From the abstract.', quote: 'x', page: 0 }] }, { key: 'question', lines: [] }], 'm'); core.library.save({ id, parts: { methods: '<p>Mine</p>' } })
  const loose = clip(core, clean({ url: 'https://pdf.example.org/x.pdf' }), pdf).id, f = core.library.get(loose).files[0].id
  core.api.setFileText(f, `Supplementary Appendix ${body('10.1000/abc')}`, 3); expect(core.api.settle(loose)).toBe(loose)
  core.api.setFileText(f, body('10.1000/unknown'), 3); expect(core.api.settle(loose)).toBe(loose)
  core.api.setFileText(f, body('10.1000/ABC'), 3); expect(core.api.settle(loose)).toBe(id)
  expect(() => core.library.get(loose)).toThrow(); const it = core.library.get(id), at = (k: string) => it.sections.find(s => s.key === k)!.html
  expect(see(id)).toMatchObject({ lacks: false, files: 1 }); expect(it.tags).toEqual(['to-read']); expect(it.files[0].id).toBe(f); expect(existsSync(core.filePath(f))).toBe(true); expect(it.waiting).toBe(true); expect(at('bottom-line')).toBe(''); expect(at('methods')).toBe('<p>Mine</p>')
  const twin = clip(core, clean({ url: 'https://pdf.example.org/y.pdf' }), Buffer.from('%PDF-1.4 other')).id; core.api.setFileText(core.library.get(twin).files[0].id, body('10.1000/abc'), 3); expect(core.api.settle(twin)).toBe(twin)
  const own = core.library.create('article', { title: 'Something I am writing' }), kase = core.library.create('case', { title: 'A patient', tags: ['to-read'] }), note = core.library.create('note', { source: { url: 'https://example.org' } }); for (const i of [own, kase, note]) expect(core.library.list().find(x => x.id === i)!.lacks).toBe(false)
  const done = core.library.create('article', { title: 'Read one', tags: ['read'], source: { pmid: '9' } }); core.attach(done, 'a.pdf', pdf); expect(core.library.get(done).tags).toEqual(['read'])
})
test('the way to an article is its DOI, then its page, then PubMed', () => {
  expect(placeOf({ doi: '10.1016/S0140-6736(24)01098-5', journal: 'Lancet', url: 'https://pubmed.ncbi.nlm.nih.gov/1/' }, '')).toEqual({ name: 'The Lancet', url: 'https://doi.org/10.1016/S0140-6736(24)01098-5' })
  expect(placeOf({ doi: '10.1000/a#b?c' }, '').url).toBe('https://doi.org/10.1000/a%23b%3Fc'); expect(placeOf({ url: 'https://www.nejm.org/x', journal: 'N Engl J Med' }, '')).toEqual({ name: 'NEJM', url: 'https://www.nejm.org/x' })
  expect(placeOf({ url: 'https://pubmed.ncbi.nlm.nih.gov/12/', pmid: '12' }, '')).toEqual({ name: 'PubMed', url: 'https://pubmed.ncbi.nlm.nih.gov/12/' }); expect(placeOf({ url: 'javascript:alert(1)' }, 'Gout & knees').url).toBe('https://pubmed.ncbi.nlm.nih.gov/?term=Gout%20%26%20knees')
})
test('a side document is told apart from the article and removed', () => {
  const t = 'Early walking after ablation in adults with sample rhythm', body = 'Walking shortened the stay in adults with a sample rhythm after ablation. '.repeat(8)
  expect(sameArticle(t, '', `REVIEW Early Walking After Ablation in Adults with Sample Rhythm. ${body}`)).toBe(true); expect(sameArticle(t, '10.1000/abc', `doi: 10.1000/ABC ${'Other words entirely here. '.repeat(20)}`)).toBe(true)
  expect(sameArticle(t, '', `ICMJE Form for Disclosure of Potential Conflicts of Interest. ${t}. ${'Section 1. Identifying information. '.repeat(20)}`)).toBe(false); expect(sameArticle(t, '', `Supplementary Appendix. Supplement to: ${t}. ${body}`)).toBe(false); expect(sameArticle(t, '', 'Instructions about grants and other money. '.repeat(20))).toBe(false)
  expect(sameArticle(t, '', 'scan')).toBe(true)
  const id = clip(core, clean(page), pdf).id, file = core.library.get(id).files[0].id
  core.api.setFileText(file, 'Instructions about grants and other money. '.repeat(20), 2)
  expect(core.api.keepsPdf(id, file)).toBe(false); expect(core.library.get(id).files).toEqual([]); expect(core.library.get(id).title).toBe('Diuretics compared in heart failure'); expect(core.library.get(id).sections.find(s => s.key === 'abstract')!.html).toContain('Congestion is common')
})
test('PubMed fills in the details, and a title of my own and my notes stay', async () => {
  const id = clip(core, clean(page), pdf).id
  await tasks.enrich(id); const it = core.library.get(id)
  expect(it).toMatchObject({ title: 'High-dose diuretics in heart failure', study: 'rct', kind: 'article' }); expect(it.source).toMatchObject({ pmid: '222', doi: '10.1000/abc', journal: 'J Samp' }); expect(it.source.clip).toBeUndefined(); expect(it.source.abs).toBeUndefined(); expect(core.library.clipped()).toEqual([])
  const mine = core.library.create('article', { title: 'My own name for it', source: { pmid: '111' }, sections: [{ key: 'notes', label: 'Notes', html: '<p>Mine</p>' }] })
  expect(clip(core, clean({ ...page, doi: '', pmid: '111' }), pdf)).toMatchObject({ status: 'added', id: mine }); await tasks.enrich(mine)
  expect(core.library.get(mine).title).toBe('My own name for it'); expect(core.library.get(mine).sections[0].html).toBe('<p>Mine</p>')
})
test('without a connection the page details stay and it tries again later', async () => {
  const off = new Tasks(() => core, async () => '', new PubMed('http://127.0.0.1:9')), id = clip(core, clean(page)).id
  expect(await off.enrich(id)).toEqual({ offline: true }); expect(core.library.get(id)).toMatchObject({ title: 'Diuretics compared in heart failure' }); expect(core.library.clipped()).toEqual([id])
  await tasks.enrich(id); expect(core.library.get(id).title).toBe('High-dose diuretics in heart failure'); expect(core.library.clipped()).toEqual([])
})
test('Chrome messages reach the library while the app is open, and wait while it is closed', async () => {
  const inbox = join(dir, 'Inbox'), told: string[] = [], m = { type: 'clip', ...page, pdf: pdf.toString('base64') }
  expect(await answer(inbox, m)).toMatchObject({ status: 'waiting', title: 'Diuretics compared in heart failure' }); expect(core.library.list({ kind: 'papers' }).length).toBe(0)
  const stop = inboxOf(() => core, inbox, r => told.push(r.status))
  expect(told).toEqual(['saved']); expect(core.library.list({ kind: 'papers' })[0].files).toBe(1); expect(core.library.get(core.library.list({ kind: 'papers' })[0].id).source).not.toHaveProperty('pdf')
  expect(await answer(inbox, m)).toMatchObject({ status: 'have' })
  expect(await answer(inbox, { ...m, pdf: Buffer.from('<html>').toString('base64') })).toMatchObject({ status: 'error' }); expect(await answer(inbox, { type: 'other' })).toMatchObject({ status: 'error' })
  stop(); expect(readdirSync(inbox).filter(f => /json|pdf|done|open/.test(f))).toEqual([])
})
test('messages are read whole, and only the Attending plugin is let in', async () => {
  const body = Buffer.from(JSON.stringify({ type: 'hello', t: 'é' })), head = Buffer.alloc(4); head.writeUInt32LE(body.length); const all = Buffer.concat([head, body])
  expect(await read(Readable.from([all.subarray(0, 2), all.subarray(2, 9), all.subarray(9)]))).toEqual({ type: 'hello', t: 'é' })
  await expect(read(Readable.from([Buffer.from([255, 255, 255, 127])]))).rejects.toThrow('too large')
  expect(fromChrome(['x', 'chrome-extension://abc/'])).toBe('chrome-extension://abc/'); expect(fromChrome(['x'])).toBe('')
  const home = join(dir, 'home'), chrome = dir, c = chromeSetup({ files: 'chrome', home, inbox: join(dir, 'Inbox'), program: '/A/b', chrome })
  expect(c.state()).toEqual({ on: false, seen: false }); c.refresh(); expect(existsSync(c.folder)).toBe(false); c.setUp()
  const card = JSON.parse(readFileSync(join(chrome, 'NativeMessagingHosts/io.github.jedward925.attending.json'), 'utf8'))
  expect(card).toMatchObject({ path: '/A/b', allowed_origins: [`chrome-extension://${EXTENSION}/`] }); expect(existsSync(join(c.folder, 'manifest.json'))).toBe(true)
  writeFileSync(join(dir, 'NativeMessagingHosts/other.json'), '{}'); c.remove(); expect(readdirSync(join(dir, 'NativeMessagingHosts'))).toEqual(['other.json'])
})
