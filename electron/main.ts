import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, screen, shell } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, extname, join, normalize } from 'node:path'
import { Core } from '../core/core.ts'
import { createAi, type AiEvent } from './ai.ts'
import { createWeb } from './oe.ts'
import { createDesk } from './desk.ts'
import type { Box } from '../core/screens.ts'
import { createPages } from './page.ts'
import { chromeSetup, fromChrome, helper, inboxOf } from './chrome.ts'

const HIDDEN = process.env.ATTENDING_HIDDEN === '1'
const ORIGIN = 'attending://app'
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
}

const CALLER = fromChrome(process.argv)
const HOME = process.env.ATTENDING_DIR ?? app.getPath('userData'), INBOX = join(HOME, 'Inbox')
if (process.env.ATTENDING_DIR) app.setPath('userData', join(process.env.ATTENDING_DIR, 'browser'))
if (CALLER) { app.setPath('userData', join(app.getPath('temp'), 'attending-helper')); app.setActivationPolicy('prohibited') }
const chrome = chromeSetup({ files: join(__dirname, 'chrome'), home: HOME, inbox: INBOX, program: process.execPath, chrome: process.env.ATTENDING_CHROME })
let shut = () => {}
protocol.registerSchemesAsPrivileged([{ scheme: 'attending', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])

const visit = (url: string) => { if (HIDDEN) console.log('would open', url.slice(0, 80)); else shell.openExternal(url) }
let core: Core
let ai: ReturnType<typeof createAi>
let win: BrowserWindow | null = null
const send = (e: AiEvent) => { for (const w of [win, e.kind === 'web' || e.kind === 'clipped' ? null : desk.window()]) if (w && !w.isDestroyed()) w.webContents.send('ai', e) }
const desk = createDesk(() => win, frame, HIDDEN, reader => send({ kind: 'reader', reader }))
const web = createWeb(() => win, HIDDEN, visit, state => send({ kind: 'web', web: state }))

const pages = createPages(() => core)

function serve(request: Request): Response {
  const url = new URL(request.url)
  if (url.host !== 'app') return new Response(null, { status: 404 })
  const path = decodeURIComponent(url.pathname)
  const root = join(__dirname, 'renderer')
  const kind = path.match(/^\/(media|files)\/([\w.-]+)$/)
  const file = kind ? join(kind[1] === 'media' ? core.media : core.files, basename(kind[2])) : join(root, normalize(path === '/' ? '/index.html' : path))
  if ((!kind && !file.startsWith(root)) || !existsSync(file)) return new Response(null, { status: 404 })
  return new Response(new Uint8Array(readFileSync(file)), { headers: { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', ...(extname(file) === '.svg' ? { 'content-security-policy': "script-src 'none'" } : {}) } })
}

function frame(path: string, at: Partial<Box>) {
  const w = new BrowserWindow({
    width: 1280, height: 860, ...at, minWidth: path ? 480 : 860, minHeight: path ? 400 : 600, show: false, title: 'Attending', titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#101514' : '#ffffff',
    webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: !HIDDEN },
  })
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) visit(url); return { action: 'deny' } })
  w.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN + '/')) { e.preventDefault(); if (/^https?:/i.test(url)) visit(url) } })
  w.webContents.session.setPermissionRequestHandler((_, permission, ok) => ok(permission === 'clipboard-sanitized-write'))
  w.webContents.on('context-menu', (_, p) => {
    const items: Electron.MenuItemConstructorOptions[] = [
      ...p.dictionarySuggestions.map(s => ({ label: s, click: () => w.webContents.replaceMisspelling(s) })),
      ...(p.misspelledWord ? [{ label: 'Add to dictionary', click: () => w.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: 'separator' as const }] : []),
      ...(p.isEditable ? [{ role: 'cut' as const }, { role: 'copy' as const }, { role: 'paste' as const }] : p.selectionText ? [{ role: 'copy' as const }] : []),
    ]
    if (items.length) Menu.buildFromTemplate(items).popup({ window: w })
  })
  w.loadURL(ORIGIN + '/' + (path && '#/' + path))
  return w
}

function openWindow() {
  win = frame('', {})
  desk.watch(win)
  win.once('ready-to-show', () => { if (!HIDDEN) win?.show() })
  win.on('closed', () => { web.drop(); win = null; desk.drop() })
}

