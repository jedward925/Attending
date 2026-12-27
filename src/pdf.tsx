import { useEffect, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { ExternalLink, Minus, Plus } from 'lucide-react'
import type { FileRow } from '../core/types.ts'
import { api, attempt, native } from './api.ts'
import { plural } from './ui.tsx'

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

export function PdfView({ file, onQuote, onDraft }: { file: FileRow; onQuote: (text: string, page: number) => void; onDraft: (text: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [doc, setDoc] = useState<pdfjs.PDFDocumentProxy | null>(null)
  const [error, setError] = useState('')
  const [zoom, setZoom] = useState(1)
  const [width, setWidth] = useState(0)
  const [pick, setPick] = useState<{ x: number; y: number; text: string; page: number } | null>(null)
  useEffect(() => {
    const task = open(file.stored)
    let live = true
    task.promise.then(d => { if (live) setDoc(d) }, () => { if (live) setError('This PDF could not be displayed here.') })
    return () => { live = false; setDoc(null); task.destroy() }
  }, [file.stored])
  useEffect(() => { const ro = new ResizeObserver(() => setWidth(box.current?.clientWidth ?? 0)); ro.observe(box.current!); return () => ro.disconnect() }, [])
  const up = () => setTimeout(() => {
    const s = getSelection(), text = s?.toString().replace(/\s+/g, ' ').trim() ?? ''
    const el = s?.anchorNode?.parentElement?.closest<HTMLElement>('[data-page]')
    if (!text || !el || !box.current?.contains(el)) return setPick(null)
    const r = s!.getRangeAt(0).getBoundingClientRect(), b = box.current.getBoundingClientRect()
    setPick({ x: Math.min(b.width - 230, Math.max(8, r.left - b.left)), y: r.bottom - b.top + box.current.scrollTop + 6, text, page: +el.dataset.page! })
  })
  return (
    <section className="pdf" aria-label={file.name}>
      <div className="bar"><span className="grow clip">{file.name}</span>{doc && <span className="quiet">{plural(doc.numPages, 'page')}</span>}
        <button className="tool" aria-label="Zoom out" onClick={() => setZoom(z => Math.max(0.5, z - 0.15))}><Minus size={15} /></button><button className="tool" aria-label="Zoom in" onClick={() => setZoom(z => Math.min(3, z + 0.15))}><Plus size={15} /></button>
        <button className="tool" aria-label="Open in Preview" title="Open in Preview" onClick={() => attempt(native.openFile(file.id))}><ExternalLink size={15} /></button></div>
      <div className="pages" ref={box} onMouseUp={up}>
        {error && <p className="empty">{error}</p>}
        {doc && width > 0 && Array.from({ length: doc.numPages }, (_, i) => <Page key={i} doc={doc} n={i + 1} width={(width - 32) * zoom} />)}
        {pick && <button className="primary float" style={{ left: pick.x, top: pick.y }} onMouseDown={e => e.preventDefault()} onClick={() => { onQuote(pick.text, pick.page); setPick(null) }}>Make card</button>}
        {pick && <button className="float" style={{ left: pick.x + 98, top: pick.y }} onMouseDown={e => e.preventDefault()} onClick={() => { onDraft(pick.text); setPick(null) }}>Draft cards</button>}
      </div>
    </section>
  )
}

function Page({ doc, n, width }: { doc: pdfjs.PDFDocumentProxy; n: number; width: number }) {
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
      if (live) host.replaceChildren(canvas, text)
    })().catch(e => { if (e?.name !== 'RenderingCancelledException' && e?.name !== 'AbortException' && live) console.error(e) })
    return () => { live = false; render?.cancel(); layer?.cancel(); host.replaceChildren() }
  }, [near, width, doc, n])
  return <div className="page" data-page={n} ref={el} style={{ width, height: width * ratio }} />
}
