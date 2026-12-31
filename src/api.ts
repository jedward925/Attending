import { useCallback, useEffect, useRef, useState } from 'react'
import type { Api } from '../core/core.ts'
import type { AiApi, AiEvent } from '../electron/ai.ts'
import type { Web } from '../electron/oe.ts'
import type { Reader } from '../electron/desk.ts'

type Reply = { value?: any; error?: string }
declare global { interface Window { bridge: { call(m: string, a: unknown[]): Promise<Reply>; native(m: string, a: unknown[]): Promise<Reply>; ai(m: string, a: unknown[]): Promise<Reply>; onAi(fn: (e: AiEvent) => void): void; onMenu(fn: (cmd: string) => void): void } } }

const unwrap = (r: Reply) => { if (r.error) throw new Error(r.error); return r.value }
export const READER = location.hash.startsWith('#/reader/')
export type Note = { kind: 'changed' } | { kind: 'place'; file: number; page: number; part: number } | { kind: 'show'; item: number; file: number; spot?: { page: number; quote: string }; mark?: number }
const wire = new BroadcastChannel('attending'), wired = new Set<(n: Note) => void>()
export const tellOther = (n: Note) => wire.postMessage(n)
export const fromOther = (f: (n: Note) => void) => { wired.add(f); return () => { wired.delete(f) } }
wire.onmessage = e => { if (e.data.kind === 'changed') refresh(); else wired.forEach(f => f(e.data)) }
const SHARED = new Set(['addMark', 'setMark', 'dropMark', 'saveNote', 'undo', 'removeFile', 'swapFile', 'trashItem', 'destroyItem', 'emptyTrash', 'deleteNotes', 'accept'])
export const api = new Proxy({} as Api, { get: (_, m: string) => async (...a: unknown[]) => { const v = unwrap(await window.bridge.call(m, a)); if (SHARED.has(m)) tellOther({ kind: 'changed' }); return v } })
type Async<T> = { [K in keyof T]: T[K] extends (...a: infer A) => infer R ? (...a: A) => Promise<Awaited<R>> : never }
export const ai = new Proxy({} as Async<AiApi>, { get: (_, m: string) => async (...a: unknown[]) => unwrap(await window.bridge.ai(m, a)) })
export const native = {
  openFile: (id: number) => window.bridge.native('openFile', [id]).then(unwrap),
  openFolder: () => window.bridge.native('openFolder', []).then(unwrap),
  theme: (t: string) => window.bridge.native('theme', [t]).then(unwrap),
  pickFolder: () => window.bridge.native('pickFolder', []).then(unwrap) as Promise<string | null>,
  webPlace: (b: { x: number; y: number; width: number; height: number } | null) => window.bridge.native('webPlace', [b]).then(unwrap) as Promise<Web>,
  webGo: (to: 'back' | 'forward' | 'reload' | 'home' | 'browser') => window.bridge.native('webGo', [to]).then(unwrap) as Promise<void>,
  fullScreen: (who: 'main' | 'reader', on: boolean) => window.bridge.native('fullScreen', [who, on]).then(unwrap) as Promise<boolean>,
  readerState: () => window.bridge.native('readerState', []).then(unwrap) as Promise<Reader>,
  readerOpen: (item: number, file: number, at: string) => window.bridge.native('readerOpen', [item, file, at]).then(unwrap) as Promise<{ two: boolean; was: boolean }>,
  readerClose: () => window.bridge.native('readerClose', []).then(unwrap) as Promise<void>,
  readerSwap: () => window.bridge.native('readerSwap', []).then(unwrap) as Promise<void>,
  show: (path: string) => window.bridge.native('show', [path]).then(unwrap) as Promise<void>,
  copied: () => window.bridge.native('copied', []).then(unwrap) as Promise<string>,
  chromeState: () => window.bridge.native('chromeState', []).then(unwrap) as Promise<{ on: boolean; seen: boolean; can: boolean }>,
  chromeSetUp: () => window.bridge.native('chromeSetUp', []).then(unwrap) as Promise<string>,
  chromeShow: () => window.bridge.native('chromeShow', []).then(unwrap),
  chromeRemove: () => window.bridge.native('chromeRemove', []).then(unwrap),
  pagePdf: (id: number) => window.bridge.native('pagePdf', [id]).then(unwrap) as Promise<{ file: number; missed: number }>,
  savePdf: (name: string) => window.bridge.native('savePdf', [name]).then(unwrap) as Promise<string>,
}

export const pending = new Set<() => Promise<unknown>>()
const listeners = new Set<() => void>()
export const refresh = () => listeners.forEach(l => l())
export function useData<T>(load: () => Promise<T>, deps: unknown[]): [T | undefined, () => void, string] {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const seq = useRef(0)
  const run = useCallback(() => { const n = ++seq.current; load().then(d => { if (n === seq.current) { setData(d); setError('') } }, e => n === seq.current && setError(e.message)) }, deps)
  useEffect(() => { run(); listeners.add(run); return () => { listeners.delete(run); seq.current++ } }, [run])
  return [data, run, error]
}

let say: (m: string, act?: { label: string; run: () => void }, bad?: boolean) => void = () => {}
export const setToaster = (f: typeof say) => { say = f }
export const toast = (m: string, act?: { label: string; run: () => void }) => say(m, act)
export const attempt = async <T,>(p: Promise<T> | (() => Promise<T>)): Promise<T | undefined> => { try { return await (typeof p === 'function' ? p() : p) } catch (e) { say(e instanceof Error ? e.message : String(e), undefined, true); return undefined } }
export const undoLast = () => attempt(async () => { const r = await api.undo(); refresh(); toast(r ? `Undid: ${r.label.toLowerCase()}` : 'Nothing to undo'); return r })

export const turn = (path: string) => { location.hash = '#/' + path }
export const go = (path: string) => { if (READER) native.show(path); else turn(path) }
export function useRoute() {
  const read = () => { const [p, q] = location.hash.replace(/^#\//, '').split('?'); return { path: p || 'today', q: new URLSearchParams(q) } }
  const [r, set] = useState(read)
  useEffect(() => { const f = () => set(read()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return r
}
export const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement; return t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || !!document.querySelector('dialog[open]') }
