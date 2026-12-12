import { contextBridge, ipcRenderer } from 'electron'
import { mainActions, quickActions, type Notice } from './shared'

const allow = location.pathname.endsWith('/capture.html') ? quickActions : mainActions
const actions = Object.fromEntries(allow.map(key => [key, (...args: unknown[]) => ipcRenderer.invoke('desk:' + key, ...args)]))
contextBridge.exposeInMainWorld('assistant', {
  ...actions,
  onNotice(fn: (value: Notice) => void) {
    const listener = (_: Electron.IpcRendererEvent, data: Notice) => fn(data)
    ipcRenderer.on('desk:notice', listener)
    return () => { ipcRenderer.off('desk:notice', listener) }
  },
})
