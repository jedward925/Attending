import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import * as pdfjs from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { ExternalLink, Layers, MessageSquarePlus, Minus, Plus, Sparkles, Trash2 } from 'lucide-react'
import type { FileRow, Mark, MarkColor } from '../core/types.ts'
import { api, attempt, native, READER, tellOther } from './api.ts'
import { Inks, Margin, markAt, partsOf, removeMark, Swatches, type Hands, type NewMark, type Part } from './marks.tsx'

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
const pen = document.createElement('canvas').getContext('2d')!
export async function placeMarks(stored: string, marks: Mark[]): Promise<Pick<Mark, 'id' | 'page' | 'y' | 'rects'>[]> {
  if (!marks.some(m => m.quote)) return []
  const task = open(stored)
  try {
    const doc = await task.promise, spots: { page: number; item: number; k: number }[] = [], items: { str: string; x: number; y: number; w: number; h: number }[] = []
    let all = ''
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p), v = page.getViewport({ scale: 1 })
      for (const i of (await page.getTextContent()).items) {
        if (!('str' in i) || !i.str.trim()) continue
        const h = Math.hypot(i.transform[2], i.transform[3])
        items.push({ str: i.str, x: i.transform[4] / v.width, y: (v.height - i.transform[5] - h * 0.9) / v.height, w: i.width / v.width, h: h * 1.18 / v.height })
        for (let k = 0; k < i.str.length; k++) { const n = norm(i.str[k]); all += n; for (let j = 0; j < n.length; j++) spots.push({ page: p, item: items.length - 1, k }) }
      }
    }
    return marks.flatMap(m => {
      const q = norm(m.quote), far = (at: number) => Math.abs(spots[at].page + items[spots[at].item].y - m.page - (m.rects[0]?.y ?? m.y)), found: number[] = []
      for (let at = q ? all.indexOf(q) : -1; at >= 0; at = all.indexOf(q, at + 1)) found.push(at)
      if (!found.length) return []
      const at = found.reduce((a, b) => far(b) < far(a) ? b : a), page = spots[at].page, rects: Mark['rects'] = []
      const hit = spots.slice(at, at + q.length).filter(s => s.page === page)
      for (const n of new Set(hit.map(s => s.item))) {
        const i = items[n], ks = hit.filter(s => s.item === n).map(s => s.k), from = Math.min(...ks), to = Math.max(...ks) + 1
        pen.font = '40px Georgia, serif'
        const full = pen.measureText(i.str).width || 1, l = i.x + i.w * pen.measureText(i.str.slice(0, from)).width / full, r = i.x + i.w * pen.measureText(i.str.slice(0, to)).width / full, on = rects.at(-1)
        if (on && Math.abs(on.y - i.y) < i.h * 0.5 && l - on.x - on.w < i.h * 1.2 && l > on.x) on.w = r - on.x
        else rects.push({ x: l, y: i.y, w: r - l, h: i.h })
      }
      return [{ id: m.id, page, y: rects[0].y, rects }]
    })
  } finally { task.destroy() }
}
function bring(el: HTMLElement | null | undefined, middle: boolean) { const box = el?.closest<HTMLElement>('.pages'); if (el && box) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - (middle ? box.clientHeight / 2 : 8) }
export interface Spot { page: number; quote: string }
const memory = { color: 'yellow' as MarkColor }, GUTTER = 268, ROOM = 860
export const places = new Map<number, { page: number; part: number }>(), resume = new Set<number>()

