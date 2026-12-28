import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { Highlighter, Layers, MessageSquare, Trash2 } from 'lucide-react'
import type { FileRow, Mark, MarkColor, MarkRect } from '../core/types.ts'
import { api, attempt, pending, toast } from './api.ts'
import { unbreak } from '../core/util.ts'
import { plural } from './ui.tsx'
import type { NoteDraft } from './noteform.tsx'

export const COLORS: MarkColor[] = ['yellow', 'green', 'blue', 'pink']
export type NewMark = Omit<Mark, 'id' | 'cardId'>
export interface Part { page: number; rects: MarkRect[]; text: string }

export function partsOf(range: Range, box: HTMLElement): Part[] {
  const around = [...box.querySelectorAll('.textLayer')].map(l => [...l.childNodes].map(n => n.textContent).join('\n')).join('\n')
  return [...box.querySelectorAll<HTMLElement>('[data-page]')].filter(e => range.intersectsNode(e)).flatMap(el => {
    const layer = el.querySelector('.textLayer'), page = el.getBoundingClientRect(), found: DOMRect[] = []
    let text = ''
    if (!layer) return []
    const walk = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!range.intersectsNode(n)) continue
      if (n instanceof HTMLBRElement) { text += '\n'; continue }
      if (!(n instanceof Text)) continue
      const r = document.createRange(); r.selectNodeContents(n)
      if (n === range.startContainer) r.setStart(n, range.startOffset)
      if (n === range.endContainer) r.setEnd(n, range.endOffset)
      text += r.toString()
      if (r.toString().trim()) found.push(r.getBoundingClientRect())
    }
    const rows: { l: number; t: number; r: number; b: number }[] = []
    for (const f of found.filter(f => f.width > 0.5 && f.height > 0.5)) {
      const on = rows.at(-1), high = Math.min(f.height, on ? on.b - on.t : f.height)
      if (on && Math.min(on.b, f.bottom) - Math.max(on.t, f.top) > high * 0.5 && f.left - on.r < high * 1.2 && f.left > on.l - 1) { on.r = Math.max(on.r, f.right); on.t = Math.min(on.t, f.top); on.b = Math.max(on.b, f.bottom) }
      else rows.push({ l: f.left, t: f.top, r: f.right, b: f.bottom })
    }
    text = unbreak(text, around)
    return rows.length && text ? [{ page: +el.dataset.page!, text, rects: rows.map(q => ({ x: (q.l - page.left) / page.width, y: (q.t - page.top) / page.height, w: (q.r - q.l) / page.width, h: (q.b - q.t) / page.height })) }] : []
  })
}
export const markAt = (marks: Mark[], page: number, x: number, y: number) => marks.findLast(m => m.page === page && m.rects.some(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h))

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const para = (s: string) => s.trim().split(/\n+/).map(l => `<p>${esc(l)}</p>`).join('')
export function cardFrom(m: Mark, file: string): NoteDraft {
  const quote = `${file}, page ${m.page}`, note = m.note.trim()
  if (!note) return { type: 'cloze', fields: { text: para(m.quote), extra: '' }, quote }
  if (/\?["')\]]*$/.test(note)) return { type: 'basic', fields: { front: para(note), back: m.quote ? para(m.quote) : '', extra: '' }, quote }
  return { type: 'cloze', fields: { text: para(note), extra: m.quote ? para(m.quote) : '' }, quote }
}

export async function removeMark(m: Mark, reload: () => void) {
  if (await attempt(async () => { await api.dropMark(m.id); return true })) { reload(); toast(m.note ? 'Comment deleted' : 'Highlight removed', { label: 'Undo', run: () => attempt(async () => { await api.addMark(m); reload() }) }) }
}

export interface Hands { reload: () => void; onCard: (m: Mark) => void; active: number; setActive: Dispatch<SetStateAction<number>> }

function Comment({ m, active, setActive, reload, onCard }: Hands & { m: Mark }) {
  const [text, setText] = useState(m.note), last = useRef(m.note), now = useRef(m.note), timer = useRef(0), gone = useRef(false), area = useRef<HTMLTextAreaElement>(null)
  const flush = async () => {
    clearTimeout(timer.current)
    if (gone.current || now.current === last.current) return
    const was = last.current, next = now.current
    last.current = next
    try { await api.setMark(m.id, { note: next }) } catch (e) { last.current = was; attempt(Promise.reject(e)) }
  }
  useEffect(() => { pending.add(flush); const f = () => { flush() }; addEventListener('beforeunload', f); addEventListener('blur', f); return () => { pending.delete(flush); removeEventListener('beforeunload', f); removeEventListener('blur', f); flush() } }, [])
  useEffect(() => { if (active === m.id) area.current?.focus({ preventScroll: true }) }, [active])
  const type = (v: string) => { setText(v); now.current = v; clearTimeout(timer.current); timer.current = window.setTimeout(flush, 400) }
  const leave = async () => {
    if (!document.hasFocus()) return flush()
    setActive(a => a === m.id ? 0 : a)
    if (!now.current.trim() && !m.rects.length) { gone.current = true; await attempt(api.dropMark(m.id)) } else await flush()
    reload()
  }
  return (
    <div className={`comment ${m.color}` + (active === m.id ? ' on' : '')} data-comment={m.id} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) leave() }}>
      <textarea ref={area} rows={1} aria-label={`Comment on page ${m.page}`} placeholder="Write a comment" value={text} onFocus={() => setActive(m.id)} onChange={e => type(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur() } }} />
      <div className="row">{m.cardId ? <button onClick={() => onCard({ ...m, note: now.current })} title="Open the card made from this comment"><Layers size={13} />Card made</button> : <button disabled={!text.trim() && !m.quote} onClick={async () => { await flush(); onCard({ ...m, note: now.current }) }}><Layers size={13} />Make card</button>}
        <button className="icon" aria-label="Delete comment" title="Delete comment" onClick={async () => { gone.current = true; clearTimeout(timer.current); setActive(0); if (m.rects.length && now.current.trim()) { await attempt(api.setMark(m.id, { note: '' })); reload(); toast('Comment deleted. The highlight is still there.', { label: 'Undo', run: () => attempt(async () => { await api.setMark(m.id, { note: now.current }); reload() }) }) } else removeMark({ ...m, note: now.current }, reload) }}><Trash2 size={13} /></button></div>
    </div>
  )
}

