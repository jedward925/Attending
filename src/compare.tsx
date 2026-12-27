import { ArrowLeft } from 'lucide-react'
import { api, go, useData } from './api.ts'
import { Html } from './ui.tsx'

export function ComparePage({ ids }: { ids: number[] }) {
  const [items] = useData(() => Promise.all(ids.map(i => api.item(i))), [ids.join()])
  if (!items) return null
  const labels = [...new Set(items.flatMap(i => i.sections.map(s => s.label)))].filter(l => items.some(i => i.sections.find(s => s.label === l)?.html))
  return (
    <div className="page-body wide-body"><button className="plain" onClick={() => history.back()}><ArrowLeft size={16} />Back</button><h1>Compare</h1>
      <div className="scroll"><table className="compare"><thead><tr><th />{items.map(i => <th key={i.id}><button className="plain" onClick={() => go('item/' + i.id)}>{i.title || 'Untitled'}</button></th>)}</tr></thead>
        <tbody>{labels.map(l => <tr key={l}><th>{l}</th>{items.map(i => <td key={i.id}><Html html={i.sections.find(s => s.label === l)?.html ?? ''} /></td>)}</tr>)}</tbody></table></div>
      {!labels.length && <p className="empty">These scripts are still blank.</p>}
    </div>
  )
}
