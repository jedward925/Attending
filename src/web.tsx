import { useEffect, useMemo, useRef, useState } from 'react'
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force'
import { Maximize2, Minus, Plus, X } from 'lucide-react'
import type { GraphEdge, GraphNode } from '../core/graph.ts'
import { kindOf } from '../core/taxonomy.ts'
import { api, go, useData } from './api.ts'
import { KindIcon, plural, SystemIcon } from './ui.tsx'
import type { NoteDraft } from './noteform.tsx'

type Dot = GraphNode & SimulationNodeDatum & { deg: number }
type Line = SimulationLinkDatum<Dot> & Omit<GraphEdge, 'a' | 'b'> & { source: Dot; target: Dot }
const places = new Map<string, { x: number; y: number }>()
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const size = (d: Dot) => d.kind === 'system' ? 13 + Math.min(9, Math.sqrt(d.deg)) : d.kind === 'entry' ? 6.5 + Math.min(6, Math.sqrt(d.deg)) : 4.2
const SIDE = 320
const LEGEND = [['system', 'Organ system'], ['entry', 'Library entry'], ['card', 'Card'], ['slip', 'Card you may be forgetting']] as const

export function Web({ onCard }: { onCard: (d: NoteDraft) => void }) {
  const [g] = useData(() => api.graph(), [])
  const [cards, setCards] = useState(false), [shared, setShared] = useState(true), [all, setAll] = useState(false), [system, setSystem] = useState(''), [find, setFind] = useState('')
  const [pick, setPick] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null), legend = useRef<HTMLDivElement>(null)
  const view = useRef({ x: 0, y: 0, k: 1, placed: false }), hover = useRef(''), draw = useRef(() => {}), sim = useRef<Simulation<Dot, undefined>>(null)
  const shape = useMemo(() => {
    if (!g) return null
    const keep = new Set(g.nodes.filter(n => (cards || n.kind !== 'card') && (!system || n.systems.includes(system))).map(n => n.id))
    const edges = g.edges.filter(e => keep.has(e.a) && keep.has(e.b) && (shared || e.kind !== 'shared'))
    const deg = new Map<string, number>()
    for (const e of edges) for (const x of [e.a, e.b]) deg.set(x, (deg.get(x) ?? 0) + 1)
    const nodes: Dot[] = g.nodes.filter(n => keep.has(n.id)).map(n => ({ ...n, deg: deg.get(n.id) ?? 0, ...places.get(n.id) }))
    const at = new Map(nodes.map(n => [n.id, n]))
    return { nodes, at, lines: edges.map(e => ({ kind: e.kind, why: e.why, source: at.get(e.a)!, target: at.get(e.b)! })) as Line[] }
  }, [g, cards, shared, system])
  const near = useMemo(() => { const m = new Map<string, { d: Dot; why: string; kind: string }[]>(); for (const l of shape?.lines ?? []) for (const [a, b] of [[l.source, l.target], [l.target, l.source]]) m.set(a.id, [...(m.get(a.id) ?? []), { d: b, why: l.why, kind: l.kind }]); return m }, [shape])
  const hits = useMemo(() => { const t = find.trim().toLowerCase(); return t && shape ? new Set(shape.nodes.filter(n => n.label.toLowerCase().includes(t)).map(n => n.id)) : null }, [find, shape])

  const spot = (only: Set<string> | undefined, most: number, side: boolean) => {
    const c = canvas.current, some = shape?.nodes.filter(n => !only || only.has(n.id)) ?? []
    if (!c || !some.length) return null
    const xs = some.map(n => n.x ?? 0), ys = some.map(n => n.y ?? 0), l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys), W = Math.max(200, c.clientWidth - (side ? SIDE : 0)), H = c.clientHeight - 40
    const k = Math.min(most, (W - 170) / Math.max(1, r - l), (H - 90) / Math.max(1, b - t))
    return { k, x: W / 2 - k * (l + r) / 2, y: H / 2 - k * (t + b) / 2 }
  }
  const glide = useRef(0)
  const move = (to: { k: number; x: number; y: number }, slow: boolean) => {
    cancelAnimationFrame(glide.current)
    const v = view.current, from = { ...v }, began = performance.now()
    v.placed = true
    const step = (now: number) => { const p = slow ? Math.min(1, Math.max(0, now - began) / 320) : 1, e = 1 - (1 - p) ** 3; for (const a of ['k', 'x', 'y'] as const) v[a] = from[a] + (to[a] - from[a]) * e; draw.current(); if (p < 1) glide.current = requestAnimationFrame(step) }
    step(began)
  }
  const fit = (only?: Set<string>) => { const s = spot(only, 2, !!pick || !!only); if (s) move(s, false) }
  useEffect(() => () => cancelAnimationFrame(glide.current), [])
  const back = useRef<{ from: { k: number; x: number; y: number }; to: { k: number; x: number; y: number } } | null>(null)
  useEffect(() => {
    const v = view.current, b = back.current, same = b && Math.abs(v.k - b.to.k) < 0.001 && Math.hypot(v.x - b.to.x, v.y - b.to.y) < 1
    if (!pick) { if (b && same) move(b.from, !still()); back.current = null; return }
    const to = spot(new Set([pick, ...(near.get(pick) ?? []).map(n => n.d.id)]), 1.7, true)
    if (to) { back.current = { from: b ? b.from : { k: v.k, x: v.x, y: v.y }, to }; move(to, !still()) }
  }, [pick])

  useEffect(() => {
    const c = canvas.current
    if (!shape || !c) return
    const s = forceSimulation(shape.nodes).force('link', forceLink<Dot, Line>(shape.lines).id(d => d.id).distance(l => l.kind === 'system' ? 74 : l.kind === 'source' ? 34 : 52).strength(l => l.kind === 'system' ? 0.32 / Math.sqrt(l.source.systems.length || 1) : l.kind === 'shared' ? 0.12 : 0.5))
      .force('push', forceManyBody<Dot>().strength(d => d.kind === 'system' ? -900 : d.kind === 'entry' ? -140 : -58).distanceMax(520)).force('x', forceX(0).strength(0.045)).force('y', forceY(0).strength(0.06)).force('bump', forceCollide<Dot>(d => d.kind === 'system' ? size(d) + 26 : d.kind === 'entry' ? size(d) + 7 : size(d) + 3)).stop()
    sim.current = s
    const fresh = shape.nodes.some(n => !places.has(n.id))
    s.tick(fresh ? Math.min(260, Math.ceil(26000 / (shape.nodes.length + 40))) : 20)
    const save = () => { for (const n of shape.nodes) places.set(n.id, { x: n.x!, y: n.y! }) }
    save()
    s.on('tick', () => { save(); draw.current() })
    fit()
    if (!still()) s.alpha(0.12).restart()
    return () => { s.on('tick', null); s.stop() }
  }, [shape])
  useEffect(() => { const c = canvas.current; if (!c) return; const ro = new ResizeObserver(() => { const r = Math.min(2, devicePixelRatio || 1); c.width = c.clientWidth * r; c.height = c.clientHeight * r; if (view.current.placed) draw.current(); else fit() }); ro.observe(c); return () => ro.disconnect() }, [!!shape])

  useEffect(() => {
    draw.current = () => {
      const c = canvas.current, x = c?.getContext('2d')
      if (!c || !x || !shape || !legend.current) return
      const r = Math.min(2, devicePixelRatio || 1), v = view.current, focus = pick, over = hover.current
      const css = getComputedStyle(c), ink = css.color, back = css.backgroundColor, tone = Object.fromEntries([...legend.current.querySelectorAll<HTMLElement>('[data-tone]')].map(e => [e.dataset.tone!, getComputedStyle(e).backgroundColor]))
      const lit = focus ? new Set([focus, ...(near.get(focus) ?? []).map(n => n.d.id)]) : hits
      x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, c.clientWidth, c.clientHeight); x.translate(v.x, v.y); x.scale(v.k, v.k)
      for (const l of shape.lines) {
        const on = focus ? l.source.id === focus || l.target.id === focus : false
        if (!on && !all) continue
        x.globalAlpha = on ? 0.95 : lit ? 0.07 : l.kind === 'system' ? 0.2 : 0.5
        x.strokeStyle = on || l.kind === 'link' || l.kind === 'source' ? tone.system : ink; x.lineWidth = (on ? 1.9 : l.kind === 'system' ? 0.8 : 1.2) / Math.sqrt(v.k)
        x.setLineDash(l.kind === 'shared' ? [4, 3] : [])
        x.beginPath(); x.moveTo(l.source.x!, l.source.y!); x.lineTo(l.target.x!, l.target.y!); x.stroke()
      }
      x.setLineDash([])
      for (const n of shape.nodes) {
        x.globalAlpha = !lit || lit.has(n.id) || n.id === over ? 1 : 0.13
        x.fillStyle = n.kind === 'card' && n.slipping ? tone.slip : tone[n.kind]
        x.beginPath(); x.arc(n.x!, n.y!, size(n), 0, 7); x.fill()
        x.lineWidth = 1.5 / v.k; x.strokeStyle = back; x.stroke()
        if (n.id === pick || n.id === over) { x.lineWidth = 2.5 / v.k; x.strokeStyle = ink; x.beginPath(); x.arc(n.x!, n.y!, size(n) + 3.5 / v.k, 0, 7); x.stroke() }
      }
      const boxes: [number, number, number, number][] = [], dots = shape.nodes.filter(n => !lit || lit.has(n.id)).map(n => ({ id: n.id, box: [n.x! - size(n), n.y! - size(n), n.x! + size(n), n.y! + size(n)] }))
      const say = (n: Dot, must: boolean) => {
        const px = n.kind === 'system' ? 13 : 12, t = n.label.length > 44 ? n.label.slice(0, 42) + '…' : n.label
        x.font = `${n.kind === 'system' ? 600 : 400} ${px / v.k}px -apple-system, sans-serif`
        const w = x.measureText(t).width, r = size(n), h = px / v.k, gap = 5 / v.k
        const spots = [[n.x! - w / 2, n.y! + r + h + 2 / v.k], [n.x! - w / 2, n.y! - r - gap], [n.x! + r + gap, n.y! + h / 3], [n.x! - r - gap - w, n.y! + h / 3]]
        const boxAt = ([X, Y]: number[]): [number, number, number, number] => [X, Y - h, X + w, Y + 3 / v.k]
        const free = (s: number[]) => { const a = boxAt(s), hits = (b: number[]) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]; return v.x + v.k * a[0] > 6 && v.x + v.k * a[2] < c.clientWidth - (pick ? SIDE : 0) - 6 && !boxes.some(hits) && !dots.some(d => d.id !== n.id && hits(d.box)) }
        const found = spots.find(free) ?? (must ? spots[0] : null)
        if (!found) return
        const [X, Y] = found
        boxes.push(boxAt(found)); x.globalAlpha = 1
        x.lineWidth = 4 / v.k; x.lineJoin = 'round'; x.strokeStyle = back; x.strokeText(t, X, Y); x.fillStyle = ink; x.fillText(t, X, Y)
      }
      const order = [...shape.nodes].sort((a, b) => +(b.id === over) - +(a.id === over) || +(b.id === focus) - +(a.id === focus) || +(b.kind === 'system') - +(a.kind === 'system') || +(b.kind === 'entry') - +(a.kind === 'entry') || b.deg - a.deg)
      for (const n of order) if (n.id === focus || n.id === over || (n.kind === 'system' && (!lit || lit.has(n.id)))) say(n, true); else if (lit ? lit.has(n.id) : n.kind === 'entry' ? v.k > 0.45 : v.k > 1.5) say(n, false)
      x.globalAlpha = 1
    }
    draw.current()
  })
  useEffect(() => { const m = matchMedia('(prefers-color-scheme: dark)'), f = () => requestAnimationFrame(() => draw.current()); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])

  const zoom = (f: number, cx = canvas.current!.clientWidth / 2, cy = canvas.current!.clientHeight / 2) => { const v = view.current, k = Math.min(5, Math.max(0.12, v.k * f)); v.x = cx - (cx - v.x) * k / v.k; v.y = cy - (cy - v.y) * k / v.k; v.k = k; draw.current() }
  useEffect(() => { const c = canvas.current; if (!c) return; const f = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.011 : 0.0022)), e.offsetX, e.offsetY) }; c.addEventListener('wheel', f, { passive: false }); return () => c.removeEventListener('wheel', f) }, [!!shape])
  const hit = (e: { nativeEvent: { offsetX: number; offsetY: number } }) => { const v = view.current, X = (e.nativeEvent.offsetX - v.x) / v.k, Y = (e.nativeEvent.offsetY - v.y) / v.k; let best: Dot | undefined, d = Infinity; for (const n of shape?.nodes ?? []) { const q = Math.hypot(n.x! - X, n.y! - Y) - size(n); if (q < d && q < 5 / v.k) { d = q; best = n } } return best }
  const grab = useRef<{ dot?: Dot; x: number; y: number; moved: boolean } | null>(null)
  const open = (n: Dot) => n.kind === 'entry' ? go('item/' + n.ref) : n.kind === 'card' ? onCard({ id: n.ref }) : go('brain/' + n.systems[0])
  const last = useRef({ id: '', at: 0 })
  const choose = (id: string) => { setPick(id); hover.current = '' }
  if (!g || !shape) return null
  if (!g.nodes.length) return <p className="empty">Your web grows here as you save entries and cards.</p>
  const chosen = shape.at.get(pick), links = near.get(pick) ?? []
  const GROUPS: [string, string][] = [['link', 'Linked'], ['source', chosen?.kind === 'entry' ? 'Cards from this' : 'Made from'], ['shared', 'Shares an idea'], ['system', chosen?.kind === 'system' ? 'In this system' : 'Organ system']]
  return (
    <div className="web">
      <div className="webtools"><input type="search" aria-label="Find in the web" placeholder="Find in the web" value={find} onChange={e => { setFind(e.target.value); setPick('') }} onKeyDown={e => { if (e.key === 'Enter' && hits?.size) { fit(hits); if (hits.size === 1) choose([...hits][0]) } }} />
        <select aria-label="Organ system" value={system} onChange={e => { setSystem(e.target.value); setPick('') }}><option value="">All organ systems</option>{g.nodes.filter(n => n.kind === 'system').map(n => <option key={n.id} value={n.systems[0]}>{n.label}</option>)}</select>
        <label className="inline"><input type="checkbox" checked={cards} onChange={e => setCards(e.target.checked)} />Cards</label><label className="inline"><input type="checkbox" checked={shared} onChange={e => setShared(e.target.checked)} />Shared ideas</label><label className="inline"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />All lines</label>
        <span className="quiet small grow right">{hits ? plural(hits.size, 'match', 'matches') : `${plural(shape.nodes.length, 'item')}, ${plural(shape.lines.length, 'connection')}`}</span></div>
      <div className="webstage">
        <canvas ref={canvas} role="img" aria-label={`Web of ${shape.nodes.length} items and ${shape.lines.length} connections. Use the find box to list and open them.`}
          onPointerDown={e => { const dot = hit(e); grab.current = { dot, x: e.clientX, y: e.clientY, moved: false }; e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={e => {
            const h = grab.current, v = view.current
            if (!h) { const n = hit(e)?.id ?? ''; if (n !== hover.current) { hover.current = n; e.currentTarget.style.cursor = n ? 'pointer' : 'grab'; draw.current() } return }
            const dx = e.clientX - h.x, dy = e.clientY - h.y
            if (!h.moved && Math.hypot(dx, dy) < 4) return
            h.moved = true; h.x = e.clientX; h.y = e.clientY
            if (h.dot) { h.dot.fx = (e.nativeEvent.offsetX - v.x) / v.k; h.dot.fy = (e.nativeEvent.offsetY - v.y) / v.k; h.dot.x = h.dot.fx; h.dot.y = h.dot.fy; if (still()) draw.current(); else sim.current?.alphaTarget(0.18).restart() } else { v.x += dx; v.y += dy; draw.current() }
          }}
          onPointerUp={() => { const h = grab.current; grab.current = null; if (h?.dot) { h.dot.fx = h.dot.fy = null; sim.current?.alphaTarget(0) } if (!h || h.moved) return; const l = last.current, now = performance.now(), twice = l.id && now - l.at < 400 ? shape.at.get(l.id) : undefined; if (twice) { last.current = { id: '', at: 0 }; return open(twice) } last.current = { id: h.dot?.id ?? '', at: now }; choose(h.dot?.id ?? '') }}
          onPointerLeave={() => { if (hover.current && !grab.current) { hover.current = ''; draw.current() } }} />
        <div className="weblegend" ref={legend}>{LEGEND.map(([k, n]) => <span key={k} hidden={!cards && (k === 'card' || k === 'slip')}><i data-tone={k} />{n}</span>)}{pick || all ? <span><svg width="22" height="6" aria-hidden><path d="M0 3h22" stroke="currentColor" strokeDasharray="4 3" strokeWidth="1.5" /></svg>Shared idea</span> : <span>Click a dot to see its connections</span>}</div>
        <div className="webzoom"><button className="icon" aria-label="Zoom in" onClick={() => zoom(1.35)}><Plus size={16} /></button><button className="icon" aria-label="Zoom out" onClick={() => zoom(1 / 1.35)}><Minus size={16} /></button><button className="icon" aria-label="Fit everything" title="Fit everything" onClick={() => fit()}><Maximize2 size={15} /></button></div>
        {(chosen || (hits && hits.size > 0)) && <aside className="webside" aria-label="Details">{chosen ? <>
          <div className="row apart"><span className="kindline">{chosen.kind === 'system' ? <SystemIcon id={chosen.systems[0]} size={16} /> : chosen.itemKind ? <KindIcon kind={chosen.itemKind} size={15} /> : null}{chosen.kind === 'system' ? 'Organ system' : chosen.itemKind ? kindOf(chosen.itemKind).name : 'Card'}</span><button className="icon" aria-label="Close details" onClick={() => setPick('')}><X size={16} /></button></div>
          <h2>{chosen.label}</h2>{chosen.slipping && <p className="small quiet">You may be forgetting this one.</p>}
          <div className="row wrap"><button className="primary" onClick={() => open(chosen)}>{chosen.kind === 'system' ? 'Read page' : chosen.kind === 'card' ? 'Open card' : 'Open entry'}</button>{chosen.kind === 'system' && <button onClick={() => go('review?system=' + chosen.systems[0])}>Make a review page</button>}</div>
          {GROUPS.map(([k, n]) => { const l = links.filter(x => x.kind === k); return l.length > 0 && <section key={k}><h3>{n}</h3>{l.slice(0, 40).map(x => <button className="plain" key={x.d.id} onClick={() => choose(x.d.id)}><span>{x.d.label.slice(0, 120)}{k === 'shared' && <small>{x.why}</small>}</span></button>)}{l.length > 40 && <small className="quiet">and {l.length - 40} more</small>}</section> })}
          {!links.length && <p className="quiet">Nothing connects to this yet.</p>}</> : <><h2>{plural(hits!.size, 'match', 'matches')}</h2><section>{shape.nodes.filter(n => hits!.has(n.id)).slice(0, 40).map(n => <button className="plain" key={n.id} onClick={() => choose(n.id)}><span>{n.label.slice(0, 120)}</span></button>)}</section></>}</aside>}
      </div>
    </div>
  )
}