const native: Record<string, (...a: any[]) => unknown> = {
  openFile: (id: number) => shell.openPath(core.filePath(id)),
  openFolder: () => shell.openPath(core.dir),
  theme: (t: 'system' | 'light' | 'dark') => { nativeTheme.themeSource = t },
  pickFolder: async () => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'], buttonLabel: 'Use this folder' })
    return r.canceled ? null : r.filePaths[0]
  },
  ...web.api,
  ...desk.api,
  ...pages,
  chromeState: () => ({ ...chrome.state(), can: app.isPackaged }),
  chromeSetUp: () => { if (!app.isPackaged) throw new Error('This works in the installed app only.'); chrome.setUp(); if (!HIDDEN) shell.showItemInFolder(chrome.folder); return chrome.folder },
  chromeShow: () => { if (!HIDDEN) shell.showItemInFolder(chrome.folder) },
  chromeRemove: () => chrome.remove(),
  savePdf: async (name: string) => {
    const file = name.replace(/[^\p{L}\p{N} ,()-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Review'
    const to = HIDDEN ? join(process.env.ATTENDING_DIR ?? app.getPath('temp'), file + '.pdf') : (await dialog.showSaveDialog(win!, { defaultPath: join(app.getPath('documents'), file + '.pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] })).filePath
    if (!to) return ''
    writeFileSync(to, await win!.webContents.printToPDF({ pageSize: 'Letter', printBackground: true, margins: { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 } }))
    return to
  },
}

function handle(channel: string, table: () => Record<string, (...a: any[]) => unknown>) {
  ipcMain.handle(channel, async (e, method: string, args: unknown[]) => {
    try {
      if (!e.senderFrame?.url.startsWith(ORIGIN + '/') || !Object.hasOwn(table(), method)) throw new Error('That action is not available.')
      return { value: await table()[method](...args) }
    } catch (err) {
      console.error(method, err)
      return { error: err instanceof Error ? err.message : String(err) }
    }
  })
}

function menu() {
  const send = (cmd: string) => () => { win?.webContents.focus(); win?.webContents.send('menu', cmd) }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Attending', submenu: [{ role: 'about' }, { type: 'separator' }, { label: 'Settings…', accelerator: 'Cmd+,', click: send('settings') }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] },
    { label: 'File', submenu: [{ label: 'New card', accelerator: 'Cmd+N', click: send('card') }, { label: 'New library entry', accelerator: 'Cmd+Shift+N', click: send('entry') }, { label: 'Search everything', accelerator: 'Cmd+K', click: send('search') }, { type: 'separator' }, { role: 'close' }] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' as const }])] },
    { role: 'windowMenu' },
  ]))
}

if (CALLER) helper(INBOX, CALLER).finally(() => process.exit(0))
else if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) { win.restore(); win.focus() } else openWindow() })
  app.whenReady().then(() => {
    try {
      core = new Core(join(app.getPath('userData'), process.env.ATTENDING_DIR ? '../library' : 'Library'))
    } catch (e) {
      dialog.showErrorBox('Attending could not open your library', `${e instanceof Error ? e.message : e}\n\nNothing was changed. Backups are in the Library folder.`)
      return app.quit()
    }
    protocol.handle('attending', serve)
    nativeTheme.themeSource = core.settings().theme
    handle('api', () => core.api)
    ai = createAi(() => core, process.env.ATTENDING_AI ?? join(app.getPath('userData'), process.env.ATTENDING_DIR ? '../AI' : 'AI'), HIDDEN, visit, send)
    handle('native', () => native)
    handle('ai', () => ai.api)
    menu()
    openWindow()
    screen.on('display-added', desk.screensChanged)
    screen.on('display-removed', desk.screensChanged)
    try { if (app.isPackaged) chrome.refresh(); shut = inboxOf(() => core, INBOX, r => send({ kind: 'clipped', item: r.id, title: r.title, status: r.status, lacks: !!r.lacks, web: !!r.web })) } catch (e) { console.error('chrome', e) }
    const backup = () => { try { core.dailyBackup() } catch (e) { console.error('backup', e) } }
    setTimeout(backup, 4000)
    setInterval(backup, 3600000)
  })
  app.on('activate', () => { if (!win && core) openWindow() })
  app.on('window-all-closed', () => { if (process.platform !== 'darwin' || HIDDEN) app.quit() })
  app.on('will-quit', () => { shut(); ai?.stop(); try { core?.db.close() } catch (e) { console.error(e) } })
}
