import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { ExternalLink, Maximize2, Minimize2, Minus, Plus } from 'lucide-react'
import type { FileRow } from '../core/types.ts'
import { api, attempt, native } from './api.ts'

pdfjs.GlobalWorkerOptions.workerSrc = worker
const open = (stored: string) => pdfjs.getDocument({ url: '/files/' + stored, cMapUrl: '/pdf/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdf/standard_fonts/', wasmUrl: '/pdf/wasm/' })

export async function readPdf(f: { id: number; stored: string }) {
  const task = open(f.stored)
  try {
    const doc = await task.promise
    let text = ''
    for (let p = 1; p <= doc.numPages; p++) text += (await (await doc.getPage(p)).getTextContent()).items.map(i => 'str' in i ? i.str + (i.hasEOL ? ' ' : '') : '').join('') + '\n'
    const meta = await doc.getMetadata().catch(() => null)
    await api.setFileText(f.id, text.replace(/(\w)- (\w)/g, '$1$2').trim(), doc.numPages)
    return { title: String((meta?.info as { Title?: string } | undefined)?.Title ?? '').trim(), text }
  } finally { task.destroy() }
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '')
function light(layer: HTMLElement, quote: string): HTMLElement | null {
  const spans = [...layer.querySelectorAll<HTMLElement>('span')].filter(s => !s.firstElementChild), at: number[] = []
  let all = ''
  spans.forEach((s, i) => { const t = norm(s.textContent ?? ''); all += t; for (let k = 0; k < t.length; k++) at.push(i) })
  const q = norm(quote), hit = new Set<number>(), size = Math.min(26, q.length)
  for (let i = 0; i + size <= q.length && size > 5; i += Math.min(9, Math.max(1, q.length - size - i))) { const p = all.indexOf(q.slice(i, i + size)); if (p >= 0) for (let k = p; k < p + size; k++) hit.add(at[k]) }
  spans.forEach((s, i) => s.classList.toggle('lit', hit.has(i)))
  return hit.size ? spans[Math.min(...hit)] : null
}
function bring(el: HTMLElement | null | undefined, middle: boolean) { const box = el?.closest<HTMLElement>('.pages'); if (el && box) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - (middle ? box.clientHeight / 2 : 8) }
export interface Spot { page: number; quote: string }

