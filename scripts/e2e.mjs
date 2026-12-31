import { _electron } from 'playwright-core'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import electron from 'electron'
import { ANSWER, CASE, mood, start } from './fake-model.ts'

const part = process.argv[2] ?? 'core'
const dir = mkdtempSync(join(tmpdir(), 'attending-e2e-'))
const shots = 'shots'
mkdirSync(shots, { recursive: true })

function pdf(lines) {
  const text = 'BT /F1 14 Tf 60 720 Td 20 TL ' + lines.map(l => `(${l}) Tj T*`).join(' ') + ' ET'
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${text.length}>>stream\n${text}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>', '<</Title(Sample trial of diuretics in heart failure)>>']
  let out = '%PDF-1.4\n'
  const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj${o}endobj\n`; return p })
  const x = out.length
  return out + `xref\n0 7\n0000000000 65535 f \n${at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 7/Root 1 0 R/Info 6 0 R>>\nstartxref\n${x}\n%%EOF`
}
function pages(list) {
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${list.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}]/Count ${list.length}>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']
  list.forEach((t, i) => {
    const lines = t.match(/.{1,70}(?:\s|$)/g).map(l => l.trim()), text = 'BT /F1 14 Tf 60 720 Td 20 TL ' + lines.map(l => `(${l}) Tj T*`).join(' ') + ' ET'
    objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents ${5 + i * 2} 0 R/Resources<</Font<</F1 3 0 R>>>>>>`, `<</Length ${text.length}>>stream\n${text}\nendstream`)
  })
  let out = '%PDF-1.4\n'
  const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj${o}endobj\n`; return p }), x = out.length
  return out + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`
}
const casePath = join(dir, 'case.pdf')
writeFileSync(casePath, pages(CASE))
const pdfPath = join(dir, 'sample.pdf')
writeFileSync(pdfPath, pdf(['Loop diuretics relieve congestion in acute heart failure.', 'Check potassium and creatinine every day.']))

