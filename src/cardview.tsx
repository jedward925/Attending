import { useMemo } from 'react'
import type { Note } from '../core/types.ts'
import { renderCloze } from '../core/cloze.ts'
import { clean, Html } from './ui.tsx'

export interface Box { n: number; x: number; y: number; w: number; h: number }
export const boxes = (s?: string): Box[] => { try { return JSON.parse(s || '[]') } catch { return [] } }

export function Occluded({ note, ord, answer }: { note: Pick<Note, 'fields'>; ord: number; answer: boolean }) {
  const all = boxes(note.fields.shapes), hideAll = note.fields.mode !== 'one'
  return (
    <div className="occ"><img src={note.fields.image} alt="" draggable={false} />
      {all.filter(b => b.n === ord ? !answer : hideAll).map((b, i) => <i key={i} className={b.n === ord ? 'ask' : ''} style={{ left: b.x * 100 + '%', top: b.y * 100 + '%', width: b.w * 100 + '%', height: b.h * 100 + '%' }}>{b.n === ord ? '?' : ''}</i>)}
      {answer && all.filter(b => b.n === ord).map((b, i) => <b key={i} style={{ left: b.x * 100 + '%', top: b.y * 100 + '%', width: b.w * 100 + '%', height: b.h * 100 + '%' }} />)}
    </div>
  )
}

export function CardFace({ note, ord, answer }: { note: Pick<Note, 'type' | 'fields'>; ord: number; answer: boolean }) {
  const f = note.fields
  const cloze = useMemo(() => note.type === 'cloze' ? clean(renderCloze(f.text ?? '', ord, answer)) : '', [note, ord, answer])
  const extra = answer && f.extra ? <><hr /><Html className="extra" html={f.extra} /></> : null
  if (note.type === 'cloze') return <div className="face"><Html html={cloze} />{extra}</div>
  if (note.type === 'occlusion') return <div className="face">{f.header && <Html html={f.header} />}<Occluded note={note} ord={ord} answer={answer} />{extra}</div>
  const q = ord ? f.back : f.front, a = ord ? f.front : f.back
  return <div className="face"><Html html={q ?? ''} />{answer && <><hr /><Html html={a ?? ''} /></>}{extra}</div>
}
