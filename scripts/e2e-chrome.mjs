import { _electron, chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { tmpdir } from 'node:os'
import { crc32, deflateSync } from 'node:zlib'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { start } from './fake-model.ts'

const APP = process.env.E2E_APP, CHROME = process.env.E2E_CHROME
if (!APP || !CHROME) throw new Error('Set E2E_APP to the packaged app and E2E_CHROME to a Chromium for testing.')
const dir = mkdtempSync(join(tmpdir(), 'attending-chrome-')), browser = join(dir, 'chrome'), ID = 'ngjjpkkabeohapeiknekpiljnimiekpf'
mkdirSync(browser); mkdirSync('shots', { recursive: true })
const text = 'BT /F1 14 Tf 60 720 Td (Loop diuretics relieve congestion in acute heart failure.) Tj ET'
const PDF = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${text.length}>>stream\n${text}\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Size 6/Root 1 0 R>>\n%%EOF`
const FORM = PDF.replace(text, t => t).replace(/4 0 obj[^]*?endobj/, () => { const t = 'BT /F1 9 Tf 40 760 Td 11 TL ' + Array(30).fill('(Section one asks about grants and other money paid to the writer.) Tj T*').join(' ') + ' ET'; return `4 0 obj<</Length ${t.length}>>stream\n${t}\nendstream endobj` })
const LOOSE = PDF.replace(/4 0 obj[^]*?endobj/, () => { const t = 'BT /F1 12 Tf 40 720 Td (Sample ferritin review. doi: 10.5555/ferritin.1) Tj ET'; return `4 0 obj<</Length ${t.length}>>stream\n${t}\nendstream endobj` })
const page = (title, tags, body = '') => `<!doctype html><title>${title} | Sample</title>${Object.entries(tags).map(([k, v]) => [v].flat().map(x => `<meta name="${k}" content="${x}">`).join('')).join('')}<h1>${title}</h1>${body}`
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([n, b, c]) }
const head = Buffer.alloc(13); head.writeUInt32BE(480, 0); head.writeUInt32BE(200, 4); head[8] = 8; head[9] = 2
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: 200 }, () => Buffer.concat([Buffer.alloc(1), Buffer.alloc(480 * 3, 90)]))))), chunk('IEND', Buffer.alloc(0))])
const filler = 'Water retention lowers the sodium when the kidney cannot make dilute urine, and the history often explains why that happened. '
const SITES = {
  'blog.example.org/hyponatremia': `<!doctype html><html><head><title>A bedside approach to low sodium | Sample Blog</title><meta property="og:site_name" content="Sample Blog"><meta property="og:title" content="A bedside approach to low sodium"><meta name="author" content="Jane Doe, MD"><meta property="article:published_time" content="2025-03-04T00:00:00Z"></head><body><nav><a href="/">Home</a><a href="/shop">Shop scrubs</a></nav><aside class="sidebar ad">Buy our course today</aside><article><h1>A bedside approach to low sodium</h1><h2>Start with osmolality</h2><p>${filler.repeat(2)}</p><p>Platelets of 50 x 10<sup>9</sup>/L are a separate problem. See <a href="https://doi.org/10.5555/ferritin.1">an article</a>.</p><img src="https://pics.example.org/algo.png" alt="Algorithm" width="480" height="200"><h2>Then check the urine</h2><p>${filler.repeat(3)}</p><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-src="https://pics.example.org/lazy.png" alt="Lazy figure"><img src="https://pics.example.org/missing.png" alt="Lost figure" width="300" height="200"><table><thead><tr><th>Urine sodium</th><th>Think of</th></tr></thead><tbody><tr><td>Below 20</td><td>Volume depletion</td></tr><tr><td>Above 40</td><td>Inappropriate antidiuresis</td></tr></tbody></table><ul><li>Correct slowly</li><li>Recheck in two hours</li></ul><p>${filler.repeat(3)}</p><p>Final pearl: never correct faster than the limit.</p></article><footer>Copyright and cookie settings</footer><script>window.x=1</script></body></html>`,
  'www.ncbi.nlm.nih.gov/books/NBK1/': page('Sample chapter on low sodium', { citation_title: 'Sample chapter on low sodium', citation_pmid: '999' }, `<div>${`<p>${filler.repeat(2)}</p>`.repeat(4)}</div>`),
  'pics.example.org/algo.png': 'png', 'pics.example.org/lazy.png': 'png',
  'www.nejm.org/doi/full/10.1056/NEJMoa1': page('A trial of early walking after surgery in adults', { 'dc.Title': 'A trial of early walking after surgery in adults', 'dc.Creator': ['Jane Doe', 'Richard Roe'], 'dc.Identifier': '10.1056/NEJMoa1', 'dc.Date': '2026-02-03', 'citation_journal_title': 'New England Journal of Medicine' }, '<section id="summary-abstract" role="doc-abstract"><p>Early walking shortened the stay.</p></section>'),
  'www.nejm.org/doi/pdf/10.1056/NEJMoa1': 'pdf',
  'jamanetwork.com/journals/jama/fullarticle/2': page('Invented review of thyroid nodules in primary care', { citation_title: 'Invented review of thyroid nodules in primary care', citation_doi: '10.1001/jama.2026.2', citation_author: ['Poe, Ann'], citation_journal_title: 'JAMA', citation_publication_date: '2026/01/02', citation_pdf_url: 'https://jamanetwork.com/journals/jama/articlepdf/2/x.pdf' }),
  'jamanetwork.com/journals/jama/articlepdf/2/x.pdf': '>https://cdn.silverchair.com/x.pdf?sign=1',
  'cdn.silverchair.com/x.pdf': 'pdf',
  'www.thelancet.com/journals/lancet/article/PIIS1/fulltext': page('Sample burden of kidney disease across regions', { citation_title: 'Sample burden of kidney disease across regions', citation_doi: '10.1016/S0140-6736(26)00001-1', citation_journal_title: 'The Lancet' }, '<div class="abstract">Kidney disease is common.</div><a href="/action/showPdf?pii=S1">PDF</a>'),
  'www.thelancet.com/action/showPdf': page('Sign in', {}),
  'www.thelancet.com/late/showPdf.pdf': 'pdf',
  'pubmed.ncbi.nlm.nih.gov/222/': page('High-dose diuretics in heart failure', { citation_title: 'High-dose diuretics in heart failure', citation_pmid: '222', citation_doi: '10.1000/abc' }, '<div class="abstract-content">Congestion.</div>'),
  'evidence.nejm.org/doi/full/10.1056/EVIDra1': page('Early walking and the role of shoes in recovery', { 'dc.Title': 'Early walking and the role of shoes in recovery', 'dc.Identifier': '10.1056/EVIDra1' }, '<section role="doc-abstract">Shoes help.</section><a href="/doi/suppl/10.1056/EVIDra1/suppl_file/evidra1_disclosures.pdf">Disclosure Forms</a><a href="/files/evidra1.pdf">Supplementary Appendix</a>'),
  'evidence.nejm.org/doi/pdf/10.1056/EVIDra1': page('Subscribe', {}),
  'evidence.nejm.org/doi/suppl/10.1056/EVIDra1/suppl_file/evidra1_disclosures.pdf': 'form', 'evidence.nejm.org/files/evidra1.pdf': 'form',
  'evidence.nejm.org/doi/full/10.1056/EVIDra2': page('Sample stretching before long flights in travelers', { 'dc.Title': 'Sample stretching before long flights in travelers', 'dc.Identifier': '10.1056/EVIDra2' }, '<section role="doc-abstract">Stretching helps.</section><a href="/files/2.pdf">PDF</a>'),
  'evidence.nejm.org/files/2.pdf': 'form',
  'www.nejm.org/': page('Home', {}),
  'www.nejm.org/doi/full/10.1056/NEJMoa9': '<!doctype html><title>Just a moment...</title><h1>Checking</h1>',
  'example.org/paper': page('Some other journal article about asthma care', { citation_title: 'Some other journal article about asthma care', citation_pdf_url: 'https://example.org/paper.pdf' }),
  'example.org/paper.pdf': 'pdf',
  'journal.example.net/ferritin': page('Sample ferritin review for busy clinics', { citation_title: 'Sample ferritin review for busy clinics', citation_doi: '10.5555/ferritin.1', citation_journal_title: 'Sample Journal' }, '<div class="abstract">Ferritin matters.</div>'),
  'files.example.net/signed/x.pdf': 'loose',
}
execFileSync('/usr/bin/openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=sample', '-keyout', join(dir, 'k'), '-out', join(dir, 'c')], { stdio: 'ignore' })
const seen = [], site = createServer({ key: readFileSync(join(dir, 'k')), cert: readFileSync(join(dir, 'c')) }, (q, r) => {
  const at = q.headers.host + q.url.split('?')[0], what = SITES[at]
  seen.push(at)
  if (!what) return r.writeHead(404).end()
  if (what === 'png') return r.writeHead(200, { 'content-type': 'image/png' }).end(PNG)
  if (what[0] === '>') return r.writeHead(302, { location: what.slice(1) }).end()
  r.writeHead(200, { 'content-type': /^(pdf|form|loose)$/.test(what) ? 'application/pdf' : 'text/html', ...(at.startsWith('blog.') ? { 'content-security-policy': "require-trusted-types-for 'script'" } : {}) }).end(what === 'pdf' ? PDF : what === 'form' ? FORM : what === 'loose' ? LOOSE : what)
})
await new Promise(r => site.listen(0, '127.0.0.1', r))
const fake = await start(), env = { ...process.env, ATTENDING_HIDDEN: '1', ATTENDING_PUBMED: fake.url, ATTENDING_DIR: dir, ATTENDING_CHROME: browser, ATTENDING_AI: join(dir, 'ai') }
const open = async () => { const a = await _electron.launch({ executablePath: APP, args: [`--host-resolver-rules=MAP pics.example.org:443 127.0.0.1:${site.address().port}`, '--ignore-certificate-errors'], env }), p = await a.firstWindow(); p.setDefaultTimeout(4000); return { a, p, api: (m, ...x) => p.evaluate(([m, x]) => window.bridge.call(m, x), [m, x]).then(r => { if (r.error) throw new Error(r.error); return r.value }) } }
const step = async (n, f) => { const t = Date.now(); try { await f(); console.log(`ok   ${n} (${Date.now() - t} ms)`) } catch (e) { await app.p.screenshot({ path: 'shots/failure-chrome.png' }).catch(() => {}); console.log('FAIL ' + n, e.stack?.split('\n').find(l => /e2e-chrome.mjs:\d+/.test(l) && !/until/.test(l))); throw e } }
const until = async f => { for (let i = 0; i < 60; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 100)) } throw new Error('waited too long') }
let app = await open(), ctx, code = 0
try {
  await step('set up from Settings', async () => {
    await app.p.evaluate(() => { location.hash = '#/settings' }); await app.p.getByRole('button', { name: 'Set up', exact: true }).click(); await app.p.getByText('Finish these steps in Chrome').waitFor()
    await app.p.getByRole('heading', { name: 'Save from Chrome' }).scrollIntoViewIfNeeded(); await app.p.screenshot({ path: 'shots/chrome-settings.png' })
    assert(existsSync(join(browser, 'NativeMessagingHosts/io.github.jedward925.attending.json')))
  })
  const plug = join(dir, 'Attending for Chrome')
  ctx = await chromium.launchPersistentContext(browser, { executablePath: CHROME, headless: true, ignoreDefaultArgs: ['--disable-extensions'], env, args: ['--headless=new', `--disable-extensions-except=${plug}`, `--load-extension=${plug}`, `--host-resolver-rules=MAP * 127.0.0.1:${site.address().port}`, '--ignore-certificate-errors', '--remote-debugging-port=0', '--enable-unsafe-extension-debugging'] })
  const work = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker', { timeout: 10000 })
  await step('the plugin connects by itself', async () => { assert(work.url().includes(ID)); await app.p.getByText('Connected to Chrome', { exact: false }).first().waitFor(); await app.p.getByText('Finish these steps in Chrome').waitFor({ state: 'detached', timeout: 10000 }); await app.p.locator('.opt', { hasText: 'Connected to Chrome' }).waitFor(); await app.p.screenshot({ path: 'shots/chrome-connected.png' }) })
  const tab = await ctx.newPage(), [port, path] = readFileSync(join(browser, 'DevToolsActivePort'), 'utf8').split('\n'), ws = new WebSocket(`ws://127.0.0.1:${port}${path}`), waits = new Map()
  await new Promise((r, no) => { ws.onopen = r; ws.onerror = no })
  let n = 0
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const w = waits.get(m.id); waits.delete(m.id); if (m.error) w[1](new Error(m.error.message)); else w[0](m.result) } }
  const cdp = (method, params = {}, sessionId) => new Promise((ok, no) => { waits.set(++n, [ok, no]); ws.send(JSON.stringify({ id: n, method, params, sessionId })) })
  const targets = async f => (await cdp('Target.getTargets', { filter: [{}] })).targetInfos.filter(f)
  const press = async (url, name) => {
    await tab.goto('https://' + url).catch(e => { if (!/Download|ERR_ABORTED/.test(e.message)) throw e }); await tab.bringToFront()
    await new Promise(r => setTimeout(r, 300))
    const [t] = await targets(t => t.type === 'tab' && t.url.includes(url))
    await cdp('Extensions.triggerAction', { id: ID, targetId: t.targetId })
    let pop
    await until(async () => { [pop] = await targets(t => t.url.endsWith('/popup.html')); return pop })
    const { sessionId } = await cdp('Target.attachToTarget', { targetId: pop.targetId, flatten: true }), look = async x => (await cdp('Runtime.evaluate', { expression: x, returnByValue: true }, sessionId)).result.value
    let r
    for (let i = 0; i < 200; i++) { r = await look("['state', 'title', 'more'].map(i => document.getElementById(i)?.textContent ?? '')"); if (r?.[0] && r[0] !== 'Saving…') break; await new Promise(r => setTimeout(r, 100)) }
    if (name) writeFileSync(`shots/chrome-${name}.png`, Buffer.from((await cdp('Page.captureScreenshot', {}, sessionId)).data, 'base64'))
    await cdp('Target.closeTarget', { targetId: pop.targetId }); await until(async () => !(await targets(t => t.url.endsWith('/popup.html'))).length)
    return r
  }
  const papers = () => app.api('items', { kind: 'papers' })
  await step('NEJM article with its PDF', async () => {
    const r = await press('www.nejm.org/doi/full/10.1056/NEJMoa1', 'saved'); assert.deepEqual(r, ['Saved to read', 'A trial of early walking after surgery in adults', 'With its PDF.'])
    const [x] = await papers(), it = await app.api('item', x.id); assert.equal(it.files.length, 1); assert.equal(it.source.doi, '10.1056/NEJMoa1'); assert.deepEqual(it.tags, ['to-read'])
  })
  await step('JAMA article whose PDF is on another site', async () => { assert.equal((await press('jamanetwork.com/journals/jama/fullarticle/2'))[2], 'With its PDF.') })
  await step('Lancet article without access keeps the abstract', async () => {
    const r = await press('www.thelancet.com/journals/lancet/article/PIIS1/fulltext', 'no-pdf'); assert.equal(r[0], 'Saved to read'); assert.match(r[2], /did not hand over/)
    const it = await app.api('item', (await papers()).find(x => /kidney/.test(x.title)).id); assert.match(it.sections.find(s => s.key === 'abstract').html, /Kidney disease is common/)
  })
  await step('PubMed article gets its details from PubMed', async () => { assert.equal((await press('pubmed.ncbi.nlm.nih.gov/222/'))[0], 'Saved to read'); await until(async () => (await papers()).some(x => x.study === 'rct')) })
  await step('a disclosure form is never taken for the article', async () => { const r = await press('evidence.nejm.org/doi/full/10.1056/EVIDra1'); assert.match(r[2], /did not hand over the PDF/); assert(!seen.some(x => /evidra1/.test(x))) })
  await step('a wrong PDF is noticed and removed', async () => {
    assert.equal((await press('evidence.nejm.org/doi/full/10.1056/EVIDra2'))[2], 'With its PDF.'); await app.p.getByText('That PDF was a different document').waitFor()
    const id = (await papers()).find(x => /stretching/i.test(x.title)).id; assert.equal((await app.api('item', id)).files.length, 0); await until(async () => /Stretching helps/.test((await app.api('item', id)).sections.find(s => s.key === 'abstract')?.html))
  })
  await step('the same article is not saved twice', async () => { const n = (await papers()).length; assert.deepEqual((await press('www.nejm.org/doi/full/10.1056/NEJMoa1', 'have'))[0], 'Already in your library'); assert.equal((await papers()).length, n) })
  await step('a PDF tab joins the article it belongs to', async () => { const n = (await papers()).length, r = await press('www.nejm.org/doi/pdf/10.1056/NEJMoa1'); assert.equal(r[0], 'Already in your library'); assert.equal((await papers()).length, n) })
  await step('a page that is no article is refused', async () => { assert.equal((await press('www.nejm.org/', 'none'))[0], 'There is not enough to read here') })
  await step('a site checking the browser is not saved', async () => { const n = (await papers()).length; assert.equal((await press('www.nejm.org/doi/full/10.1056/NEJMoa9', 'wait'))[0], 'The article is not showing yet'); assert.equal((await papers()).length, n) })
  await step('any other journal site works when the button is clicked', async () => { assert.deepEqual((await press('example.org/paper')).filter((_, i) => i !== 1), ['Saved to read', 'With its PDF.']) })
  await step('a PDF tab with no details joins the article that was missing it', async () => {
    assert.match((await press('journal.example.net/ferritin'))[2], /did not hand over/); const n = (await papers()).length, one = async () => (await papers()).find(x => /ferritin/i.test(x.title)); assert.equal((await one()).lacks, true)
    assert.equal((await press('journal.example.net/ferritin', 'not-added'))[0], 'PDF not added'); await app.p.getByText('Chrome could not get that PDF').waitFor()
    const r = await press('files.example.net/signed/x.pdf'); assert.equal(r[0], 'Saved to read', r.join(' ')); await until(async () => (await one()).files === 1); assert.equal((await papers()).length, n); assert.equal((await one()).lacks, false); await app.p.getByText('PDF added to the article you already had').waitFor()
  })
  const page = async () => { const x = (await papers()).find(x => /bedside approach/.test(x.title)); return x && app.api('item', x.id) }, textOf = it => it.sections.find(s => s.key === 'fulltext').html
  await step('a blog becomes a PDF with real text, without menus or ads', async () => {
    const n = (await papers()).length, r = await press('blog.example.org/hyponatremia', 'web'); assert.equal(r[0], 'Saved to read', r.join(' ')); assert.match(r[2], /making its PDF/)
    await until(async () => { const it = await page(); return it?.files[0]?.pages && !it.source.clip }); const it = await page(), html = textOf(it)
    assert.equal((await papers()).length, n + 1); assert.equal(it.files.length, 1); assert.equal(it.source.study, 'web'); assert.equal(it.source.journal, 'Sample Blog'); assert.equal(it.source.doi, undefined)
    assert.match(html, /10⁹\/L/); assert.match(html, /<table>/); assert.equal(html.match(/src="\/media\//g).length, 2); assert.match(html, /Picture on the website: Lost figure/); assert.doesNotMatch(html, /Shop scrubs|Buy our course|cookie settings|<script/)
    copyFileSync(join(dir, 'library/files', it.files[0].stored), 'shots/webpage.pdf'); await app.p.evaluate(id => { location.hash = '#/item/' + id }, it.id); await app.p.locator('.textLayer span', { hasText: 'Start with osmolality' }).waitFor(); await new Promise(r => setTimeout(r, 500)); await app.p.screenshot({ path: 'shots/webpage.png' })
  })
  await step('a StatPearls chapter is saved as text', async () => { const r = await press('www.ncbi.nlm.nih.gov/books/NBK1/'); assert.match(r[2], /making its PDF/, r.join(' ')); await until(async () => (await papers()).find(x => /Sample chapter/.test(x.title))?.files === 1) })
  await step('the same page is not saved twice', async () => { const n = (await papers()).length; assert.equal((await press('blog.example.org/hyponatremia'))[0], 'Already in your library'); assert.equal((await papers()).length, n) })
  await step('its text can be edited, and the new PDF keeps the highlight', async () => {
    const it = await page(), old = it.files[0].id, line = app.p.locator('.textLayer span', { hasText: 'Final pearl' }); await line.scrollIntoViewIfNeeded(); await line.waitFor()
    await line.evaluate(el => { const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })) }); await app.p.locator('.picks .swatches button').first().click(); await until(async () => (await app.api('marks', it.id)).length === 1)
    const [was] = await app.api('marks', it.id); await app.p.getByRole('textbox', { name: 'Page text' }).getByText('Start with osmolality').click(); await app.p.keyboard.press('Meta+ArrowRight'); await app.p.keyboard.press('Enter'); await app.p.keyboard.type('My own added line. '.repeat(12))
    await app.p.getByText('You changed the text').waitFor(); await app.p.screenshot({ path: 'shots/webpage-edited.png' }); await app.p.getByRole('button', { name: 'Update PDF' }).click()
    await until(async () => { const f = (await page()).files; return f.length === 1 && f[0].id !== old }); await app.p.getByText('You changed the text').waitFor({ state: 'detached' }); await app.p.locator('.textLayer span', { hasText: 'My own added line' }).first().waitFor()
    const [now] = await app.api('marks', it.id); assert.equal(now.id, was.id); assert.equal(now.fileId, (await page()).files[0].id); assert(now.page + now.y > was.page + was.y, 'moved down')
    const span = app.p.locator('.textLayer span', { hasText: 'Final pearl' }); await span.scrollIntoViewIfNeeded(); await new Promise(r => setTimeout(r, 400)); const a = await span.boundingBox(), b = await app.p.locator(`[data-mark="${now.id}"]`).first().boundingBox(); for (const [k, d] of [['x', 4], ['y', 6], ['width', 8], ['height', 8]]) assert(Math.abs(a[k] - b[k]) < d, `${k} ${a[k]} ${b[k]}`)
    await app.p.screenshot({ path: 'shots/webpage-updated.png' }); assert.equal(readdirSync(join(dir, 'library/files')).filter(f => f === it.files[0].stored).length, 0)
  })
  await step('an article waits while Attending is closed', async () => {
    await app.a.close(); SITES['www.thelancet.com/action/showPdf'] = 'pdf'
    const r = await press('www.thelancet.com/journals/lancet/article/PIIS1/fulltext', 'waiting'); assert.equal(r[0], 'Saved'); assert.match(r[2], /next time you open Attending/)
    app = await open(); await until(async () => (await papers()).find(x => /kidney/i.test(x.title))?.files === 1); assert(!readdirSync(join(dir, 'Inbox')).some(f => /\.(json|pdf|failed)$/.test(f)))
  })
  await step('helpers have all ended', async () => { const run = execFileSync('/bin/ps', ['-axo', 'pid,command']).toString().split('\n').filter(l => l.includes(APP) && l.includes('chrome-extension://')); assert.deepEqual(run, []) })
  await step('disconnect takes the link away', async () => { await app.p.evaluate(() => { location.hash = '#/settings' }); await app.p.getByRole('button', { name: 'Disconnect' }).click(); await app.p.getByRole('button', { name: 'Set up', exact: true }).waitFor(); assert.equal((await press('jamanetwork.com/journals/jama/fullarticle/2', 'setup'))[0], 'Not connected yet') })
  console.log('passed')
} catch (e) { console.log(e.message.split('\n').slice(0, 12).join('\n')); console.log(seen.slice(-8)); code = 1 }
finally { await ctx?.close().catch(() => {}); await app.a.close().catch(() => {}); fake.stop(); site.close(); site.closeAllConnections(); rmSync(dir, { recursive: true, force: true }) }
process.exit(code)