const fake = await start(true)
const app = await _electron.launch({ executablePath: process.env.E2E_APP ?? electron, args: process.env.E2E_APP ? [] : ['.'], env: { ...process.env, ATTENDING_HIDDEN: '1', ATTENDING_PUBMED: fake.url, ATTENDING_OE: fake.url + '/oe', ATTENDING_DIR: dir } })
const errors = []
try {
  const p = await app.firstWindow()
  p.setDefaultTimeout(3500)
  p.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('Executing inline event handler')) errors.push(m.text()) })
  p.on('pageerror', e => errors.push(String(e)))
  const shot = async n => { await p.waitForTimeout(150); await p.screenshot({ path: join(shots, n + '.png') }) }
  const step = async (n, f) => { try { await f(); console.log('ok   ' + n) } catch (e) { await shot('failure-' + part); console.log('FAIL ' + n); throw e } }
  const btn = (name, exact = true) => p.getByRole('button', { name, exact })
  const call = (m, ...a) => p.evaluate(([m, a]) => window.bridge.call(m, a), [m, a])

  if (part === 'core') {
  await step('opens empty', async () => { await p.getByRole('heading', { name: 'You are caught up' }).waitFor(); await shot('01-empty') })
  await step('write an illness script', async () => {
    await p.locator('.hero').getByRole('button', { name: 'New entry' }).click()
    await p.getByRole('button', { name: /^Illness script/ }).click()
    await p.getByRole('textbox', { name: 'Title' }).fill('Acute decompensated heart failure')
    await p.getByRole('textbox', { name: 'Key features' }).click()
    await p.keyboard.type('Orthopnea, raised JVP, S3 gallop and pulmonary edema in the lung bases')
    await btn('Suggest').click()
    await p.locator('.meta .chip.on', { hasText: 'Cardiovascular' }).waitFor()
    await p.getByText('Saved', { exact: true }).waitFor()
    await shot('02-script')
  })
  await step('card from selected text keeps its link', async () => {
    await p.getByRole('textbox', { name: 'Key features' }).click()
    await p.keyboard.press('Meta+a')
    await btn('Make card').click()
    const text = p.getByRole('dialog').getByRole('textbox', { name: 'Text', exact: true })
    await text.getByText('Orthopnea').waitFor()
    await text.locator('p').first().dblclick({ position: { x: 20, y: 10 } })
    await btn('Hide').click()
    await text.getByText('{{c1::Orthopnea}}').waitFor()
    await shot('03-card')
    await btn('Add card').click()
    await p.getByRole('dialog').waitFor({ state: 'detached' })
    await p.locator('.related').getByText('[...]').waitFor()
  })
  await step('a blank is added first, then filled in', async () => {
    await btn('Make card').click()
    const box = p.getByRole('dialog'), text = box.getByRole('textbox', { name: 'Text', exact: true }), words = async w => assert.equal((await text.innerText()).trim(), w)
    await text.click(); await p.keyboard.type('Treat with '); await box.getByRole('button', { name: 'Add blank' }).click(); await words('Treat with {{c1::}}')
    await box.getByRole('button', { name: 'Add card' }).click(); await p.getByText('One of the blanks is empty').waitFor()
    await text.click(); await p.keyboard.press('Meta+ArrowRight'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft')
    await p.keyboard.type('furosemide'); await p.keyboard.press('Tab'); await p.keyboard.type(' and watch '); await p.keyboard.press('Meta+Shift+c'); await p.keyboard.type('potassium'); await p.keyboard.press('Meta+Shift+c'); await p.keyboard.type(' daily')
    await words('Treat with {{c1::furosemide}} and watch {{c2::potassium}} daily'); await box.getByText('Makes 2 cards').waitFor(); await shot('03-blanks')
    await box.getByRole('button', { name: 'Add card' }).click(); await box.waitFor({ state: 'detached' })
    await call('undo'); await p.evaluate(() => { location.hash = '#/today' })
  })
  await step('schema outline builds a tree', async () => {
    await call('createItem', 'schema', { title: 'Acute kidney injury', systems: ['renal'], specialty: 'nephrology' }).then(r => p.evaluate(id => { location.hash = '#/item/' + id }, r.value))
    await p.getByRole('textbox', { name: 'Branch, level 1' }).first().click()
    for (const [t, k] of [['Acute kidney injury', 'Enter,Tab'], ['Prerenal', 'Enter,Tab'], ['Hypovolemia', 'Enter'], ['Cardiorenal', 'Enter,Shift+Tab'], ['Intrinsic', 'Enter,Tab'], ['ATN', 'Enter'], ['Glomerular', 'Enter,Shift+Tab'], ['Postrenal', '']]) { await p.keyboard.type(t); for (const x of k.split(',').filter(Boolean)) await p.keyboard.press(x) }
    assert.equal(await p.locator('.map > ul > li > ul > li').count(), 3)
    await shot('04-schema')
  })
  await step('add an article from a PDF and quote it', async () => {
    await p.evaluate(() => { location.hash = '#/library' })
    await p.locator('.head input[type=file]').setInputFiles(pdfPath)
    await p.locator('.textLayer span', { hasText: 'Loop diuretics' }).waitFor()
    assert.equal(await p.getByRole('textbox', { name: 'Title' }).inputValue(), 'Sample trial of diuretics in heart failure')
    await p.locator('.textLayer span', { hasText: 'Loop diuretics' }).evaluate(el => { const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })) })
    await p.locator('.picks .make').click()
    await p.getByText('sample.pdf, page 1').waitFor()
    await shot('05-pdf')
    await p.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  })
  await step('library and search', async () => {
    await p.evaluate(() => { location.hash = '#/library' })
    await p.locator('.entry-row').nth(2).waitFor(); await shot('06-library')
    await p.locator('.find').click(); await p.keyboard.type('potassium creat')
    await p.getByRole('dialog').getByRole('button', { name: /Sample trial/ }).waitFor(); await shot('07-search'); await p.keyboard.press('Escape'); await p.getByRole('dialog').waitFor({ state: 'detached' })
  })
  await step('study with the keyboard, undo, siblings', async () => {
    await call('saveNote', { type: 'reversed', fields: { front: 'Beck triad', back: 'Hypotension, muffled heart sounds, raised JVP' }, deckId: 1 })
    await p.evaluate(() => { location.hash = '#/study' })
    await p.locator('.face').waitFor()
    await p.keyboard.press('Space'); await p.locator('.rate').waitFor(); await shot('08-answer')
    await p.keyboard.press('4')
    await p.getByText('Beck triad').waitFor()
    await p.keyboard.press('Meta+z')
    await p.locator('.face', { hasText: 'raised JVP, S3' }).waitFor()
    await p.keyboard.press('Space'); await p.keyboard.press('4')
    await p.getByText('Beck triad').waitFor()
    await p.keyboard.press('Space'); await p.keyboard.press('4')
    await p.getByRole('heading', { name: 'You are caught up' }).waitFor()
  })
  await step('image occlusion', async () => {
    await btn('Done').click()
    await p.locator('.hero').getByRole('button', { name: 'New card' }).click()
    await p.getByRole('radio', { name: 'Label an image' }).click()
    const png = Buffer.from(await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 600; c.height = 300; const x = c.getContext('2d'); x.fillStyle = '#cde'; x.fillRect(0, 0, 600, 300); x.fillStyle = '#123'; x.font = '30px sans-serif'; x.fillText('Aorta', 80, 80); x.fillText('Left ventricle', 330, 220); return c.toDataURL().split(',')[1] }), 'base64')
    await p.locator('.drop input').setInputFiles({ name: 'heart.png', mimeType: 'image/png', buffer: png })
    const b = await p.locator('.occ.edit img').boundingBox()
    for (const [x, y, w, h] of [[0.1, 0.14, 0.2, 0.18], [0.53, 0.6, 0.35, 0.2]]) { await p.mouse.move(b.x + b.width * x, b.y + b.height * y); await p.mouse.down(); await p.mouse.move(b.x + b.width * (x + w), b.y + b.height * (y + h), { steps: 4 }); await p.mouse.up() }
    await p.getByText('Makes 2 cards').waitFor(); await shot('09-occlusion')
    await btn('Add card').click(); await p.getByRole('dialog').waitFor({ state: 'detached' })
  })
  await step('browse, select, suspend, undo', async () => {
    await p.locator('.rail').getByRole('button', { name: 'Browse' }).click()
    await p.locator('.grid tbody tr').first().click(); await p.locator('.detail .face').waitFor(); await shot('10-browse')
    await p.locator('.actions').getByRole('button', { name: 'Suspend' }).click()
    await p.locator('tr.off').waitFor()
    await p.locator('.toasts').getByRole('button', { name: 'Undo' }).click()
    await p.locator('tr.off').waitFor({ state: 'detached' })
    await p.getByLabel('Status').selectOption('is:new'); assert.equal((await call('browse', 'is:new')).value.total, 3)
    await call('browse', 'is:bogus').then(r => assert.match(r.error, /not something/))
  })
  await step('deck options', async () => {
    await p.locator('.rail').getByRole('button', { name: 'Cards' }).click(); await shot('11-decks')
    await p.getByRole('button', { name: 'Options for My cards' }).click()
    await p.getByRole('checkbox', { name: /own study settings/ }).check()
    await p.getByLabel(/Learning steps/).fill('1m banana'); await btn('Save').click()
    await p.getByText('"banana" is not a step').waitFor()
    await p.getByLabel(/Learning steps/).fill('2m 15m 1d'); await shot('12-options'); await btn('Save').click()
    await p.getByRole('dialog').waitFor({ state: 'detached' })
    assert.deepEqual((await call('decks')).value[0].options.learningSteps, [2, 15, 1440])
  })
  await step('progress, settings, backup and restore', async () => {
    await p.locator('.rail').getByRole('button', { name: 'Progress' }).click(); await p.getByText('answers today').waitFor(); await shot('13-progress')
    await p.locator('.rail').getByRole('button', { name: 'Settings' }).click()
    await btn('Back up now').click(); await p.getByText('Backup saved').waitFor(); await shot('14-settings')
    await btn('Restore').first().click(); await p.getByRole('dialog').getByRole('button', { name: 'Restore' }).click(); await p.getByText('Backup restored').waitFor()
  })
  await step('toggles, colors and headings survive editing', async () => {
    const body = '<h1>Causes</h1><p>Low <span data-ink="pink">volume</span></p><details><summary><strong>Prerenal</strong></summary><div data-type="detailsContent"><ul><li><p>Hemorrhage</p></li></ul></div></details><h2>Treatment</h2><p>Give fluids.</p>'
    const id = (await call('createItem', 'note', { title: 'Prerenal injury', systems: ['renal'], sections: [{ key: 'notes', label: 'Notes', html: body }] })).value
    await p.evaluate(i => { location.hash = '#/item/' + i }, id)
    await p.locator('.toggle > button').click(); await p.getByText('Hemorrhage').waitFor(); await shot('17-toggle')
    await p.getByText('Give fluids.').click(); await p.keyboard.press('End'); await p.keyboard.type(' Reassess.'); await p.getByText('Saved', { exact: true }).waitFor()
    const html = (await call('item', id)).value.sections[0].html
    for (const x of ['<h1>Causes</h1>', '<span data-ink="pink">volume</span>', '<summary><strong>Prerenal</strong></summary>', '<p>Hemorrhage</p>', 'Give fluids. Reassess.']) assert.ok(html.includes(x), x + ' in ' + html)
  })
  await step('review page from several notes', async () => {
    await call('createItem', 'note', { title: 'Prerenal azotemia labs', systems: ['renal'], sections: [{ key: 'notes', label: 'Notes', html: '<h2>Diagnosis</h2><p>BUN to creatinine above 20.</p>' }] })
    await p.locator('.rail').getByRole('button', { name: 'Review' }).click(); await shot('18-review')
    await p.getByLabel('Topic').fill('prerenal'); await btn('Gather my notes').click()
    await p.locator('.portions summary', { hasText: 'Causes' }).first().click(); await shot('19-gather')
    await btn('Make review page').click(); await p.getByRole('textbox', { name: 'Diagnosis and workup' }).getByText('BUN to creatinine').waitFor(); await shot('19-page')
    await btn('Save as PDF').click(); await p.getByText('PDF saved').waitFor()
    assert.ok(readFileSync(join(dir, 'Prerenal review.pdf')).subarray(0, 5).equals(Buffer.from('%PDF-')))
    const id = +(await p.evaluate(() => location.hash)).split('/')[2], from = (await call('items', {})).value.find(i => i.title === 'Prerenal azotemia labs').id
    await p.getByRole('textbox', { name: 'Treatment' }).getByText('Give fluids').click(); await p.keyboard.press('End'); await p.keyboard.type(' Mine.'); await p.getByText('Saved', { exact: true }).waitFor()
    await call('saveItem', { id: from, sections: [{ key: 'notes', label: 'Notes', html: '<h2>Diagnosis</h2><p>FENa below 1%.</p>' }] })
    await p.evaluate(() => { location.hash = '#/library' }); await p.locator('.entry-row').first().waitFor(); await p.evaluate(i => { location.hash = '#/item/' + i }, id)
    await btn('Update').click(); await p.getByRole('textbox', { name: 'Diagnosis and workup' }).getByText('FENa below 1%').waitFor()
    assert.ok((await call('item', id)).value.sections.some(s => s.html.includes('Mine.')))
  })
  }
  if (part === 'ai') {
  await call('createItem', 'note', { title: 'Sample trial of diuretics in heart failure', systems: ['cardiovascular'], sections: [{ key: 'notes', label: 'Notes', html: '<p>Loop diuretics relieve congestion in acute heart failure. Check potassium and creatinine every day.</p>' }] })
  await step('free model is the default and offered both ways', async () => {
    await btn('Ask').click(); await p.getByRole('radio', { name: 'My library' }).click(); await p.getByRole('heading', { name: 'Choose a free model to start' }).waitFor()
    assert.equal(await p.getByRole('radiogroup', { name: 'Free model' }).getByRole('button', { name: 'Download' }).count(), 2); await shot('20-gate')
  })
  await step('connect an outside model with a key', async () => {
    await p.locator('.rail').getByRole('button', { name: 'Settings' }).click()
    await p.getByRole('radio', { name: 'My own API key' }).click(); await shot('21-own')
    await p.getByLabel('Service').selectOption('custom')
    await p.getByLabel(/Web address/).fill('http://example.com/v1'); await p.getByLabel(/API key/).fill('good-key'); await btn('Connect').click()
    await p.getByText(/must start with https/).waitFor()
    await p.getByLabel(/Web address/).fill(fake.url); await p.getByLabel(/API key/).fill('bad'); await btn('Connect').click()
    await p.getByText(/refused your API key/).waitFor()
    await p.getByLabel(/API key/).fill('good-key'); await btn('Connect').click()
    await p.getByLabel('Model', { exact: true }).selectOption('fake-small'); await shot('22-connected')
    assert.equal((await call('settings')).value.models.custom, 'fake-small')
    assert.ok(!JSON.stringify(await p.evaluate(() => window.bridge.ai('status', []))).includes('good-key'))
  })
  await step('ask the library, open the passage, save', async () => {
    await btn('Ask').click(); await p.getByLabel('Your question').fill('How is congestion relieved in heart failure?'); await p.keyboard.press('Enter')
    await p.locator('.passages').waitFor(); assert.equal(await p.locator('.answer li').count(), 1); await p.locator('.answer sup').first().click(); await p.locator('.passages details[open] .quote').waitFor(); await shot('23-ask')
    await btn('Save to library').click(); await p.getByText('Saved to your library').waitFor()
  })
  await step('draft cards from an article and approve them', async () => {
    const id = (await call('items', {})).value.find(i => i.title.startsWith('Sample trial')).id
    await p.evaluate(i => { location.hash = '#/item/' + i }, id)
    await btn('Draft cards').click(); await p.getByLabel(/How many/).waitFor(); await shot('26-draft'); await p.getByRole('dialog').getByRole('button', { name: 'Draft cards' }).click()
    await p.locator('.toasts').getByRole('button', { name: 'Review' }).click()
    await p.getByText('Draft 1 of 2').waitFor(); await p.getByText('No disagreement was found with').waitFor(); await shot('27-approve')
    await p.keyboard.press('a'); await p.getByText('Draft 1 of 1').waitFor(); await p.getByText('Nothing on this point was found').waitFor(); await shot('28-not-covered')
    await p.keyboard.press('x'); await p.getByRole('heading', { name: 'No drafts waiting' }).waitFor()
    assert.equal((await call('browse', `item:${id}`)).value.total, 1)
  })
  const full = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length).then(() => p.evaluate(() => document.documentElement.classList.contains('whole')))
  const place = w => w.evaluate(() => { const b = document.querySelector('.pages').getBoundingClientRect(), e = document.querySelector('[data-page="2"]').getBoundingClientRect(); return (b.top - e.top) / e.height })
  const near = (a, b, by, why) => assert.ok(Math.abs(a - b) < by, `${why}: ${a} ${b}`)
  await step('an article and a separate note share the full screen, or either one takes it all', async () => {
    await p.evaluate(() => { location.hash = '#/library' }); await p.locator('.head input[type=file]').setInputFiles(casePath); await p.locator('.textLayer span').first().waitFor()
    const id = +(await p.evaluate(() => location.hash)).match(/\d+/)[0], notes = p.getByRole('textbox', { name: 'Key features', exact: true }), wide = sel => p.evaluate(q => { const e = document.querySelector(q), r = e.getBoundingClientRect(); return getComputedStyle(e).visibility === 'hidden' ? 0 : r.width / innerWidth }, sel), pick = n => p.getByRole('radio', { name: n }).click()
    await p.evaluate(() => { const b = document.querySelector('.pages'), e = document.querySelector('[data-page="2"]'); b.scrollTop += e.getBoundingClientRect().top - b.getBoundingClientRect().top + e.clientHeight * 0.3 }); await p.waitForTimeout(200)
    const was = await place(p); assert.equal(await full(), false); await btn('Full screen').click(); await btn('Exit full screen').waitFor(); await p.getByRole('heading', { name: 'Choose a note to keep beside this article' }).waitFor(); await shot('62-choose-note'); await btn('Illness script').click(); await p.getByRole('region', { name: 'Your note' }).waitFor(); await p.getByRole('textbox', { name: 'Title' }).fill('Hot joint'); await p.waitForTimeout(400); assert.equal(await full(), true)
    near(await wide('.entry'), 0.5, 0.01, 'note half'); assert.equal(await p.evaluate(() => document.querySelector('.entry').scrollTop), 0); near(await wide('.pane'), 0.5, 0.01, 'article half'); near(await place(p), was, 0.03, 'place at half'); assert.equal(await p.locator('.rail').isVisible(), false)
    await notes.click(); await p.keyboard.type('Fever and one hot joint: tap it.'); await p.getByText('Saved', { exact: true }).waitFor(); await shot('62-side-by-side')
    const script = (await call('items', { kind: 'script' })).value.find(i => i.title === 'Hot joint').id; assert.equal((await call('item', script)).value.sections.find(s => s.key === 'key-features').html, '<p>Fever and one hot joint: tap it.</p>'); assert.ok(!JSON.stringify((await call('item', id)).value.sections).includes('one hot joint')); near(await place(p), was, 0.03, 'place after typing')
    const bar = await p.locator('.divider').boundingBox(); await p.mouse.move(bar.x, 400); await p.mouse.down(); await p.mouse.move(bar.x - 120, 400, { steps: 8 }); await p.mouse.move(bar.x - 250, 400, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(400)
    near(await wide('.pane'), 0.695, 0.02, 'dragged'); near(await place(p), was, 0.03, 'place after drag'); await p.locator('[data-page="2"] canvas').waitFor(); await p.locator('.divider').dblclick(); near(await wide('.pane'), 0.5, 0.01, 'double click')
    await pick('Article'); await p.waitForTimeout(400); assert.equal(await wide('.pane'), 1); assert.equal(await wide('.entry'), 0); near(await place(p), was, 0.03, 'place in article'); await p.getByText('2 of ').waitFor(); await shot('49-full-window')
    await btn('Zoom in').click(); await p.waitForTimeout(400); near(await place(p), was, 0.03, 'zoom')
    await p.locator('[data-page="2"] .textLayer span').first().evaluate(el => { const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })) })
    await p.locator('.picks .make').click(); await p.getByText('case.pdf, page 2').waitFor(); await p.keyboard.press('Escape'); await p.getByRole('dialog').waitFor({ state: 'detached' }); assert.equal(await wide('.pane'), 1)
    const now = await place(p); await p.keyboard.press('Meta+1'); await p.waitForTimeout(300); assert.equal(await wide('.entry'), 1); assert.equal(await wide('.pane'), 0); await shot('63-note-only')
    await notes.click(); await p.keyboard.press('End'); await p.keyboard.type(' Then antibiotics.'); await p.keyboard.press('Escape'); assert.equal(await full(), true); await p.keyboard.press('Meta+2'); await p.waitForTimeout(400); near(await wide('.pane'), 0.5, 0.01, 'back to half'); near(await place(p), now, 0.03, 'place after note')
    await p.keyboard.press('Escape'); await btn('Full screen').waitFor(); await p.waitForTimeout(300); assert.equal(await full(), false); near(await place(p), now, 0.03, 'place after leaving'); assert.ok(await p.locator('.rail').isVisible()); assert.match((await call('item', script)).value.sections.find(s => s.key === 'key-features').html, /Then antibiotics/); await shot('64-normal')
  })
  await step('with two screens the article fills one and a separate note fills the other', async () => {
    const id = +(await p.evaluate(() => location.hash)).match(/\d+/)[0], marks = async () => (await call('marks', id)).value, screens = n => app.evaluate((_, n) => { process.env.ATTENDING_SCREENS = String(n) }, n)
    const windows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => ({ reader: w.webContents.getURL().includes('#/reader/'), x: w.getBounds().x, seen: w.isVisible() })))
    const script = (await call('items', { kind: 'script' })).value.find(i => i.title === 'Hot joint').id; await screens(2); const was = await place(p), opened = app.waitForEvent('window'); await btn('Open the article in a second window').click(); const r = await opened; r.setDefaultTimeout(3500); r.on('pageerror', e => errors.push('reader ' + e)); r.on('console', m => { if (m.type() === 'error') errors.push('reader ' + m.text()) })
    const snap = async n => { await r.waitForTimeout(150); await r.screenshot({ path: join(shots, n + '.png') }) }
    await r.locator('[data-page="2"] .textLayer span').first().waitFor(); await r.waitForTimeout(300); near(await place(r), was, 0.06, 'place in second window'); assert.equal(await r.locator('.rail').count(), 0); assert.equal(await p.locator('.pane').count(), 0)
    await p.getByText('The article is in its own window').waitFor(); assert.equal(await full(), true); assert.equal(await r.evaluate(() => document.documentElement.classList.contains('whole')), true); await btn('Swap screens').waitFor()
    let w = await windows(); assert.equal(w.length, 2); assert.ok(w.every(x => !x.seen)); assert.ok(w.find(x => x.reader).x >= 1440, JSON.stringify(w)); assert.ok(w.find(x => !x.reader).x < 1440)
    await snap('65-second-window'); await shot('66-note-on-its-own')
    await r.evaluate(() => { document.querySelector('.pages').scrollTop = 0 }); const b = await r.locator('[data-page="1"] .textLayer span').first().boundingBox(); await r.mouse.move(b.x + 1, b.y + b.height / 2); await r.mouse.down(); await r.mouse.move(b.x + b.width - 1, b.y + b.height / 2, { steps: 6 }); await r.mouse.up()
    await r.locator('.picks').getByRole('button', { name: 'Comment' }).click(); await r.locator('.comment.on textarea:focus').waitFor(); await r.keyboard.type('Ask about gonorrhea?'); await r.keyboard.press('Escape')
    const list = p.getByRole('region', { name: 'Highlights and comments' }); await r.waitForTimeout(700); assert.equal((await marks()).length, 1)
    await p.getByRole('textbox', { name: 'Key features', exact: true }).click(); await p.keyboard.press('End'); await p.keyboard.type(' Consider gonorrhea.'); await p.getByText('Saved', { exact: true }).waitFor(); await r.locator('.comment').getByText('Ask about gonorrhea').waitFor(); await btn('Change note').click(); await btn('Use the article’s own page').click(); await list.getByText('Ask about gonorrhea').waitFor()
    await r.evaluate(() => { const b = document.querySelector('.pages'); b.scrollTop = b.scrollHeight }); await r.waitForTimeout(200); await list.getByRole('button', { name: /Ask about gonorrhea/ }).click(); await r.waitForFunction(() => { const e = document.querySelector('.comment.on, .pin'); return e && e.getBoundingClientRect().top > 0 && e.getBoundingClientRect().top < innerHeight })
    await r.locator('.comment').getByRole('button', { name: 'Make card' }).click(); await r.getByRole('dialog').getByRole('button', { name: 'Add card' }).click(); await list.getByRole('button', { name: 'Card made' }).waitFor()
    await btn('Use a separate note').click(); await p.getByRole('dialog').getByRole('button', { name: /^Hot joint/ }).click(); await p.getByRole('textbox', { name: 'Key features' }).getByText('Consider gonorrhea').waitFor(); await btn('Swap screens').click(); await p.waitForTimeout(400); w = await windows(); assert.ok(w.find(x => x.reader).x < 1440 && w.find(x => !x.reader).x >= 1440, JSON.stringify(w)); assert.equal(await full(), true)
    await p.keyboard.press('Escape'); if (await btn('Exit full screen').count()) await p.keyboard.press('Escape'); await p.getByText('The article is open in its own window.').waitFor(); await p.evaluate(() => { location.hash = '#/library' }); await p.locator('.entry-row').first().waitFor(); assert.equal((await windows()).length, 2); await p.evaluate(i => { location.hash = '#/item/' + i }, id); await p.getByText('The article is open in its own window.').waitFor()
    await r.evaluate(() => { const b = document.querySelector('.pages'), e = document.querySelector('[data-page="2"]'); b.scrollTop += e.getBoundingClientRect().top - b.getBoundingClientRect().top + e.clientHeight * 0.4 }); await r.waitForTimeout(400); const there = await place(r)
    await btn('Put back').click(); await p.locator('.pane [data-page="2"] .textLayer span').first().waitFor(); await p.waitForTimeout(300); near(await place(p), there, 0.06, 'place back in the page'); assert.equal((await windows()).length, 1); assert.match((await call('item', script)).value.sections.find(s => s.key === 'key-features').html, /Consider gonorrhea/)
    await screens(1); const again = app.waitForEvent('window'); await btn('Open the article in a second window').click(); const one = await again; await one.locator('.textLayer span').first().waitFor(); assert.equal(await one.evaluate(() => document.documentElement.classList.contains('whole')), false); assert.equal(await full(), false); assert.equal(await one.getByRole('button', { name: 'Swap screens' }).count(), 0)
    await one.getByRole('button', { name: 'Put back' }).click(); await p.locator('.pane .textLayer span').first().waitFor(); await p.getByRole('region', { name: 'Your note' }).waitFor(); await btn('Exit').click(); await btn('Move to trash').click()
  })
  await step('the note on the same topic opens beside its article, and either one can start it', async () => {
    const id = (await call('createItem', 'article', { title: 'Gout in primary care', sections: [{ key: 'fulltext', label: 'Full text', html: '<h3>Treatment</h3><p>Start allopurinol at a low dose and raise it slowly.</p>' }] })).value, gout = (await call('createItem', 'script', { title: 'Gout' })).value
    const mine = p.getByRole('region', { name: 'Your note' }), words = p.getByRole('region', { name: 'Article text' }), title = () => p.getByRole('textbox', { name: 'Title' }).inputValue(), html = async (i, k) => (await call('item', i)).value.sections.find(s => s.key === k)?.html ?? ''
    await p.evaluate(i => { location.hash = '#/item/' + i }, id); await btn('Full screen').click(); await words.getByText('Start allopurinol').waitFor(); await mine.waitFor(); assert.equal(await title(), 'Gout'); assert.equal(await p.getByText('Start allopurinol').count(), 1)
    await mine.getByRole('textbox', { name: 'Management' }).click(); await p.keyboard.type('Start low.'); await p.getByText('Saved', { exact: true }).waitFor(); await shot('67-text-beside'); assert.equal(await html(gout, 'management'), '<p>Start low.</p>')
    const b = await p.locator('.words p').first().boundingBox(); await p.mouse.move(b.x + 2, b.y + 12); await p.mouse.down(); await p.mouse.move(b.x + 200, b.y + 12, { steps: 5 }); await p.mouse.up(); await p.locator('.picks .make').click(); await p.getByRole('dialog').getByText('Gout in primary care').waitFor(); await p.keyboard.press('Escape'); await p.getByRole('dialog').waitFor({ state: 'detached' })
    await mine.getByRole('textbox', { name: 'Management' }).click(); await p.keyboard.type(' Go slow.'); await btn('Change note').click(); const d = p.getByRole('dialog'); await d.getByRole('searchbox').fill('trial diur'); await d.locator('.picklist button').first().waitFor(); await shot('68-change-note'); await p.keyboard.press('Enter'); await d.waitFor({ state: 'detached' }); await p.waitForFunction(() => document.querySelector('.entry .title')?.value.startsWith('Sample trial')); assert.equal(await html(gout, 'management'), '<p>Start low. Go slow.</p>')
    await btn('Change note').click(); await btn('Use the article’s own page').click(); await p.getByText('The article’s own page').waitFor(); await p.getByRole('textbox', { name: 'Notes', exact: true }).click(); await p.keyboard.type('On the article.'); await p.getByText('Saved', { exact: true }).waitFor(); assert.equal(await html(id, 'notes'), '<p>On the article.</p>')
    await btn('Use a separate note').click(); await d.getByRole('button', { name: /^Gout/ }).click(); await mine.waitFor(); assert.equal(await title(), 'Gout'); await btn('Exit full screen').click(); await btn('Full screen').waitFor(); assert.match(await html(id, 'fulltext'), /Start allopurinol/); assert.equal(await full(), false)
    await p.evaluate(i => { location.hash = '#/item/' + i }, gout); await btn('Article beside').waitFor(); await shot('69-from-the-note'); await btn('Full screen').click(); await btn('Exit full screen').waitFor(); await btn('Article beside').click(); await d.getByRole('button', { name: /^Gout in primary care/ }).click(); await words.getByText('Start allopurinol').waitFor(); await mine.getByText('Start low. Go slow.').waitFor(); assert.equal(await full(), true); await btn('Exit full screen').click(); await btn('Full screen').waitFor(); await p.waitForTimeout(200); assert.equal(await full(), false)
    await p.locator('.mine .chip, .beside button').filter({ hasText: 'Gout' }).first().click(); await btn('Side by side').click(); await mine.getByText('Start low. Go slow.').waitFor(); assert.equal(await full(), true); await btn('Exit full screen').click(); await btn('Full screen').waitFor()
    await call('trashItem', gout, true); await btn('Full screen').click(); await p.getByText('This note is in the trash.').waitFor(); await btn('Choose another note').click(); await d.getByRole('button', { name: 'Close' }).click(); await btn('Exit full screen').click(); await p.evaluate(() => { location.hash = '#/library' }); await p.locator('.entry-row').first().waitFor(); await p.evaluate(i => { location.hash = '#/item/' + i }, id); await btn('Full screen').click(); await p.getByRole('heading', { name: 'Choose a note to keep beside this article' }).waitFor(); await btn('Exit full screen').click(); await btn('Move to trash').click()
  })
  await step('highlights and margin comments are kept, and comments become cards', async () => {
    await p.evaluate(() => { location.hash = '#/library' }); await p.locator('.head input[type=file]').setInputFiles(casePath); await p.locator('.textLayer span').nth(1).waitFor()
    const item = +(await p.evaluate(() => location.hash)).match(/\d+/)[0], marks = async () => (await call('marks', item)).value, tools = p.locator('.picks'), pdf = p.locator('.pdf')
    const drag = async (page, n) => { const b = await p.locator(`[data-page="${page}"] .textLayer span`).nth(n).boundingBox(); await p.mouse.move(b.x + 1, b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 }); await p.mouse.move(b.x + b.width - 1, b.y + b.height / 2, { steps: 4 }); await p.mouse.up(); return b }
    const b = await drag(1, 0); await tools.getByRole('button', { name: 'Highlight in green' }).click(); await p.locator('.inks .green').waitFor()
    const [one] = await marks(), ink = await p.locator('.inks .green').boundingBox(); assert.equal(one.color, 'green'); assert.match(one.quote, /^Case Records/); assert.ok(Math.abs(ink.x - b.x) < 4 && Math.abs(ink.y - b.y) < 6 && Math.abs(ink.width - b.width) < 12, JSON.stringify([ink, b]))
    await p.mouse.click(b.x + 40, b.y + b.height / 2); await tools.getByRole('button', { name: 'Highlight in blue' }).click(); await p.locator('.inks .blue').waitFor()
    await drag(1, 1); await tools.getByRole('button', { name: 'Comment' }).click(); await p.locator('.comment.on textarea:focus').waitFor(); await p.keyboard.type('What should be ruled out first?'); await shot('58-comment-beside'); await p.keyboard.press('Escape'); await p.locator('.pin').waitFor()
    await btn('Full screen').click(); await p.getByRole('radio', { name: 'Article' }).click(); await p.locator('.margin:not(.tight) .comment').waitFor(); await p.waitForTimeout(300); const page = await p.locator('[data-page="1"]').boundingBox(), card = await p.locator('.comment').boundingBox(); assert.ok(card.x >= page.x + page.width)
    await p.mouse.click(card.x + 60, page.y + page.height * 0.4); await p.locator('.comment.on textarea:focus').waitFor(); await p.keyboard.type('Septic joint until proven otherwise'); await p.keyboard.press('Escape'); await p.waitForTimeout(500); assert.equal((await marks()).length, 3)
    await p.mouse.click(card.x + 60, page.y + page.height * 0.58); await p.locator('.comment.on textarea:focus').waitFor(); await p.keyboard.press('Escape'); await p.waitForFunction(() => document.querySelectorAll('.comment').length === 2); assert.equal((await marks()).length, 3); await shot('59-margin-comments')
    await pdf.locator('.comment').first().getByRole('button', { name: 'Make card' }).click(); const d = p.getByRole('dialog'); await d.getByText('case.pdf, page 1').waitFor(); assert.match(await d.innerText(), /What should be ruled out first\?/); await shot('60-comment-card'); await d.getByRole('button', { name: 'Add card' }).click(); await pdf.getByRole('button', { name: 'Card made' }).waitFor()
    await p.keyboard.press('Escape'); await btn('Full screen').waitFor(); const list = p.getByRole('region', { name: 'Highlights and comments' }); await list.getByText('Septic joint until proven otherwise').waitFor(); await list.scrollIntoViewIfNeeded(); await shot('61-comment-list')
    await list.getByRole('button', { name: 'Make a card from your comment' }).click(); await d.getByText('Septic joint until proven otherwise').waitFor(); await d.getByRole('button', { name: 'Close' }).click()
    assert.equal((await call('browse', `item:${item}`)).value.total, 1); assert.equal((await call('search', 'proven otherwise')).value[0].ref, item); await call('addMark', { fileId: (await marks())[0].fileId, page: 2, y: 0.2, rects: [], quote: '', color: 'pink', note: 'Which crystals mean gout?' })
    await p.evaluate(() => { location.hash = '#/today' }); await p.locator('.today').waitFor(); await p.evaluate(i => { location.hash = '#/item/' + i }, item); await p.locator('.inks .blue').first().waitFor(); assert.equal(await p.locator('.pin').count(), 3); await btn('Make cards from 2 comments').click(); await d.getByText('New card from comment 1 of 2').waitFor(); await d.getByText('Septic joint until proven otherwise').waitFor(); await d.getByRole('button', { name: 'Skip' }).click(); await d.getByText('New card from comment 2 of 2').waitFor(); await d.getByText('Which crystals mean gout?').waitFor(); await d.getByRole('button', { name: 'Add card' }).click(); await d.waitFor({ state: 'detached' }); await btn('Make a card from your comment').waitFor(); assert.equal((await marks()).filter(m => m.cardId).length, 2)
    await p.locator('.pin').first().click(); await p.locator('.comment.on').getByRole('button', { name: 'Delete comment' }).click(); await p.getByText('The highlight is still there').waitFor(); await p.waitForFunction(() => document.querySelectorAll('.pin').length === 2); await p.getByRole('button', { name: 'Undo' }).click(); await p.waitForFunction(() => document.querySelectorAll('.pin').length === 3)
    await btn('Move to trash').click()
  })
  await step('a case fills in from its PDF and points back to the page', async () => {
    const note = (await call('createItem', 'note', { title: 'Septic arthritis', sections: [{ key: 'notes', label: 'Notes', html: '<p>Synovial fluid white cells above 50,000 suggest septic arthritis. Drainage and antibiotics for a swollen knee.</p>' }] })).value
    for (const t of ['Asthma', 'Migraine', 'Hypothyroidism', 'Psoriasis', 'Glaucoma', 'Hepatitis']) await call('createItem', 'note', { title: t, sections: [{ key: 'notes', label: 'Notes', html: `<p>${t} is seen in the clinic.</p>` }] })
    await p.evaluate(() => { location.hash = '#/library' }); await p.locator('.head input[type=file]').setInputFiles(casePath)
    await p.locator('.kindline', { hasText: 'Case' }).waitFor(); await btn('Fill in').click(); await btn('Send and fill in').click()
    const found = p.getByRole('textbox', { name: 'Exam and data' }); await found.locator('li', { hasText: '82,000' }).waitFor()
    assert.equal(await p.getByText('Gout was the final diagnosis').count(), 0)
    const id = +(await p.evaluate(() => location.hash)).match(/\d+/)[0]
    await found.getByRole('link', { name: 'p. 2' }).click(); await p.locator('[data-page="2"] .lit', { hasText: '82,000' }).waitFor(); await shot('50-filled')
    await p.getByRole('textbox', { name: 'Presentation', exact: true }).click(); await p.keyboard.press('Meta+ArrowDown'); await p.keyboard.type(' My addition.'); await p.getByText('Saved', { exact: true }).waitFor()
    assert.match((await call('item', id)).value.sections.find(s => s.key === 'exam-and-data').html, /82,000/)
    await p.locator('.mine').getByRole('button', { name: 'Septic arthritis' }).click(); await p.locator('.pane .peek', { hasText: 'above 50,000' }).waitFor(); await shot('51-note-beside'); await p.locator('.peek').getByRole('button', { name: 'Close' }).click()
    await call('saveItem', { id, tags: ['to-read'] }); await p.evaluate(i => { location.hash = '#/item/' + i }, note)
    await p.locator('.beside h3', { hasText: 'Related cases' }).waitFor(); await shot('52-related-cases'); await p.locator('.beside').getByRole('button', { name: /case/i }).first().click()
    await p.locator('.beside .peek', { hasText: '82,000' }).waitFor(); assert.equal(await p.getByText('The final diagnosis was septic').count(), 0)
    await p.locator('.peek').getByRole('button', { name: 'Show the differential and diagnosis' }).click(); await p.getByText('The final diagnosis was septic').waitFor()
    await p.locator('.peek').getByRole('button', { name: 'Open' }).click(); await btn('Show them').waitFor(); await shot('53-covered'); await btn('Show them').click(); await p.getByRole('textbox', { name: 'Diagnosis and course' }).waitFor()
    assert.equal(await p.locator('.entry .recap').count(), 0)
    await btn('Mark as read').click(); await btn('Fill in').click(); await btn('Send and fill in').click(); await p.locator('.entry .recap li', { hasText: 'septic arthritis' }).waitFor(); assert.equal(await p.locator('.entry .recap li').count(), 2); await shot('54-in-short')
    await p.locator('.entry .recap').getByRole('link').last().click(); await p.locator('[data-page="3"] .lit').first().waitFor()
    const trial = (await call('createItem', 'article', { title: 'Two diuretics compared: a randomized clinical trial', tags: ['to-read'] })).value, told = (await call('createItem', 'article', { title: 'Heart failure: a review' })).value
    await p.evaluate(() => { location.hash = '#/library?kind=case' }); await p.locator('.bytype', { hasText: 'Case records and case series' }).getByText('case', { exact: true }).waitFor(); await p.getByRole('button', { name: /^Every type/ }).click(); await p.locator('.bytype h3', { hasText: 'Randomized controlled trials' }).waitFor(); await p.locator('.bytype h2', { hasText: 'Review articles' }).waitFor(); await shot('55-by-type'); await call('trashItem', trial, true); await call('trashItem', told, true)
    await p.evaluate(i => { location.hash = '#/item/' + i }, id); await p.getByLabel('Type of paper').selectOption('review'); await p.getByText('Saved', { exact: true }).waitFor(); assert.equal((await call('item', id)).value.study, 'review')
    await btn('Clear').click(); await p.getByText('Some sections are empty').waitFor()
    const left = (await call('item', id)).value.sections.filter(s => s.html).map(s => s.key); assert.deepEqual(left, ['presentation'])
    await call('trashItem', id, true); await call('trashItem', note, true)
  })
  await step('learn a topic with PubMed and keep it', async () => {
    await p.locator('.rail').getByRole('button', { name: 'Learn' }).click(); await shot('40-learn')
    await p.getByLabel('What do you want to learn?').fill('Heart failure congestion'); await p.keyboard.press('Enter')
    await p.locator('.passages').waitFor(); const g = p.locator('.banner'); await g.getByText('Checked against the newest guidelines on heart failure').waitFor(); assert.equal(await g.locator('li').count(), 2); await g.getByText(/Only its short summary/).waitFor(); await g.getByText(/not free to read/).waitFor(); await shot('41-guidelines')
    await p.locator('.passages summary', { hasText: 'High-dose' }).click(); await p.locator('.passages details[open]').getByRole('button', { name: 'Add to library' }).click(); await p.getByText('Article saved to your library').waitFor(); await shot('41-lesson')
    await btn('Save to library').click(); await p.locator('.ProseMirror a', { hasText: 'heart failure' }).first().waitFor(); await p.locator('.ProseMirror h3', { hasText: 'Guideline check' }).waitFor()
  })
  await step('find an article and read it offline', async () => {
    await p.locator('.rail').getByRole('button', { name: 'Library' }).click(); await btn('Find articles').click()
    await p.getByLabel('Search PubMed').fill('diuretics'); await p.keyboard.press('Enter')
    await p.locator('.papers summary', { hasText: 'High-dose' }).click(); await shot('42-papers')
    await p.locator('.papers details[open]').getByRole('button', { name: 'Add to library' }).click(); await p.locator('.toasts').getByText(/Already in your library|full text/).first().waitFor()
    await p.locator('.papers details[open]').getByRole('button', { name: 'Open in library' }).click(); await p.getByText('We gave diuretics').waitFor()
  })
  await step('an outdated card is left out and the guideline sentence is shown', async () => {
    const id = (await call('createItem', 'article', { title: 'Heart failure: Old Advice', source: { year: '2020' }, sections: [{ key: 'notes', label: 'Notes', html: '<p>Loop diuretics relieve congestion in acute heart failure. Check potassium and creatinine every day.</p>' }] })).value; await p.evaluate(i => { location.hash = '#/item/' + i }, id)
    mood.old = true; await btn('Draft cards').click(); await p.getByRole('dialog').getByRole('button', { name: 'Draft cards' }).click(); await p.getByText(/left out because a newer guideline differs/).waitFor(); mood.old = false
    await p.locator('.toasts').getByRole('button', { name: 'Review' }).click(); await p.locator('.leftout summary').click(); await p.locator('.leftout blockquote', { hasText: 'every day during diuresis' }).first().waitFor(); await shot('46-left-out'); await p.emulateMedia({ colorScheme: 'dark' }); await shot('47-left-out-dark'); await p.emulateMedia({ colorScheme: 'light' }); await call('trashItem', id, true)
  })
  await step('an opened article says when a newer guideline exists', async () => {
    const id = (await call('createItem', 'article', { title: 'Heart failure: A Review', source: { year: '2022', journal: 'JAMA' } })).value; await p.evaluate(i => { location.hash = '#/item/' + i }, id)
    const b = p.locator('.entry .banner'); await b.getByText('Newer guidance on heart failure').waitFor(); assert.deepEqual(await b.locator('li b').allInnerTexts(), ['2026 ESC Guidelines for the management of heart failure']); await shot('43-newer-guidance')
    const none = (await call('createItem', 'article', { title: 'Gout: A Review', source: { year: '2024' } })).value; await p.evaluate(i => { location.hash = '#/item/' + i }, none); await p.getByText('No newer guideline on gout was found').waitFor(); assert.equal(await p.locator('.banner').count(), 0); await shot('44-no-newer-guidance')
    await call('trashItem', id, true); await call('trashItem', none, true)
  })
  await step('an article without its PDF says so and points to the journal, and the PDF moves it to the reading list', async () => {
    const id = (await call('createItem', 'article', { title: 'Sample disease of the lung', tags: ['to-read'], source: { doi: '10.1000/lung(1)', journal: 'BMJ', year: '2024', authors: 'Doe J' }, sections: [{ key: 'bottom-line', label: 'Bottom line', html: '<p>Short.</p>' }, { key: 'question', label: 'Question', html: '' }, { key: 'methods', label: 'Methods', html: '' }, { key: 'abstract', label: 'Abstract', html: '<p>This review covers the lung.</p>' }] })).value
    const full = (await call('createItem', 'article', { title: 'Sample disease with its text', tags: ['to-read'], source: { doi: '10.1000/full' }, sections: [{ key: 'fulltext', label: 'Full text', html: '<p>All of it.</p>' }] })).value
    await p.locator('.rail').getByRole('button', { name: 'Reading' }).click(); await p.getByRole('radio', { name: /^To read \(1\)/ }).click(); await p.locator('.entry-row', { hasText: 'with its text' }).waitFor(); assert.equal(await p.locator('.entry-row', { hasText: 'of the lung' }).count(), 0)
    await p.getByRole('radio', { name: /^Need the PDF/ }).click(); const row = p.locator('.entry-row', { hasText: 'of the lung' }); await row.waitFor(); assert.equal(await row.getByRole('link', { name: 'Open at BMJ' }).getAttribute('href'), 'https://doi.org/10.1000/lung(1)'); await shot('60-need-pdf')
    const out = []; app.process().stdout.on('data', d => out.push(String(d))); await row.getByRole('link').click(); for (let i = 0; i < 30 && !out.join('').includes('would open'); i++) await p.waitForTimeout(50); assert.match(out.join(''), /would open https:\/\/doi\.org\/10\.1000\/lung/)
    await row.getByRole('button').first().click(); const b = p.getByRole('complementary', { name: 'Article not attached' }); await b.getByText('Only its abstract is saved here').waitFor(); await p.getByRole('textbox', { name: 'Bottom line' }).waitFor(); assert.equal(await p.getByRole('textbox', { name: 'Methods' }).count(), 0); await shot('61-not-attached'); await p.emulateMedia({ colorScheme: 'dark' }); await shot('62-not-attached-dark'); await p.emulateMedia({ colorScheme: 'light' })
    await p.getByText('2 empty sections hidden').getByRole('button', { name: 'Show them' }).click(); await p.getByRole('textbox', { name: 'Methods' }).waitFor()
    await p.locator('.related input[type=file]').setInputFiles(pdfPath); await p.getByText('PDF attached').waitFor(); assert.equal(await b.count(), 0); await shot('63-attached'); assert.ok(!(await call('items', {})).value.find(i => i.id === id).lacks)
    await p.locator('.rail').getByRole('button', { name: 'Reading' }).click(); await p.getByRole('radio', { name: /^To read \(2\)/ }).click(); await p.locator('.entry-row', { hasText: 'of the lung' }).waitFor(); await shot('64-to-read')
    await call('trashItem', id, true); await call('trashItem', full, true)
  })
  await step('OpenEvidence opens in the app and its answer is checked', async () => {
    await p.locator('.rail').getByRole('button', { name: 'Ask', exact: true }).click(); await p.getByRole('radio', { name: 'OpenEvidence' }).click()
    await p.locator('.oebar', { hasText: '127.0.0.1' }).waitFor()
    const views = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.filter(v => v.webContents?.getURL().includes('/oe')).map(v => ({ on: v.getVisible(), b: v.getBounds(), url: v.webContents.getURL() })))
    const slot = await p.locator('.webslot').boundingBox(), v = (await views())[0]
    assert.ok(v.on && Math.abs(v.b.x - slot.x) < 2 && Math.abs(v.b.width - slot.width) < 2 && v.b.height > 300)
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.find(v => v.webContents?.getURL().includes('/oe')).webContents.executeJavaScript('typeof window.bridge + typeof window.require')), 'undefinedundefined')
    await p.keyboard.press('Meta+k').catch(() => {}); await p.locator('.find').click(); await p.getByRole('dialog').waitFor(); await p.waitForTimeout(80); assert.equal((await views())[0].on, false)
    await p.keyboard.press('Escape'); await p.getByRole('dialog').waitFor({ state: 'detached' }); await p.waitForTimeout(80); assert.equal((await views())[0].on, true)
    await app.evaluate(({ clipboard }, t) => { clipboard.readText = () => t }, ANSWER)
    await p.getByLabel(/What did you ask/).fill('Congestion in heart failure?'); await shot('28-openevidence'); await btn('Use what I copied').click()
    await p.getByRole('heading', { name: '1 addition to your pages' }).waitFor(); await p.getByText('This looks different from your notes').first().waitFor(); await shot('29-suggestions')
    const id = (await call('items', {})).value.find(i => i.title.startsWith('Sample trial')).id, html = async () => (await call('item', id)).value.sections.map(s => s.html).join(''), was = await html()
    await btn('Add to page').first().click(); await p.locator('.toasts').getByRole('button', { name: 'Undo' }).click(); await btn('Add to page').first().waitFor(); assert.equal(await html(), was)
    await btn('Add to page').first().click(); await p.getByText('Added', { exact: true }).waitFor()
    assert.match(await html(), /acetazolamide.*OpenEvidence, .*Asked: Congestion in heart failure\?.*\[2\] Sample Society/s)
    const n = (await call('browse', '')).value.total
    await btn('Add card').first().click(); await p.getByText('Added to your cards').waitFor(); assert.equal((await call('browse', '')).value.total, n + 1)
    await btn('Save the whole answer as a note').click(); await btn('Open the saved note').click(); await p.locator('.ProseMirror strong', { hasText: 'acetazolamide' }).waitFor()
    assert.equal((await views())[0].on, false)
  })
  await step('recommended reading', async () => {
    await p.locator('.rail').getByRole('button', { name: 'Reading' }).click(); await p.getByRole('button', { name: /^Find (more )?articles$/ }).click()
    await p.getByRole('heading', { name: 'Topics in your notes' }).waitFor(); await btn('Find more articles').waitFor(); await p.locator('.papers summary').first().click(); await shot('30-reading')
    await p.locator('.papers details[open]').getByRole('button', { name: 'Save to read' }).click(); await p.locator('.toasts').getByText('Saved under Need the PDF').waitFor()
    await p.getByRole('radio', { name: 'To read', exact: true }).click(); await p.getByText('Articles you can read in full wait here.').waitFor(); await p.getByRole('radio', { name: /^Need the PDF/ }).click(); await p.locator('.entry-row').first().waitFor()
    const x = (await call('items', {})).value.find(i => i.lacks && i.tags.includes('to-read')), it = (await call('item', x.id)).value; await call('saveItem', { id: x.id, sections: [...it.sections, { key: 'fulltext', label: 'Full text', html: '<p>All of it.</p>' }] }); await btn('Today').click(); await p.locator('.rail').getByRole('button', { name: 'Reading' }).click(); await p.getByRole('radio', { name: 'To read (1)' }).click()
    await shot('31-toread'); await btn('Mark as read').click(); await p.getByText('Articles you can read in full wait here.').waitFor(); await p.getByRole('radio', { name: 'Read', exact: true }).click(); await btn('Read again').waitFor()
  })
  await step('second brain: web and pages', async () => {
    await p.locator('.rail').getByRole('button', { name: 'Second brain' }).click(); await p.locator('.webstage canvas').waitFor(); await p.waitForTimeout(400); await shot('43-web')
    await p.getByLabel('Find in the web').fill('sample trial'); await p.locator('.webside').getByRole('button', { name: /Sample trial/ }).first().click()
    await p.locator('.webside h3', { hasText: 'Organ system' }).waitFor(); await shot('44-picked')
    await p.locator('.webside').getByRole('button', { name: 'Cardiovascular' }).click(); await btn('Read page').click()
    await btn('Write this page').click(); await p.locator('.brainpage .answer li').waitFor(); await p.getByText(/Up to date/).waitFor(); await shot('45-page')
  })
  }
  if (process.env.E2E_AFTER) await (await import(process.env.E2E_AFTER)).default({ p, step, shot, btn, call, assert, app, dir })
  await step('home page suggests reading from the three journals', async () => {
    await btn('Today').click(); const known = p.getByRole('region', { name: 'Strengthen what you know' }), gaps = p.getByRole('region', { name: 'Fill in gaps' })
    await gaps.locator('details').nth(2).waitFor(); await known.locator('details').first().waitFor(); assert.equal(await gaps.locator('details').count(), 3)
    for (const t of await p.locator('.recs summary').allInnerTexts()) assert.match(t, /JAMA, 2025, Review article/)
    const first = await gaps.locator('summary b').first().innerText(); await gaps.locator('summary').first().click(); await shot('56-home-open'); await gaps.getByRole('button', { name: 'Not interested' }).first().click()
    await p.waitForFunction(t => ![...document.querySelectorAll('.recs summary b')].some(b => b.textContent === t), first); await gaps.locator('details').nth(2).waitFor()
    const next = await gaps.locator('summary b').first().innerText(); await gaps.locator('summary').first().click(); await gaps.getByRole('button', { name: 'Save to read' }).first().click(); await p.getByText(/^Saved (with its full text|under Need the PDF)/).waitFor()
    assert.ok((await call('items', {})).value.some(i => i.title === next && i.tags.includes('to-read')))
    assert.deepEqual(await p.locator('.today h2').allInnerTexts(), ['Recommended reading', 'Guideline watch', 'Organ systems', 'Recent entries'])
  })
  await step('guideline watch lists new guidelines, what changed and a notice of concern', async () => {
    const w = p.getByRole('region', { name: 'Guideline watch' }); await w.locator('details').nth(1).waitFor(); assert.equal(await w.locator('details').count(), 2)
    assert.match(await w.locator('summary').first().innerText(), /Management of Acute Pancreatitis[\s\S]*New/); const hf = w.locator('details').nth(1); assert.match(await hf.innerText(), /notice of concern/); assert.doesNotMatch(await w.innerText(), /Ovarian|Lupus/)
    await hf.locator('summary').click(); await hf.getByRole('button', { name: 'What changed' }).waitFor(); await hf.getByText('Read the notice before you rely on it').waitFor(); await hf.getByText('Higher doses gave more relief').waitFor(); await shot('57-guideline-watch')
    assert.equal((await p.evaluate(() => window.bridge.ai('watch', []))).value.due, false); assert.match(await w.innerText(), /1 new since/); assert.equal(fake.sent().filter(r => /commandments/.test(r)).length, 1)
  })
  await step('dark mode and today', async () => { await btn('Today').click(); await shot('15-today'); await p.emulateMedia({ colorScheme: 'dark' }); await shot('16-dark') })
  assert.deepEqual(errors, [])
  console.log(part + ' passed')
} finally {
  if (errors.length) console.log('page errors', errors)
  fake.stop()
  await app.close().catch(() => {})
  rmSync(dir, { recursive: true, force: true })
}
