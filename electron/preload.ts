import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('bridge', {
  call: (method: string, args: unknown[]) => ipcRenderer.invoke('api', method, args),
  native: (method: string, args: unknown[]) => ipcRenderer.invoke('native', method, args),
  onMenu: (fn: (cmd: string) => void) => { ipcRenderer.on('menu', (_, cmd) => fn(cmd)) },
})