export function Margin({ marks, tight, height, onAdd, ...h }: Hands & { marks: Mark[]; tight: boolean; height: number; onAdd: (y: number) => void }) {
  const el = useRef<HTMLDivElement>(null), shown = marks.filter(m => m.note || m.id === h.active)
  const lay = () => {
    const box = el.current
    if (!box) return
    const cards = [...box.querySelectorAll<HTMLElement>(':scope > [data-y]')], tops = cards.map(c => +c.dataset.y! * height), focus = cards.findIndex(c => c.classList.contains('on')), gap = tight ? 2 : 8
    if (focus >= 0 && !tight) for (let i = focus - 1; i >= 0; i--) tops[i] = Math.min(tops[i], tops[i + 1] - cards[i].offsetHeight - gap)
    let low = 0
    cards.forEach((c, i) => { const top = tight && c.classList.contains('on') ? tops[i] : Math.max(low, tops[i]); c.style.top = top + 'px'; if (!(tight && c.classList.contains('on'))) low = top + c.offsetHeight + gap })
    box.style.minHeight = tight ? '' : low + 'px'
  }
  useLayoutEffect(lay)
  useEffect(() => { const ro = new ResizeObserver(lay); el.current!.querySelectorAll(':scope > [data-y]').forEach(c => ro.observe(c)); return () => ro.disconnect() }, [shown.map(m => m.id).join(), height, tight, h.active])
  return (
    <div className={'margin' + (tight ? ' tight' : '')} ref={el} title={tight ? undefined : 'Click here to write a comment'} onClick={e => { if (!tight && e.target === e.currentTarget && !h.active) onAdd((e.clientY - e.currentTarget.getBoundingClientRect().top) / height) }}>
      {shown.map(m => <div key={m.id} data-y={tight && h.active === m.id && m.rects.length ? Math.max(...m.rects.map(r => r.y + r.h)) + 0.006 : m.rects[0]?.y ?? m.y} className={h.active === m.id ? 'on' : ''}>{tight && h.active !== m.id ? <button className={'pin ' + m.color} aria-label={`Comment: ${m.note.slice(0, 60)}`} title={m.note} onClick={() => h.setActive(m.id)}><MessageSquare size={13} /></button> : <Comment key={m.id} m={m} {...h} />}</div>)}
    </div>
  )
}

export const Inks = ({ marks, active }: { marks: Mark[]; active: number }) => <div className="inks" aria-hidden>{marks.flatMap(m => m.rects.map((r, i) => <i key={m.id + '.' + i} data-mark={m.id} className={m.color + (m.id === active ? ' on' : '')} style={{ left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.w * 100 + '%', height: r.h * 100 + '%' }} />))}</div>

export function MarkList({ marks, files, onJump, onCard, onAll }: { marks: Mark[]; files: FileRow[]; onJump: (m: Mark) => void; onCard: (m: Mark) => void; onAll: (l: Mark[]) => void }) {
  const said = marks.filter(m => m.note), todo = said.filter(m => !m.cardId)
  if (!marks.length) return null
  return (
    <section className="marklist" aria-label="Highlights and comments">
      <div className="row apart wrap"><h2>Highlights and comments</h2>{todo.length > 0 && <button onClick={() => onAll(todo)}><Layers size={14} />{todo.length > 1 ? `Make cards from ${todo.length} comments` : 'Make a card from your comment'}</button>}</div>
      {marks.map(m => <div key={m.id} className={m.color}><button className="plain" onClick={() => onJump(m)}>{m.note ? <b>{m.note}</b> : null}{m.quote && <span>{m.quote}</span>}<small>{[files.length > 1 && files.find(f => f.id === m.fileId)?.name, `Page ${m.page}`].filter(Boolean).join(', ')}</small></button><button onClick={() => onCard(m)}><Layers size={13} />{m.cardId ? 'Card made' : 'Make card'}</button></div>)}
      <p className="quiet small">{[said.length && plural(said.length, 'comment'), marks.length > said.length && plural(marks.length - said.length, 'highlight')].filter(Boolean).join(' and ')}. These are kept in Attending and never change the PDF file.</p>
    </section>
  )
}

export function Swatches({ value, onPick }: { value?: MarkColor; onPick: (c: MarkColor) => void }) {
  return <span className="swatches" role="group" aria-label="Highlight color"><Highlighter size={14} />{COLORS.map(c => <button key={c} className={c + (c === value ? ' on' : '')} aria-label={`Highlight in ${c}`} title={`Highlight in ${c}`} onClick={() => onPick(c)} />)}</span>
}
