import { useState } from 'react'
import type { Settings } from '../core/core.ts'
import { api, attempt, native, refresh, toast, useData } from './api.ts'
import { ai } from './api.ts'
import { PROVIDERS } from '../core/ai/names.ts'
import { LocalModels, useAi } from './ai.tsx'
import { Confirm, Seg } from './ui.tsx'
import { FromChrome } from './clips.tsx'

type Outside = (typeof PROVIDERS)[number]['id']

function Models({ settings, change, reload }: { settings: Settings; change: (s: Partial<Settings>) => void; reload: () => Promise<unknown> }) {
  const s = useAi(), own = settings.provider !== 'local'
  const [mode, setMode] = useState(own ? 'own' : 'local')
  const [p, setP] = useState<Outside>(own ? settings.provider as Outside : 'anthropic')
  const [key, setKey] = useState(''), [base, setBase] = useState(settings.baseUrl), [busy, setBusy] = useState(false)
  const [list, setList] = useState<{ p: string; ids: string[] }>({ p: '', ids: [] })
  if (!s) return null
  const info = PROVIDERS.find(x => x.id === p)!, on = s.keys[p] || (p === 'custom' && !!settings.baseUrl)
  const connect = async () => { setBusy(true); const ids = await attempt(ai.connect(p, key, base)); setBusy(false); if (!ids) return; setKey(''); setList({ p, ids }); await reload(); change({ provider: p }); toast(`Connected to ${info.name}`) }
  const model = settings.models[p] ?? '', ids = list.p === p ? list.ids : []
  return <>
    <h2>Model</h2>
    <div className="opt"><span>Which model to use</span><Seg label="Which model to use" value={mode} onChange={m => { setMode(m); if (m === 'local') change({ provider: 'local' }); else if (on) change({ provider: p }) }} options={[['local', 'Free, on this Mac'], ['own', 'My own API key']]} /></div>
    {mode === 'local' ? <LocalModels settings={settings} change={change} /> : <>
      <label className="opt"><span>Service</span><select value={p} onChange={e => { const v = e.target.value as Outside; setP(v); setKey(''); if (s.keys[v] || (v === 'custom' && settings.baseUrl)) change({ provider: v }) }}>{PROVIDERS.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      {p === 'custom' && <label className="opt tall"><span>Web address<small>Any service that speaks the OpenAI format, for example https://example.com/v1</small></span><input value={base} onChange={e => setBase(e.target.value)} placeholder="https://" /></label>}
      <div className="opt tall"><label htmlFor="apikey">API key{s.keys[p] && <small className="quiet"> A key is saved. Paste a new one to replace it.</small>}</label><div className="row"><input id="apikey" type="password" autoComplete="off" spellCheck={false} className="grow" value={key} onChange={e => setKey(e.target.value)} /><button className="primary" disabled={busy || (!key && !on && p !== 'custom')} onClick={connect}>{busy ? 'Checking…' : on && !key ? 'Check again' : 'Connect'}</button></div></div>
      {on && <div className="opt"><span>Model</span>{ids.length ? <select aria-label="Model" value={model} onChange={e => change({ models: { ...settings.models, [p]: e.target.value } })}>{!ids.includes(model) && <option value={model}>{model || 'Choose'}</option>}{ids.map(i => <option key={i}>{i}</option>)}</select> : <span className="row"><b>{model || 'None chosen'}</b><button disabled={busy} onClick={connect}>Change</button></span>}</div>}
      <div className="row">{info.keys && <button onClick={() => ai.keyPage(p)}>Get a key</button>}{s.keys[p] && <button className="danger" onClick={async () => { await attempt(ai.disconnect(p)); await reload(); setList({ p: '', ids: [] }); toast('Key removed. The free model is back in use.'); setMode('local') }}>Remove key</button>}</div>
      <p className="notice small">Questions, and the parts of your library needed to answer them, are sent to this service, and it bills the owner of the key. The key is kept encrypted on this Mac and is never part of a backup.</p></>}
  </>
}

export function SettingsPage({ settings, change, reload: again }: { settings: Settings; change: (s: Partial<Settings>) => void; reload: () => Promise<unknown> }) {
  const [backups, reload] = useData(() => api.backups(), [])
  const [folder] = useData(() => api.folder(), [])
  const [ask, setAsk] = useState('')
  const [busy, setBusy] = useState(false)
  const back = async () => { setBusy(true); if (await attempt(api.backupNow())) toast('Backup saved'); setBusy(false); reload() }
  return (
    <div className="page-body narrow"><h1>Settings</h1>
      <Models settings={settings} change={change} reload={again} />
      <h2>Appearance</h2>
      <div className="opt"><span>Theme</span><Seg label="Theme" value={settings.theme} onChange={theme => change({ theme })} options={[['system', 'Match Mac'], ['light', 'Light'], ['dark', 'Dark']]} /></div>
      <label className="opt"><span>Card text size</span><span className="row"><input type="range" min={14} max={30} value={settings.textSize} onChange={e => change({ textSize: +e.target.value })} /><b>{settings.textSize}</b></span></label>
      <FromChrome />
      <h2>Backups</h2>
      <p className="quiet">Attending saves a backup every day and keeps the last 30.</p>
      <div className="opt"><span>Copy to a second folder<small>{settings.mirror || 'Pick a folder in Dropbox or iCloud Drive to protect against losing this Mac'}</small></span><span className="row">{settings.mirror && <button onClick={() => change({ mirror: '' })}>Stop</button>}<button onClick={async () => { const f = await attempt(native.pickFolder()); if (f) { change({ mirror: f }); await back() } }}>Choose folder</button></span></div>
      <div className="opt"><span>Saved backups</span><button disabled={busy} onClick={back}>{busy ? 'Saving…' : 'Back up now'}</button></div>
      <ul className="backups">{backups?.slice(0, 10).map(b => <li key={b.name}><span>{new Date(b.at).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span><small>{(b.bytes / 1048576).toFixed(1)} MB</small><button onClick={() => setAsk(b.name)}>Restore</button></li>)}</ul>
      <h2>Your data</h2>
      <div className="opt"><span>Everything is stored on this Mac<small>{folder}</small></span><button onClick={() => attempt(native.openFolder())}>Show folder</button></div>
      {ask && <Confirm title="Go back to this backup?" body="Your notes and cards return to how they were then. Attending saves a backup of today first, so you can come back." action="Restore" onClose={() => setAsk('')} onYes={async () => { const ok = await attempt(async () => { await api.restore(ask); return true }); if (ok) { refresh(); reload(); toast('Backup restored') } }} />}
    </div>
  )
}
