import { useEffect } from 'react'
import { ai, api, attempt, go, native, refresh, toast, useData } from './api.ts'
import { hear } from './ai.tsx'
import { readPdf } from './pdf.tsx'
import { fillingAll, startFill } from './beside.tsx'
import { madeOf } from '../core/page.ts'
import { makePagePdf } from './webpage.tsx'

let busy = false, again = false
export async function finishClips() {
  if (busy) { again = true; return }
  busy = true
  try {
    do {
      again = false
      for (const id of await api.clipped()) {
        const page = await api.item(id)
        if (page.source.study === 'web') {
          if (!madeOf(page, page.files).file && !await attempt(makePagePdf(id))) continue
          await ai.enrich(id, '')
          refresh()
          const s = await ai.status()
          if (s.ready && s.provider === 'local' && !fillingAll.get().job) startFill(id)
          continue
        }
        const it = page, file = it.files.find(f => !f.pages)
        const r = file ? await readPdf(file).catch(() => null) : null
        const right = !file || !r || await api.keepsPdf(id, file.id)
        if (!right) toast('That PDF was a different document, so only the details were saved. Open the article’s PDF in Chrome and click the button there.')
        const to = right && file && !it.source.doi && !it.source.pmid ? await api.settle(id) : id
        if (to !== id) {
          if (location.hash.startsWith(`#/item/${id}`)) go('item/' + to)
          refresh(); toast('PDF added to the article you already had', { label: 'Open', run: () => go('item/' + to) })
          const s = await ai.status()
          if (s.ready && s.provider === 'local' && !fillingAll.get().job) startFill(to)
          continue
        }
        await ai.enrich(id, right ? r?.title ?? '' : '').catch(() => null)
        refresh()
        const s = await ai.status()
        if (s.ready && s.provider === 'local' && !fillingAll.get().job) startFill(id)
      }
    } while (again)
  } catch {} finally { busy = false }
}
hear(e => {
  if (e.kind !== 'clipped') return
  refresh()
  if (e.lacks) toast('Chrome could not get that PDF. Open the PDF itself in Chrome and click the button there.', { label: 'Open', run: () => go('item/' + e.item) })
  if (e.status !== 'have') { toast(e.web ? 'Webpage saved from Chrome' : e.status === 'added' ? 'PDF added from Chrome' : 'Article saved from Chrome', { label: 'Open', run: () => go('item/' + e.item) }); finishClips() }
})

export function FromChrome() {
  const [s, reload] = useData(() => native.chromeState(), [])
  useEffect(() => { if (!s?.on || s.seen) return; const t = setInterval(reload, 1500); return () => clearInterval(t) }, [s])
  if (!s) return null
  const setUp = async () => { if (await attempt(native.chromeSetUp())) reload() }
  return <>
    <h2>Save from Chrome</h2>
    <div className="opt"><span>{s.on && s.seen ? 'Connected to Chrome' : 'Attending button for Google Chrome'}<small>Click it on an article to save the article and its PDF here. On any other webpage or blog, it saves the text and pictures as a PDF you can edit. It only looks at a page when you click it.</small></span>
      <span className="row">{s.on ? <><button onClick={async () => { await attempt(native.chromeRemove()); reload() }}>Disconnect</button><button onClick={() => attempt(native.chromeShow())}>Show folder</button></> : <button className="primary" disabled={!s.can} onClick={setUp}>Set up</button>}</span></div>
    {s.on && !s.seen && <div className="notice"><p>Finish these steps in Chrome, once:</p><ol className="steps">
      <li>In a new Chrome tab, go to <b>chrome://extensions</b></li>
      <li>Turn on <b>Developer mode</b>, at the top right.</li>
      <li>Drag the folder <b>Attending for Chrome</b> from the Finder window onto that page.</li>
      <li>Click the puzzle piece beside the address bar, then the pin next to <b>Save to Attending</b>.</li></ol><p className="quiet small">This page says Connected to Chrome when it works.</p></div>}
  </>
}
