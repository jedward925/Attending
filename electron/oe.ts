import { clipboard, Menu, session, WebContentsView, type BrowserWindow, type WebContents } from 'electron'

const PARTITION = 'persist:openevidence'
const SIGN_IN = /(^|\.)(openevidence\.com|accounts\.google\.com|appleid\.apple\.com|login\.microsoftonline\.com|login\.live\.com)$/
export interface Web { url: string; title: string; loading: boolean; back: boolean; forward: boolean; failed: string }

export function createWeb(win: () => BrowserWindow | null, hidden: boolean, visit: (url: string) => void, changed: (w: Web) => void) {
  const home = hidden ? process.env.ATTENDING_OE ?? 'about:blank' : 'https://www.openevidence.com/'
  const web = (url: string) => /^https:/i.test(url) || (hidden && home !== 'about:blank' && url.startsWith(new URL(home).origin + '/'))
  const signIn = (url: string) => { try { return web(url) && SIGN_IN.test(new URL(url).hostname) } catch { return false } }
  const prefs = { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false }
  let view: WebContentsView | null = null, failed = '', ready = false
  const state = (): Web => { const c = view?.webContents; return { url: c?.getURL() ?? '', title: c?.getTitle() ?? '', loading: !!c?.isLoadingMainFrame(), back: !!c?.navigationHistory.canGoBack(), forward: !!c?.navigationHistory.canGoForward(), failed } }
  const tell = () => changed(state())
  const guard = (c: WebContents) => {
    const stay = (e: { preventDefault(): void }, url: string) => { if (!web(url)) e.preventDefault() }
    c.on('will-navigate', stay)
    c.on('will-redirect', stay)
    c.setWindowOpenHandler(({ url }) => {
      if (signIn(url)) return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 700, show: !hidden, parent: win() ?? undefined, title: 'Sign in', webPreferences: prefs } }
      if (/^https?:/i.test(url)) visit(url)
      return { action: 'deny' }
    })
    c.on('did-create-window', w => guard(w.webContents))
    c.on('context-menu', (_, p) => {
      const items: Electron.MenuItemConstructorOptions[] = p.isEditable ? [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }] : p.selectionText ? [{ role: 'copy' }] : p.linkURL && /^https?:/i.test(p.linkURL) ? [{ label: 'Open link in browser', click: () => visit(p.linkURL) }] : []
      const w = win()
      if (items.length && w) Menu.buildFromTemplate(items).popup({ window: w })
    })
  }
  const lock = () => {
    if (ready) return
    ready = true
    const s = session.fromPartition(PARTITION), allowed = (p: string) => p === 'clipboard-sanitized-write'
    s.setPermissionRequestHandler((_, p, ok) => ok(allowed(p)))
    s.setPermissionCheckHandler((_, p) => allowed(p))
    s.on('will-download', e => e.preventDefault())
  }
  const open = () => {
    const w = win()
    if (view || !w) return
    lock()
    failed = ''
    view = new WebContentsView({ webPreferences: prefs })
    const c = view.webContents
    guard(c)
    c.on('did-start-loading', tell)
    c.on('did-stop-loading', tell)
    c.on('did-start-navigation', d => { if (d.isMainFrame && !d.isSameDocument) failed = '' })
    c.on('did-navigate', tell)
    c.on('did-navigate-in-page', tell)
    c.on('page-title-updated', tell)
    c.on('did-fail-load', (_, code, __, ___, main) => { if (main && code !== -3) { failed = 'OpenEvidence could not be reached. It needs an internet connection.'; tell() } })
    c.on('render-process-gone', () => { failed = 'The OpenEvidence page stopped. Reload it to carry on.'; tell() })
    w.contentView.addChildView(view)
    c.loadURL(home).catch(() => {})
  }
  const api = {
    webPlace: (b: { x: number; y: number; width: number; height: number } | null) => {
      if (b) open()
      if (!view) return state()
      const z = win()?.webContents.getZoomFactor() ?? 1, on = !!b && !failed
      if (b) view.setBounds({ x: Math.round(b.x * z), y: Math.round(b.y * z), width: Math.round(b.width * z), height: Math.round(b.height * z) })
      if (!on && view.webContents.isFocused()) win()?.webContents.focus()
      view.setVisible(on)
      return state()
    },
    webGo: (to: 'back' | 'forward' | 'reload' | 'home' | 'browser') => {
      const c = view?.webContents
      if (to === 'browser') { const u = c?.getURL() ?? ''; return visit(/^https:/.test(u) ? u : 'https://www.openevidence.com/') }
      if (!c) return
      if (to === 'back') c.navigationHistory.goBack()
      else if (to === 'forward') c.navigationHistory.goForward()
      else if (to === 'home' || !c.getURL()) c.loadURL(home).catch(() => {})
      else c.reload()
    },
    copied: () => clipboard.readText(),
  }
  return { api, drop: () => { const v = view; view = null; if (v && !v.webContents.isDestroyed()) v.webContents.close() } }
}
