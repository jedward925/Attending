import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { Core } from '../core/core.ts'
import { clean, clip } from '../core/clip.ts'
import { madeOf, openWeb, picturesIn, printed, samePage, stampOf, tidy, withPictures } from '../core/page.ts'
import { Tasks } from '../core/ai/tasks.ts'
import { PubMed } from '../core/pubmed.ts'
import { start } from '../scripts/fake-model.ts'

let dir: string, core: Core
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'attending-page-')); core = new Core(join(dir, 'library')) })
afterEach(() => { core.db.close(); rmSync(dir, { recursive: true, force: true }) })
const blog = { title: 'An approach to hyponatremia | Sample Blog', url: 'https://blog.example.org/hyponatremia/?utm_source=x', authors: 'By Jane Doe, MD', journal: 'Sample Blog', year: '2025', html: `<div><h1>Start here</h1><p>Check the <b>osmolality</b> first. See doi 10.1000/abc.</p><img src="https://blog.example.org/a.png?x=1&amp;y=2" alt="Algorithm">${'<p>Sodium falls when water is retained.</p>'.repeat(8)}</div>` }
const pdf = Buffer.from('%PDF-1.4 sample'), text = (id: number) => core.library.get(id).sections.find(s => s.key === 'fulltext')!.html

test('page text keeps its structure and loses everything that runs', () => {
  expect(tidy('<div><h1>Dose</h1>loose <b>bold</b><div>next</div><script>alert(1)</script><ul><li>One<ul><li>Two</li></ul></li></ul></div>')).toBe('<h2>Dose</h2><p>loose <strong>bold</strong></p><p>next</p><ul><li><p>One</p><ul><li><p>Two</p></li></ul></li></ul>')
  expect(tidy('<table><caption>Labs</caption><thead><tr><th colspan="2">Na</th></tr></thead><tbody><tr><td>120</td><td onclick="x()">Low</td></tr></tbody></table>')).toBe('<table><tbody><tr><td><p>Labs</p></td></tr></tbody><thead><tr><th colspan="2"><p>Na</p></th></tr></thead><tbody><tr><td><p>120</p></td><td><p>Low</p></td></tr></tbody></table>')
  expect(tidy('<p>a<img src=x onerror=alert(1)><a href="javascript:alert(1)">b</a><a href="#/item/3">c</a><a href="https://x.org/?a=1&amp;b=2" onclick="y">d</a></p><iframe src="https://x.org"></iframe><svg><script>1</script></svg>')).toBe('<p>abc<a href="https://x.org/?a=1&amp;b=2">d</a></p>')
  expect(tidy('<p>x</p><img src="https://x.org/a.png" alt="A &quot;b&quot; <i>">')).toBe('<p>x</p><img src="https://x.org/a.png" alt="A &quot;b&quot; &lt;i&gt;">')
  expect(tidy('<p>5 < 6 &amp; <unclosed')).not.toMatch(/<unclosed/); expect(tidy('<pre><code>a\n  b</code></pre>')).toBe('<pre><code>a\n  b</code></pre>'); expect(tidy('<p> </p><p><br></p>')).toBe('')
})
test('a raised number never joins the number before it', () => {
  expect(tidy('<p>10<sup>9</sup>/L, 10<sup>-3</sup>, CO<sub>2</sub>, pain<sup><a href="https://x.org/#r1">12,13</a></sup>, 5<sup>th</sup>, x<sup>ab</sup></p>')).toBe('<p>10⁹/L, 10⁻³, CO2, pain¹²,¹³, 5th, x^ab</p>')
})
test('tidying twice changes nothing, and edits made in the app survive', () => {
  const once = tidy(blog.html); expect(tidy(once)).toBe(once)
  const mine = '<p>A <mark>marked</mark> <span data-ink="red">red</span> <u>line</u></p><details><summary>More</summary><p>Inside</p></details><img src="/media/ab12.png">'
  expect(tidy(mine)).toBe(mine); expect(printed({ title: 'T <b>', source: { url: 'javascript:1' }, created: 0 }, mine)).toMatch(/<h1>T &lt;b&gt;<\/h1>(?!.*javascript).*<details open>/)
})
test('only pictures on the open web are fetched, and a missing one becomes a link', () => {
  for (const u of ['http://localhost/a', 'http://127.0.0.1/a', 'http://192.168.1.1/a', 'http://172.20.0.1/a', 'http://[::1]/a', 'http://nas.local/a', 'http://router/a', 'file:///etc/passwd', 'http://2130706433/a']) expect(openWeb(u)).toBe(false)
  expect(openWeb('https://i0.example.com/a.png')).toBe(true)
  const html = '<img src="https://x.org/a.png" alt="ECG"><img src="https://x.org/b.png"><img src="/media/c.png">'
  expect(picturesIn(html)).toEqual(['https://x.org/a.png', 'https://x.org/b.png']); expect(withPictures(html, new Map([['https://x.org/a.png', '/media/a.png'], ['https://x.org/b.png', '']]))).toBe('<img src="/media/a.png" alt="ECG"><p><a href="https://x.org/b.png">Picture on the website</a></p><img src="/media/c.png">')
})
test('a webpage is saved once with editable text, and stays apart from an article it cites', async () => {
  const cited = clip(core, clean({ title: 'Cited article about sodium disorders', doi: '10.1000/abc' })).id
  const one = clip(core, clean(blog)), it = core.library.get(one.id)
  expect(one).toMatchObject({ status: 'saved', web: true, title: 'An approach to hyponatremia' }); expect(it.source).toMatchObject({ study: 'web', journal: 'Sample Blog', authors: 'Jane Doe, MD', year: '2025' }); expect(it.sections.map(s => s.label)).toEqual(['Bottom line', 'Page text']); expect(it.tags).toEqual(['to-read'])
  expect(core.library.gaps(it).map(s => s.key)).toEqual(['bottom-line']); expect(core.library.list({ kind: 'papers' }).find(i => i.id === one.id)).toMatchObject({ lacks: false, study: 'web' })
  expect(clip(core, clean({ ...blog, url: 'https://www.blog.example.org/hyponatremia' })).status).toBe('have'); expect(clip(core, clean({ ...blog, url: 'https://blog.example.org/potassium' })).status).toBe('saved'); expect(clip(core, clean({ ...blog, url: 'https://blog.example.org/hyponatremia#top', title: 'New name' }))).toMatchObject({ status: 'have', id: one.id })
  expect(samePage('https://a.org/?p=1')).not.toBe(samePage('https://a.org/?p=2'))
  const fake = await start()
  try { await new Tasks(() => core, async () => '', new PubMed(fake.url)).enrich(one.id) } finally { fake.stop() }
  const after = core.library.get(one.id); expect(after.title).toBe('An approach to hyponatremia'); expect(after.source).toMatchObject({ study: 'web', authors: 'Jane Doe, MD' }); expect(after.source.doi).toBeUndefined(); expect(core.library.clipped()).toEqual([cited, one.id + 1])
})
test('an edit makes the PDF out of date, and a new PDF takes over the highlights', () => {
  const { id } = clip(core, clean(blog)), old = core.attach(id, 'a.pdf', pdf), see = () => { const it = core.library.get(id); return madeOf(it, it.files) }
  expect(see()).toEqual({ web: true, file: 0, fresh: false }); core.library.made(id, `${old}.${stampOf(text(id))}`); expect(see()).toEqual({ web: true, file: old, fresh: true })
  core.library.save({ id, parts: { fulltext: text(id).replace('first', 'early') } }); expect(see()).toMatchObject({ file: old, fresh: false })
  const at = (n: number, quote: string, note = '') => core.api.addMark({ fileId: old, page: n, y: 0.2, rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.02 }], quote, color: 'blue', note }), kept = at(1, 'Sodium falls'), lost = at(3, 'Gone words', 'Ask about this')
  const next = core.attach(id, 'a.pdf', Buffer.from('%PDF-1.4 newer')); core.api.setFileText(next, 'x', 2); core.api.swapFile(old, next, [{ id: kept, page: 2, y: 0.5, rects: [{ x: 0.2, y: 0.5, w: 0.3, h: 0.02 }] }])
  expect(core.library.get(id).files.map(f => f.id)).toEqual([next]); const marks = core.library.marks(id)
  expect(marks.find(m => m.id === kept)).toMatchObject({ fileId: next, page: 2, y: 0.5, color: 'blue' }); expect(marks.find(m => m.id === lost)).toMatchObject({ fileId: next, page: 2, rects: [], quote: 'Gone words', note: 'Ask about this' })
  const other = core.attach(clip(core, clean({ ...blog, url: 'https://other.example.org' })).id, 'b.pdf', pdf); expect(() => core.api.swapFile(next, other, [])).toThrow()
})
