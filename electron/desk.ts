import { screen, type BrowserWindow } from 'electron'
import { beside, homeOf, within, type Box, type Screen } from '../core/screens.ts'

export interface Reader { item: number; file: number; screens: number }
const PRETEND: Screen[] = [{ id: 1, area: { x: 0, y: 25, width: 1440, height: 875 } }, { id: 2, area: { x: 1440, y: 0, width: 1920, height: 1055 } }]

export function createDesk(main: () => BrowserWindow | null, make: (path: string, at: Box) => BrowserWindow, hidden: boolean, tell: (r: Reader) => void) {
  let win: BrowserWindow | null = null, item = 0, file = 0, line: Promise<unknown> = Promise.resolve()
  const pretend = new Set<BrowserWindow>()
  const screens = (): Screen[] => hidden ? PRETEND.slice(0, +(process.env.ATTENDING_SCREENS ?? 1)) : screen.getAllDisplays().map(d => ({ id: d.id, area: d.workArea }))
  const state = (): Reader => ({ item, file, screens: screens().length })
  const isFull = (w: BrowserWindow) => hidden ? pretend.has(w) : w.isFullScreen()
  const say = (w: BrowserWindow, on: boolean) => { if (!w.isDestroyed()) w.webContents.send('ai', { kind: 'full', on }) }
  const watch = (w: BrowserWindow) => { w.on('enter-full-screen', () => say(w, true)); w.on('leave-full-screen', () => say(w, false)) }
  const full = (w: BrowserWindow, on: boolean) => new Promise<void>(done => {
    if (w.isDestroyed() || isFull(w) === on) return done()
    if (hidden) { if (on) pretend.add(w); else pretend.delete(w); say(w, on); return done() }
    const end = () => { clearTimeout(late); w.removeListener('enter-full-screen', end); w.removeListener('leave-full-screen', end); done() }, late = setTimeout(end, 4000)
    if (on) w.once('enter-full-screen', end); else w.once('leave-full-screen', end)
    w.setFullScreen(on)
  })
  const queue = <T>(f: () => Promise<T>): Promise<T> => { const r = line.then(f, f); line = r.catch(() => {}); return r }
  const api = {
    fullScreen: (who: 'main' | 'reader', on: boolean) => queue(async () => { const w = who === 'main' ? main() : win; if (!w) return false; const was = isFull(w); await full(w, on); return was }),
    readerState: state,
    readerOpen: (i: number, f: number, at: string) => queue(async () => {
      const m = main()
      if (!m) return { two: false, was: false }
      const path = `reader/${i}?file=${f}&at=${at}`, was = isFull(m), spot = beside(screens(), m.getBounds())
      item = i; file = f
      if (win) { win.webContents.send('menu', 'go:' + path); tell(state()); if (!hidden) { win.show(); win.focus() } return { two: false, was } }
      if (!spot.full) await full(m, false)
      const w = win = make(path, spot.at), ready = new Promise<void>(ok => { w.once('ready-to-show', () => ok()); w.once('closed', () => ok()) })
      watch(w)
      w.on('closed', () => { pretend.delete(w); win = null; item = 0; file = 0; tell(state()) })
      tell(state())
      await ready
      if (!w.isDestroyed() && !hidden) w.show()
      if (spot.full) { await full(w, true); await full(m, true) }
      return { two: spot.full, was }
    }),
    readerClose: () => { win?.close() },
    readerSwap: () => queue(async () => {
      const m = main(), w = win
      if (!m || !w) return
      const all = screens(), a = homeOf(all, m.getBounds()), b = homeOf(all, w.getBounds())
      if (a.id === b.id) return
      const [wide, big] = [isFull(m), isFull(w)]
      await full(w, false); await full(m, false)
      if (m.isDestroyed() || w.isDestroyed()) return
      m.setBounds(within(b.area)); w.setBounds(within(a.area))
      if (big) await full(w, true)
      if (wide) await full(m, true)
    }),
    show: (path: string) => { const m = main(); if (!m) return; if (!hidden) { m.show(); m.focus() } m.webContents.send('menu', 'go:' + path) },
  }
  return { api, watch, window: () => win, screensChanged: () => tell(state()), drop: () => { win?.close() } }
}
