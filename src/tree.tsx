import { useEffect, useRef } from 'react'
import type { TreeNode } from '../core/types.ts'

const make = (text = ''): TreeNode => ({ id: crypto.randomUUID().slice(0, 8), text, children: [] })
type Flat = { id: string; text: string; depth: number }
const flatten = (t: TreeNode[], depth = 0): Flat[] => t.flatMap(n => [{ id: n.id, text: n.text, depth }, ...flatten(n.children, depth + 1)])
export function nest(rows: Flat[]): TreeNode[] {
  const root: TreeNode[] = [], stack: { depth: number; list: TreeNode[] }[] = [{ depth: -1, list: root }]
  for (const r of rows) {
    while (stack.length > 1 && stack.at(-1)!.depth >= r.depth) stack.pop()
    const n = { id: r.id, text: r.text, children: [] as TreeNode[] }
    stack.at(-1)!.list.push(n)
    stack.push({ depth: r.depth, list: n.children })
  }
  return root
}

export function TreeEditor({ tree, onChange }: { tree: TreeNode[]; onChange: (t: TreeNode[]) => void }) {
  const box = useRef<HTMLDivElement>(null), focus = useRef('')
  const rows = tree.length ? flatten(tree) : [{ id: 'first', text: '', depth: 0 }]
  useEffect(() => { if (focus.current) { const el = box.current?.querySelector<HTMLInputElement>(`[data-id="${focus.current}"]`); el?.focus(); focus.current = '' } })
  const put = (r: Flat[], id = '') => { focus.current = id; onChange(nest(r)) }
  const end = (i: number) => { let j = i + 1; while (j < rows.length && rows[j].depth > rows[i].depth) j++; return j }
  const key = (e: React.KeyboardEvent<HTMLInputElement>, i: number) => {
    const r = rows[i], at = e.currentTarget.selectionStart ?? 0
    if (e.key === 'Enter') { e.preventDefault(); const n = make(r.text.slice(at)); put([...rows.slice(0, i), { ...r, text: r.text.slice(0, at) }, { id: n.id, text: n.text, depth: i + 1 < rows.length && rows[i + 1].depth > r.depth ? r.depth + 1 : r.depth }, ...rows.slice(i + 1)], n.id) }
    else if (e.key === 'Tab' && (r.depth || !e.shiftKey)) {
      e.preventDefault()
      const d = e.shiftKey ? -1 : 1
      if (d > 0 && (i === 0 || rows[i - 1].depth < r.depth)) return
      const j = end(i)
      put(rows.map((x, k) => k >= i && k < j ? { ...x, depth: x.depth + d } : x), r.id)
    } else if (e.key === 'Backspace' && !r.text && rows.length > 1) { e.preventDefault(); const j = end(i); put([...rows.slice(0, i), ...rows.slice(i + 1, j).map(x => ({ ...x, depth: x.depth - 1 })), ...rows.slice(j)], rows[i ? i - 1 : 1].id) }
    else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.metaKey) { const n = rows[i + (e.key === 'ArrowUp' ? -1 : 1)]; if (n) { e.preventDefault(); box.current?.querySelector<HTMLInputElement>(`[data-id="${n.id}"]`)?.focus() } }
  }
  return (
    <div className="schema">
      <div className="outline" ref={box}>
        {rows.map((r, i) => <div key={r.id} style={{ paddingLeft: r.depth * 22 }}><span aria-hidden>{r.depth ? '└' : '•'}</span><input data-id={r.id} aria-label={`Branch, level ${r.depth + 1}`} value={r.text} placeholder={i ? '' : 'Start with the problem, such as acute kidney injury'} onKeyDown={e => key(e, i)} onChange={e => put(rows.map((x, k) => k === i ? { ...x, text: e.target.value } : x))} /></div>)}
        <p className="quiet small">Return adds a line. Tab moves it under the line above. Shift and Tab moves it back.</p>
      </div>
      {tree.some(t => t.text || t.children.length) && <div className="map" aria-hidden><Branch nodes={tree} /></div>}
    </div>
  )
}
const Branch = ({ nodes }: { nodes: TreeNode[] }) => <ul>{nodes.map(n => <li key={n.id}><span>{n.text || '…'}</span>{n.children.length > 0 && <Branch nodes={n.children} />}</li>)}</ul>
