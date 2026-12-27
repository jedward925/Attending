import { useState } from 'react'
import { api, useData } from './api.ts'
import { plural, SystemIcon } from './ui.tsx'
import { dayLabel } from '../core/util.ts'

export function StatsPage() {
  const [s] = useData(() => api.stats(), [])
  const [tip, setTip] = useState<{ x: number; y: number; t: string } | null>(null)
  if (!s) return null
  const hover = (t: string) => ({ onMouseEnter: (e: React.MouseEvent) => { const r = e.currentTarget.getBoundingClientRect(); setTip({ x: r.left + r.width / 2, y: r.top, t }) }, onMouseLeave: () => setTip(null) })
  const pad = new Date(s.calendar[0].day * 86400000).getUTCDay()
  const peak = Math.max(...s.forecast.map(f => f.n), 1)
  const top = [...s.calendar.map(c => c.n)].filter(Boolean).sort((a, b) => a - b), q = (p: number) => top[Math.floor(top.length * p)] ?? 1
  const level = (n: number) => !n ? 0 : n <= q(0.25) ? 1 : n <= q(0.5) ? 2 : n <= q(0.8) ? 3 : 4
  const months = s.calendar.map((c, i) => ({ d: new Date(c.day * 86400000), col: Math.floor((i + pad) / 7) })).filter(x => x.d.getUTCDate() === 1)
  const pct = (r: number | null) => r === null ? 'None yet' : Math.round(r * 100) + '%'
  return (
    <div className="page-body"><h1>Progress</h1>
      <div className="tiles"><div><b>{s.reviewsToday}</b><span>answers today{s.minutesToday >= 1 && `, ${Math.round(s.minutesToday)} min`}</span></div><div><b>{s.streak}</b><span>{s.streak === 1 ? 'day' : 'days'} in a row</span></div><div><b>{pct(s.retention.month.rate)}</b><span>recalled in the last 30 days{s.retention.month.n > 0 && ` (${s.retention.month.n} reviews)`}</span></div><div><b>{pct(s.retention.year.rate)}</b><span>recalled in the last year{s.retention.year.n > 0 && ` (${s.retention.year.n.toLocaleString()} reviews)`}</span></div></div>
      <h2>Coming up</h2>
      <div className="forecast" role="img" aria-label={`Reviews due over the next 30 days, at most ${peak} in a day`}>{s.forecast.map((f, i) => <div key={f.day} {...hover(`${i ? dayLabel(f.day) : 'Due now'}: ${plural(f.n, 'card')}`)}><i style={{ height: f.n ? Math.max(3, f.n / peak * 100) + '%' : 0 }} /><span>{i === 0 ? 'Now' : i % 7 === 0 ? dayLabel(f.day).replace(/, \d+$/, '') : ''}</span>{f.n === peak && s.forecast.findIndex(x => x.n === peak) === i && <em>{f.n}</em>}</div>)}</div>
      <h2>By organ system</h2>
      {s.strength.length ? <table className="strength"><thead><tr><th>System</th><th>Likely to recall now</th><th>Cards seen</th></tr></thead><tbody>{s.strength.map(x => <tr key={x.id}><td><SystemIcon id={x.id} size={16} />{x.name}</td><td><span className="meter"><i style={{ width: (x.recall ?? 0) * 100 + '%' }} /></span>{x.recall === null ? 'Not started' : Math.round(x.recall * 100) + '%'}</td><td>{x.seen} of {x.cards}</td></tr>)}</tbody></table> : <p className="quiet">Add cards to see how each system is holding up.</p>}
      <h2>The last year</h2>
      <div className="scroll"><div className="heat" role="img" aria-label="Answers per day over the last year"><div className="months">{months.map(m => <span key={+m.d} style={{ gridColumn: m.col + 1 }}>{m.d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}</span>)}</div><div className="cells">{Array.from({ length: pad }, (_, i) => <u key={'p' + i} />)}{s.calendar.map(c => <i key={c.day} data-l={level(c.n)} {...hover(`${dayLabel(c.day)}: ${plural(c.n, 'answer')}`)} />)}</div></div></div>
      <h2>Your cards</h2>
      <p className="statline"><span><b>{s.states.fresh}</b> new</span><span><b>{s.states.learning}</b> learning</span><span><b>{s.states.young}</b> with gaps under 3 weeks</span><span><b>{s.states.mature}</b> with longer gaps</span><span><b>{s.states.suspended}</b> suspended</span></p>
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.t}</div>}
    </div>
  )
}
