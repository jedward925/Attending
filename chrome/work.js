import { grab, look, words } from './page.js'

const HOST = 'io.github.jedward925.attending', MOST = 40 * 1048576
const SETUP = { state: 'Not connected yet', more: 'Open Attending, go to Settings, and choose Set up under Save from Chrome.' }
const tell = m => chrome.runtime.sendNativeMessage(HOST, m)
const failed = e => /not found|forbidden/i.test(e.message) ? SETUP : { state: 'Not saved', more: 'Attending did not answer. Try again.' }
const run = async (tab, func, args = []) => { try { return (await chrome.scripting.executeScript({ target: { tabId: tab }, func, args }))[0]?.result } catch { return undefined } }

async function save(tab, url) {
  if (!/^https?:/.test(url ?? '')) return { state: 'Nothing to save here', more: /^file:/.test(url ?? '') ? 'This PDF is already on your Mac. Drag it into the Attending library instead.' : 'Open an article first, then click again.' }
  const bare = { isPdf: true, pdfs: [], doi: '', pmid: '', url: url.split('#')[0], known: false, title: '', authors: '', journal: '', year: '', abstract: '' }
  const seen = await run(tab, look) ?? { ...bare, doi: decodeURIComponent(new URL(url).pathname).match(/10\.\d{4,9}\/[^\s"<>?#&]+/)?.[0] ?? '' }
  const { isPdf, pdfs, known, blocked, ...meta } = seen
  if (blocked) return { state: 'The article is not showing yet', more: 'The site is still checking your browser, or the page did not load. Wait until you can read the article, then click again.' }
  if (!known && !isPdf) {
    const ready = await chrome.scripting.executeScript({ target: { tabId: tab }, files: ['readability.js'] }).catch(() => null), read = ready && await run(tab, words)
    if (read?.size >= 250) {
      const { size, ...page } = read
      let r
      try { r = await tell({ type: 'clip', ...page, title: meta.title || page.title, url: meta.url }) } catch (e) { return failed(e) }
      const title = r.title || meta.title || page.title
      if (r.status === 'saved') return { state: 'Saved to read', title, more: `The text of this page is in your library, and Attending is making its PDF.${pdfs.length ? ' This page also links to a PDF. To save that, open it and click again.' : ''}` }
      if (r.status === 'have') return { state: 'Already in your library', title, more: '' }
      if (r.status === 'waiting') return { state: 'Saved', title, more: 'It will be in your library, with its PDF, the next time you open Attending.' }
      return { state: 'Not saved', title, more: r.error || 'Attending could not save this page.' }
    }
  }
  let pdf = '', big = false
  for (const u of isPdf ? [url] : pdfs) {
    const got = (new URL(u).origin === new URL(url).origin && await run(tab, grab, [u, MOST])) || await grab(u, MOST)
    if (got === 'big') { big = true; continue }
    if (got) { pdf = got; break }
  }
  if (!pdf && (!known || isPdf)) return isPdf ? { state: 'Not saved', more: big ? 'This PDF is too large to send from Chrome. Download it, then drag it into the library.' : 'Chrome could not read this PDF. Download it, then drag it into the library.' } : { state: 'There is not enough to read here', more: 'Open the page of the article or post itself, then click again.' }
  let r
  try { r = await tell({ type: 'clip', ...meta, pdf }) } catch (e) { return failed(e) }
  const title = r.title || meta.title || undefined, miss = big ? 'Its PDF is too large to send from Chrome.' : 'The site did not hand over the PDF. If you can open it, click again on the PDF page to add it.'
  if (r.status === 'saved') return { state: 'Saved to read', title, more: pdf ? 'With its PDF.' : `With its details${meta.abstract ? ' and abstract' : ''} only. ${miss}` }
  if (r.status === 'added') return { state: 'PDF added', title, more: 'You already had this article, so its PDF was added to it.' }
  if (r.status === 'have' && r.lacks) return { state: 'PDF not added', title, more: `This article is in your library without its PDF. ${miss}` }
  if (r.status === 'have') return { state: 'Already in your library', title, more: '' }
  if (r.status === 'waiting') return { state: 'Saved', title, more: `It will be in your library the next time you open Attending.${pdf ? '' : ' ' + miss}` }
  return { state: 'Not saved', title, more: r.error || 'Attending could not save this article.' }
}

chrome.runtime.onMessage.addListener((m, from, answer) => {
  if (from.id !== chrome.runtime.id || !('save' in m)) return
  chrome.action.setBadgeText({ text: '…', tabId: m.save }).catch(() => {})
  save(m.save, m.url).catch(() => ({ state: 'Not saved', more: 'Something went wrong. Try again.' })).then(r => {
    const good = /^(Saved|PDF added|Already)/.test(r.state)
    chrome.action.setBadgeBackgroundColor({ color: good ? '#2b625b' : '#a33b2e' }).catch(() => {}); chrome.action.setBadgeText({ text: good ? '✓' : '!', tabId: m.save }).catch(() => {})
    answer(r)
  })
  return true
})
chrome.runtime.onInstalled.addListener(() => { tell({ type: 'hello' }).catch(() => {}) })
