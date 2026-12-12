import { BrowserWindow, nativeImage, screen } from 'electron'
import { join } from 'node:path'
import koffi from 'koffi'

const user = koffi.load('user32.dll')
const foreground = user.func('uintptr_t __stdcall GetForegroundWindow()')
const activate = user.func('int __stdcall SetForegroundWindow(uintptr_t hwnd)')
const valid = user.func('int __stdcall IsWindow(uintptr_t hwnd)')
const displaySizes = user.func('long __stdcall GetDisplayConfigBufferSizes(uint32_t flags, _Out_ uint32_t *paths, _Out_ uint32_t *modes)')

export function projecting() {
  // Cloned monitors can share one logical Electron display but occupy two physical display paths.
  const paths = [0], modes = [0]
  return screen.getAllDisplays().length > 1 || (displaySizes(2, paths, modes) === 0 && paths[0] > 1)
}

export function previousWindow() {
  const local = BrowserWindow.getFocusedWindow()
  const hwnd = foreground()
  return () => {
    if (local && !local.isDestroyed()) local.focus()
    else if (hwnd && valid(hwnd)) activate(hwnd)
  }
}

export function trayIcon() {
  const pixels = Buffer.alloc(32 * 32 * 4)
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    if (Math.hypot(x - 15.5, y - 15.5) > 15.6) continue
    const tick = x > 6 && x < 26 && Math.abs(y - (x < 14 ? x + 7 : 35 - x)) < 2.5
    pixels.writeUInt32LE(tick ? 0xffffffff : 0xff137660, (y * 32 + x) * 4)
  }
  return nativeImage.createFromBitmap(pixels, { width: 32, height: 32 })
}

export function makeWindow(quick: boolean) {
  const window = new BrowserWindow({
    title: '个人助理', show: false, icon: trayIcon(), autoHideMenuBar: true,
    backgroundColor: quick ? '#ffffff' : '#f8f9f7',
    ...(quick ? { width: 620, height: 158, frame: false, alwaysOnTop: true, skipTaskbar: true, resizable: false }
      : { width: 1320, height: 860, minWidth: 970, minHeight: 660 }),
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false,
      sandbox: true, webSecurity: true, backgroundThrottling: !quick,
    },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', event => event.preventDefault())
  window.webContents.on('will-attach-webview', event => event.preventDefault())
  return window
}
