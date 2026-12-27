import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import DOMPurify from 'dompurify'
import { Baby, Bean, Bone, Brain, Droplet, Flame, Hand, HeartPulse, Layers, MessageCircle, Shield, Stethoscope, Utensils, Wind, X, BookOpen, Briefcase, GitBranch, LayoutList, NotebookPen, ScrollText, type LucideIcon } from 'lucide-react'
import { SPECIALTIES, SYSTEMS, systemName } from '../core/taxonomy.ts'
import type { ItemKind } from '../core/types.ts'
import { api, useData } from './api.ts'

const ICONS: Record<string, LucideIcon> = { cardiovascular: HeartPulse, respiratory: Wind, gastrointestinal: Utensils, renal: Bean, endocrine: Flame, hematologic: Droplet, immune: Shield, musculoskeletal: Bone, nervous: Brain, integumentary: Hand, reproductive: Baby, psychiatric: MessageCircle, multisystem: Layers }
const KIND_ICONS: Record<ItemKind, LucideIcon> = { note: NotebookPen, schema: GitBranch, script: ScrollText, article: BookOpen, case: Briefcase, review: LayoutList }
export const SystemIcon = ({ id, size = 18 }: { id: string; size?: number }) => { const I = ICONS[id] ?? Stethoscope; return <I size={size} strokeWidth={1.75} aria-hidden /> }
export const KindIcon = ({ kind, size = 17 }: { kind: ItemKind; size?: number }) => { const I = KIND_ICONS[kind]; return <I size={size} strokeWidth={1.75} aria-hidden /> }

export const clean = (html: string) => DOMPurify.sanitize(html, { FORBID_ATTR: ['style', 'color', 'bgcolor', 'face', 'size', 'id', 'name'], FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'object', 'embed', 'svg', 'math'], ADD_ATTR: ['data-cite'], ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|#\/|\/media\/|data:image\/)/i })
export const Html = ({ html, className = '' }: { html: string; className?: string }) => <div className={'html ' + className} dangerouslySetInnerHTML={{ __html: clean(html) }} />

export function Dialog({ title, onClose, children, wide, footer }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); (d.querySelector<HTMLElement>('[data-focus]') ?? d.querySelector<HTMLElement>('.dialog-body input:not([hidden]), .dialog-body button') ?? d).focus(); return () => d.close() }, [])
  return (
    <dialog ref={ref} className={wide ? 'wide' : ''} aria-labelledby={id} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() } }} onCancel={e => { if (e.target === ref.current) { e.preventDefault(); onClose() } }}>
      <header><h2 id={id}>{title}</h2><button className="icon" aria-label="Close" onClick={onClose}><X size={18} /></button></header>
      <div className="dialog-body">{children}</div>
      {footer && <footer>{footer}</footer>}
    </dialog>
  )
}
export function Confirm({ title, body, action, onYes, onClose }: { title: string; body: string; action: string; onYes: () => void; onClose: () => void }) {
  return <Dialog title={title} onClose={onClose} footer={<><button onClick={onClose}>Cancel</button><button className="danger" data-focus onClick={() => { onClose(); onYes() }}>{action}</button></>}><p>{body}</p></Dialog>
}

export function Systems({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="chips" role="group" aria-label="Organ systems">
      {value.map(s => <button key={s} className="chip on" title="Remove" onClick={() => onChange(value.filter(x => x !== s))}><SystemIcon id={s} size={14} />{systemName(s)}<X size={13} /></button>)}
      <select className="chip" aria-label="Add organ system" value="" onChange={e => onChange([...value, e.target.value])}>
        <option value="" disabled>{value.length ? 'Add another' : 'Choose organ system'}</option>
        {SYSTEMS.filter(s => !value.includes(s.id)).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </div>
  )
}
export const Specialty = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <select className="chip" aria-label="Specialty" value={value} onChange={e => onChange(e.target.value)}>
    <option value="">Choose specialty</option>{SPECIALTIES.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
  </select>
)
export function Tags({ value, onChange, id }: { value: string[]; onChange: (v: string[]) => void; id?: string }) {
  const [text, setText] = useState('')
  const [all] = useData(() => api.tags(), [])
  const list = useId()
  const commit = (t = text) => { const n = t.split(/[\s,]+/).filter(Boolean); if (n.length) onChange([...new Set([...value, ...n])]); setText('') }
  return (
    <div className="chips">
      {value.map(t => <button key={t} className="chip on" title="Remove tag" onClick={() => onChange(value.filter(x => x !== t))}>{t}<X size={13} /></button>)}
      <input id={id} className="chip tag-input" aria-label="Add tag" placeholder="Add tag" list={list} value={text} onChange={e => setText(e.target.value)} onBlur={() => commit()}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit() } if (e.key === 'Backspace' && !text) onChange(value.slice(0, -1)) }} />
      <datalist id={list}>{all?.map(t => <option key={t} value={t} />)}</datalist>
    </div>
  )
}
export const Seg = <T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) => (
  <div className="seg" role="radiogroup" aria-label={label}>{options.map(([v, n]) => <button key={v} role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{n}</button>)}</div>
)
export const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`
export const ago = (ms: number) => { const d = Math.floor((Date.now() - ms) / 86400000); return d < 1 && new Date(ms).getDate() === new Date().getDate() ? 'Today' : d < 2 ? 'Yesterday' : d < 7 ? `${d} days ago` : new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) }