export function PdfView({ file, spot, onQuote, onDraft }: { file: FileRow; spot?: Spot | null; onQuote: (text: string, page: number) => void; onDraft: (text: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [doc, setDoc] = useState<pdfjs.PDFDocumentProxy | null>(null)
  const [error, setError] = useState('')
  const [zooms, setZooms] = useState({ pane: 1, full: 1 }), [full, setFull] = useState(false), [at, setAt] = useState(1)
  const place = useRef({ page: 1, part: 0 }), mode = full ? 'full' : 'pane', zoom = zooms[mode], setZoom = (by: number) => setZooms(z => ({ ...z, [mode]: Math.max(0.5, Math.min(3, z[mode] + by)) }))
  const [width, setWidth] = useState(0)
  const [pick, setPick] = useState<{ x: number; y: number; text: string; page: number } | null>(null)
  useEffect(() => {
    const task = open(file.stored)
    let live = true
    task.promise.then(d => { if (live) setDoc(d) }, () => { if (live) setError('This PDF could not be displayed here.') })
    return () => { live = false; setDoc(null); task.destroy() }
  }, [file.stored])
  useEffect(() => { const ro = new ResizeObserver(() => setWidth(box.current?.clientWidth ?? 0)); ro.observe(box.current!); return () => ro.disconnect() }, [])
  useEffect(() => { if (doc && width && spot) bring(box.current?.querySelector<HTMLElement>(`[data-page="${spot.page}"]`), false) }, [doc, !!width, spot])
  const wide = (full ? Math.min(1000, width - 32) : width - 32) * zoom
  const mark = () => {
    const b = box.current!, top = b.getBoundingClientRect().top + 8, el = [...b.querySelectorAll<HTMLElement>('[data-page]')].find(e => e.getBoundingClientRect().bottom > top)
    if (!el) return
    const q = el.getBoundingClientRect()
    place.current = { page: +el.dataset.page!, part: (top - q.top) / q.height }; setAt(b.scrollTop > 0 && b.scrollTop + b.clientHeight >= b.scrollHeight - 2 ? doc!.numPages : place.current.page)
  }
  useLayoutEffect(() => {
    const b = box.current!, el = b.querySelector<HTMLElement>(`[data-page="${place.current.page}"]`)
    if (el) { const q = el.getBoundingClientRect(); b.scrollTop += q.top + place.current.part * q.height - b.getBoundingClientRect().top - 8 }
    setPick(null)
  }, [wide])
  useEffect(() => {
    if (!full) return
    box.current?.focus({ preventScroll: true })
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.preventDefault(); setFull(false) } }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [full])
  const up = () => setTimeout(() => {
    const s = getSelection(), text = s?.toString().replace(/\s+/g, ' ').trim() ?? ''
    const el = s?.anchorNode?.parentElement?.closest<HTMLElement>('[data-page]')
    if (!text || !el || !box.current?.contains(el)) return setPick(null)
    const r = s!.getRangeAt(0).getBoundingClientRect(), b = box.current.getBoundingClientRect()
    setPick({ x: Math.min(b.width - 230, Math.max(8, r.left - b.left)), y: r.bottom - b.top + box.current.scrollTop + 6, text, page: +el.dataset.page! })
  })
  return (
    <section className={'pdf' + (full ? ' full' : '')} aria-label={file.name}>
      <div className="bar"><span className="grow clip">{file.name}</span>{doc && <span className="quiet">{at} of {doc.numPages}</span>}
        <button className="tool" aria-label="Zoom out" onClick={() => setZoom(-0.15)}><Minus size={15} /></button><button className="tool" aria-label="Zoom in" onClick={() => setZoom(0.15)}><Plus size={15} /></button>
        <button onClick={() => setFull(!full)} title={full ? 'Exit full window (Esc)' : 'Read in full window'}>{full ? <Minimize2 size={14} /> : <Maximize2 size={14} />}{full ? 'Exit full window' : 'Full window'}</button>
        <button className="tool" aria-label="Open in Preview" title="Open in Preview" onClick={() => attempt(native.openFile(file.id))}><ExternalLink size={15} /></button></div>
      <div className="pages" ref={box} tabIndex={-1} onScroll={mark} onMouseUp={up}>
        {error && <p className="empty">{error}</p>}
        {doc && width > 0 && Array.from({ length: doc.numPages }, (_, i) => <Page key={i} doc={doc} n={i + 1} width={wide} spot={spot && (spot.page === i + 1 || spot.page === i) ? spot : null} />)}
        {pick && <button className="primary float" style={{ left: pick.x, top: pick.y }} onMouseDown={e => e.preventDefault()} onClick={() => { onQuote(pick.text, pick.page); setPick(null) }}>Make card</button>}
        {pick && <button className="float" style={{ left: pick.x + 98, top: pick.y }} onMouseDown={e => e.preventDefault()} onClick={() => { onDraft(pick.text); setPick(null) }}>Draft cards</button>}
      </div>
    </section>
  )
}

function Page({ doc, n, width, spot }: { doc: pdfjs.PDFDocumentProxy; n: number; width: number; spot: Spot | null }) {
  const [drawn, setDrawn] = useState(0)
  const el = useRef<HTMLDivElement>(null)
  const [ratio, setRatio] = useState(1.294)
  const [near, setNear] = useState(false)
  useEffect(() => { const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '900px' }); io.observe(el.current!); return () => io.disconnect() }, [])
  useEffect(() => {
    if (!near) return
    let live = true, render: pdfjs.RenderTask | undefined, layer: pdfjs.TextLayer | undefined
    const host = el.current!
    ;(async () => {
      const page = await doc.getPage(n), base = page.getViewport({ scale: 1 })
      if (!live) return
      setRatio(base.height / base.width)
      const scale = width / base.width, view = page.getViewport({ scale }), dpr = Math.min(2, devicePixelRatio || 1)
      const canvas = document.createElement('canvas'), text = document.createElement('div')
      canvas.width = Math.floor(view.width * dpr); canvas.height = Math.floor(view.height * dpr)
      text.className = 'textLayer'
      host.style.setProperty('--total-scale-factor', String(scale)); host.style.setProperty('--scale-factor', String(scale))
      render = page.render({ canvas, viewport: page.getViewport({ scale: scale * dpr }) })
      await render.promise
      if (!live) return
      layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport: view })
      await layer.render()
      if (live) { host.replaceChildren(canvas, text); setDrawn(d => d + 1) }
    })().catch(e => { if (e?.name !== 'RenderingCancelledException' && e?.name !== 'AbortException' && live) console.error(e) })
    return () => { live = false; render?.cancel(); layer?.cancel(); host.replaceChildren() }
  }, [near, width, doc, n])
  useEffect(() => {
    const text = el.current?.querySelector<HTMLElement>('.textLayer')
    if (!text) return
    const first = light(text, spot?.quote ?? '')
    if (first && spot?.page === n) bring(first, true)
  }, [drawn, spot])
  return <div className="page" data-page={n} ref={el} style={{ width, height: width * ratio }} />
}