export function PdfView({ file, spot, marks, reload, jump, big, actions, onMark, onQuote, onDraft }: { file: FileRow; big: boolean; actions: ReactNode; spot?: Spot | null; marks: Mark[]; reload: () => void; jump: { id: number } | null; onMark: (m: Mark) => void; onQuote: (text: string, page: number) => void; onDraft: (text: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [doc, setDoc] = useState<pdfjs.PDFDocumentProxy | null>(null)
  const [error, setError] = useState('')
  const [zooms, setZooms] = useState({ pane: 1, full: 1 }), [first] = useState(() => (resume.delete(file.id) && places.get(file.id)) || { page: 1, part: 0 }), [at, setAt] = useState(first.page), post = useRef(0)
  const place = useRef(first), mode = big ? 'full' : 'pane', zoom = zooms[mode], setZoom = (by: number) => setZooms(z => ({ ...z, [mode]: Math.max(0.5, Math.min(3, z[mode] + by)) }))
  const [width, setWidth] = useState(0)
  const [pick, setPick] = useState<{ x: number; y: number; text: string; page: number; parts: Part[]; mark?: number } | null>(null), [active, setActive] = useState(0)
  const picked = pick?.mark ? marks.find(m => m.id === pick.mark) : undefined
  useEffect(() => {
    const task = open(file.stored)
    let live = true
    task.promise.then(d => { if (live) setDoc(d) }, () => { if (live) setError('This PDF could not be displayed here.') })
    return () => { live = false; setDoc(null); task.destroy() }
  }, [file.stored])
  useEffect(() => { const ro = new ResizeObserver(() => setWidth(box.current?.clientWidth ?? 0)); ro.observe(box.current!); return () => ro.disconnect() }, [])
  useEffect(() => { if (doc && width && spot) bring(box.current?.querySelector<HTMLElement>(`[data-page="${spot.page}"]`), false) }, [doc, !!width, spot])
  const roomy = width >= ROOM, space = width - 32 - (roomy ? GUTTER : 0), wide = Math.min(1000, space) * zoom
  const add = async (l: NewMark[], write = false) => {
    const ids = await attempt(async () => { const out: number[] = []; for (const m of l) out.push(await api.addMark(m)); return out })
    if (!ids) return
    getSelection()?.removeAllRanges(); setPick(null); if (write) setActive(ids[0]); reload()
  }
  const fromPick = (color: MarkColor, write = false) => add(pick!.parts.map(p => ({ fileId: file.id, page: p.page, y: p.rects[0].y, rects: p.rects, quote: p.text, color, note: '' })), write)
  const blankAt = (page: number, y: number) => add([{ fileId: file.id, page, y, rects: [], quote: '', color: memory.color, note: '' }], true)
  const here = () => { const b = box.current!.getBoundingClientRect(), mid = b.top + b.height / 3, all = [...box.current!.querySelectorAll<HTMLElement>('[data-page]')], el = all.find(e => e.getBoundingClientRect().bottom > mid) ?? all.at(-1); if (el) { const q = el.getBoundingClientRect(); blankAt(+el.dataset.page!, Math.min(0.97, Math.max(0, (mid - q.top) / q.height))) } }
  useEffect(() => { if (!jump || !doc || !width) return; const m = marks.find(x => x.id === jump.id), el = m && box.current?.querySelector<HTMLElement>(`[data-page="${m.page}"]`), b = box.current; if (!m || !el || !b) return; b.scrollTop += el.getBoundingClientRect().top - b.getBoundingClientRect().top + (m.rects[0]?.y ?? m.y) * el.clientHeight - b.clientHeight / 3; setActive(m.note ? m.id : 0) }, [jump, doc, !!width])
  const mark = () => {
    const b = box.current!, top = b.getBoundingClientRect().top + 8, el = [...b.querySelectorAll<HTMLElement>('[data-page]')].find(e => e.getBoundingClientRect().bottom > top)
    if (!el) return
    const q = el.getBoundingClientRect()
    place.current = { page: +el.dataset.page!, part: (top - q.top) / q.height }; places.set(file.id, place.current); if (READER) { clearTimeout(post.current); post.current = window.setTimeout(() => tellOther({ kind: 'place', file: file.id, ...place.current }), 150) } setAt(b.scrollTop > 0 && b.scrollTop + b.clientHeight >= b.scrollHeight - 2 ? doc!.numPages : place.current.page)
  }
  useLayoutEffect(() => {
    const b = box.current!, el = b.querySelector<HTMLElement>(`[data-page="${place.current.page}"]`)
    if (el && (place.current.page > 1 || place.current.part)) { const q = el.getBoundingClientRect(); b.scrollTop += q.top + place.current.part * q.height - b.getBoundingClientRect().top - 8 }
    setPick(null)
  }, [wide, doc])
  useEffect(() => { if (big) box.current?.focus({ preventScroll: true }) }, [big])
  const up = (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest('.margin, .float')) return; const { clientX, clientY } = e; setTimeout(() => {
    const s = getSelection(), text = s?.toString().replace(/\s+/g, ' ').trim() ?? ''
    const el = s?.anchorNode?.parentElement?.closest<HTMLElement>('[data-page]')
    if (!text) {
      const page = [...box.current?.querySelectorAll<HTMLElement>('[data-page]') ?? []].find(p => { const q = p.getBoundingClientRect(); return clientX >= q.left && clientX <= q.right && clientY >= q.top && clientY <= q.bottom }), q = page?.getBoundingClientRect(), m = page && markAt(marks, +page.dataset.page!, (clientX - q!.left) / q!.width, (clientY - q!.top) / q!.height)
      if (!m) return setPick(null)
      const b = box.current!.getBoundingClientRect()
      if (m.note) setActive(m.id)
      return setPick({ x: Math.min(b.width - 380, Math.max(8, clientX - b.left - 40)), y: clientY - b.top + box.current!.scrollTop + 14, text: m.quote, page: m.page, parts: [], mark: m.id })
    }
    if (!el || !box.current?.contains(el)) return setPick(null)
    const parts = partsOf(s!.getRangeAt(0), box.current), r = s!.getRangeAt(0).getBoundingClientRect(), b = box.current.getBoundingClientRect()
    setPick({ x: Math.max(8, Math.min(b.width - 440, r.left - b.left)), y: r.bottom - b.top + box.current.scrollTop + 6, text: parts.map(x => x.text).join(' ') || text, page: parts[0]?.page ?? +el.dataset.page!, parts })
  }) }
  return (
    <section className="pdf" aria-label={file.name}>
      <div className="bar"><span className="grow clip">{file.name}</span>{doc && <span className="quiet">{at} of {doc.numPages}</span>}
        <button className="tool" aria-label="Add a comment on this page" title="Add a comment on this page" disabled={!doc} onMouseDown={e => e.preventDefault()} onClick={here}><MessageSquarePlus size={15} /></button>
        <button className="tool" aria-label="Zoom out" onClick={() => setZoom(-0.15)}><Minus size={15} /></button><button className="tool" aria-label="Zoom in" onClick={() => setZoom(0.15)}><Plus size={15} /></button>
        {actions}
        <button className="tool" aria-label="Open in Preview" title="Open in Preview" onClick={() => attempt(native.openFile(file.id))}><ExternalLink size={15} /></button></div>
      <div className="pages" ref={box} tabIndex={-1} onScroll={mark} onMouseUp={up}>
        {error && <p className="empty">{error}</p>}
        {doc && width > 0 && Array.from({ length: doc.numPages }, (_, i) => <Page key={i} doc={doc} n={i + 1} width={wide} spot={spot && (spot.page === i + 1 || spot.page === i) ? spot : null} marks={marks.filter(m => m.page === i + 1)} tight={!roomy} onAdd={y => blankAt(i + 1, y)} hands={{ reload, onCard: onMark, active, setActive }} />)}
        {pick && (!pick.mark || picked) && <div className="float picks" role="toolbar" aria-label={picked ? 'This highlight' : 'Selected text'} style={{ left: pick.x, top: pick.y }} onMouseDown={e => e.preventDefault()}>
          {(picked || pick.parts.length > 0) && <><Swatches value={picked?.color} onPick={c => { memory.color = c; if (picked) attempt(async () => { await api.setMark(picked.id, { color: c }); setPick(null); reload() }); else fromPick(c) }} />
            {!picked?.note && <button onClick={() => { if (picked) { setActive(picked.id); setPick(null) } else fromPick(memory.color, true) }}><MessageSquarePlus size={14} />Comment</button>}</>}
          <button className="make" onClick={() => { if (picked) onMark(picked); else onQuote(pick.text, pick.page); setPick(null) }}><Layers size={14} />{picked?.cardId ? 'Card made' : 'Make card'}</button>
          {!picked && <button onClick={() => { onDraft(pick.text); setPick(null) }}><Sparkles size={14} />Draft cards</button>}
          {picked && <button className="icon" aria-label="Remove highlight" title="Remove highlight" onClick={() => { setActive(0); setPick(null); removeMark(picked, reload) }}><Trash2 size={14} /></button>}
        </div>}
      </div>
    </section>
  )
}

function Page({ doc, n, width, spot, marks, tight, onAdd, hands }: { doc: pdfjs.PDFDocumentProxy; n: number; width: number; spot: Spot | null; marks: Mark[]; tight: boolean; onAdd: (y: number) => void; hands: Hands }) {
  const [drawn, setDrawn] = useState(0)
  const el = useRef<HTMLDivElement>(null), ink = useRef<HTMLDivElement>(null)
  const [ratio, setRatio] = useState(1.294)
  const [near, setNear] = useState(false), [size, setSize] = useState(width)
  useEffect(() => { if (size === width) return; const t = setTimeout(() => setSize(width), 120); return () => clearTimeout(t) }, [width, size])
  useEffect(() => { const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '900px' }); io.observe(el.current!); return () => io.disconnect() }, [])
  useEffect(() => {
    if (!near) return ink.current!.replaceChildren()
    let live = true, render: pdfjs.RenderTask | undefined, layer: pdfjs.TextLayer | undefined
    const host = ink.current!
    ;(async () => {
      const page = await doc.getPage(n), base = page.getViewport({ scale: 1 })
      if (!live) return
      setRatio(base.height / base.width)
      const scale = size / base.width, view = page.getViewport({ scale }), dpr = Math.min(2, devicePixelRatio || 1)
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
    return () => { live = false; render?.cancel(); layer?.cancel() }
  }, [near, size, doc, n])
  useEffect(() => {
    const text = el.current?.querySelector<HTMLElement>('.textLayer')
    if (!text) return
    const first = light(text, spot?.quote ?? '')
    if (first && spot?.page === n) bring(first, true)
  }, [drawn, spot])
  return <div className="sheet" style={{ width: width + (tight ? 0 : GUTTER) }}><div className="page" data-page={n} ref={el} style={{ width, height: width * ratio }}><div className="ink" ref={ink} /><Inks marks={marks} active={hands.active} /></div><Margin marks={marks} tight={tight} height={width * ratio} onAdd={onAdd} {...hands} /></div>
}
