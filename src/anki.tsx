import { useEffect, useState } from 'react'
import type { ImportReport } from '../core/anki.ts'
import { api, attempt, refresh, useData } from './api.ts'
import { Dialog, plural } from './ui.tsx'

export function AnkiImport({ onClose }: { onClose: () => void }) {
  const [profiles] = useData(() => api.ankiProfiles(), [])
  const [profile, setProfile] = useState('')
  const [decks, setDecks] = useState<Awaited<ReturnType<typeof api.ankiDecks>>>()
  const [on, setOn] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [r, setR] = useState<ImportReport>()
  useEffect(() => { if (profiles?.length) setProfile(profiles[0]) }, [profiles])
  useEffect(() => { if (profile) { setDecks(undefined); setOn([]); attempt(api.ankiDecks(profile)).then(d => setDecks(d ?? [])) } }, [profile])
  const run = async () => { setBusy(true); const x = await attempt(api.ankiImport(profile, on)); setBusy(false); if (x) { setR(x); refresh() } }
  if (r) return <Dialog title="Import finished" onClose={onClose} footer={<button className="primary" onClick={onClose}>Done</button>}>
    <p>{plural(r.cards, 'card')} and {plural(r.reviews, 'past review')} came over.{r.already > 0 && ` ${plural(r.already, 'card')} were already here and stayed as they are.`}</p>
    {r.skipped.map(s => <p key={s.reason}>Left out: {s.reason.toLowerCase()} ({s.count}).</p>)}{r.missing.length > 0 && <p>{plural(r.missing.length, 'media file')} could not be found in Anki: {r.missing.slice(0, 5).join(', ')}</p>}</Dialog>
  return (
    <Dialog title="Import from Anki" onClose={onClose} footer={<><span className="grow quiet">Your Anki stays unchanged.</span><button className="primary" disabled={!on.length || busy} onClick={run}>{busy ? 'Importing…' : `Import ${on.length ? plural(decks!.filter(d => on.includes(d.id)).reduce((a, d) => a + d.cards, 0), 'card') : ''}`}</button></>}>
      {profiles && !profiles.length && <p>No Anki collection was found on this Mac.</p>}
      {profiles && profiles.length > 1 && <label className="opt"><span>Anki profile</span><select value={profile} onChange={e => setProfile(e.target.value)}>{profiles.map(p => <option key={p}>{p}</option>)}</select></label>}
      {profile && !decks && <p className="quiet">Reading your decks…</p>}
      <div className="checks">{decks?.map(d => <label key={d.id}><input type="checkbox" checked={on.includes(d.id)} onChange={e => setOn(x => e.target.checked ? [...x, d.id] : x.filter(y => y !== d.id))} /><span><b>{d.name.replaceAll('::', ' › ')}</b> {plural(d.cards, 'card')}{d.suspended > 0 && `, ${d.suspended.toLocaleString()} suspended`}{d.samples.map((s, i) => <small key={i}>{s}</small>)}</span></label>)}</div>
    </Dialog>
  )
}
