import { mkdirSync, realpathSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, clipboard, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, net, protocol, screen, session, shell, Tray } from 'electron'
import { watch } from 'chokidar'
import { AndroidRelease, LanDirectTransport, PersonalAssistantVault, SyncEngine, WebDavEncryptedMailboxTransport } from '@assistant/core'
import { mainActions, quickActions, shortcuts, type Mode, type Notice } from '../shared'
import { allowed, createActions } from './actions'
import { Documents, safePath } from './files'
import { credentials } from './credentials'
import { makeWindow, previousWindow, trayIcon } from './windows'

const origin = 'assistant-ui://desk/'
let main: BrowserWindow | undefined
let tray: Tray | undefined
let quitting = false
protocol.registerSchemesAsPrivileged([
  { scheme: 'assistant-ui', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'vault-media', privileges: { standard: true, secure: true, stream: true } },
])

function bindResources(root: string) {
  // Univer uses the async HTML clipboard. Grant only the keyboard operation
  // that was just requested in the foreground workbench, never in capture.
  let clipboardGrant = '', until = 0
  app.on('web-contents-created', (_, web) => {
    web.on('before-input-event', (_, input) => {
      if (web !== main?.webContents || input.type !== 'keyDown') return
      const key = input.key.toLowerCase()
      clipboardGrant = input.control && !input.alt && ['v', 'c', 'x'].includes(key)
        ? key === 'v' ? 'clipboard-read' : 'clipboard-sanitized-write' : ''
      until = Date.now() + 1000
    })
  })
  const granted = (web: Electron.WebContents | null, permission: string) =>
    permission === clipboardGrant && Date.now() < until && web === main?.webContents &&
    web.isFocused() && web.getURL() === origin + 'index.html'
  session.defaultSession.setPermissionRequestHandler((web, permission, respond) => respond(granted(web, permission)))
  session.defaultSession.setPermissionCheckHandler(granted)
  protocol.handle('assistant-ui', req => {
    const url = new URL(req.url)
    if (url.host !== 'desk' || !/^\/(index\.html|capture\.html|assets\/[\w.+~-]+\.(js|css|woff2?|ttf|svg|png|webp|ico))$/.test(url.pathname)) {
      return new Response(null, { status: 404 })
    }
    return net.fetch(pathToFileURL(join(__dirname, 'ui', url.pathname)).href)
  })
  protocol.handle('vault-media', req => {
    try {
      const url = new URL(req.url)
      if (url.host !== 'local') throw new Error()
      const path = safePath(root, 'assets', decodeURIComponent(url.pathname.slice(1)))
      const range = req.headers.get('range')
      return net.fetch(pathToFileURL(path).href, { headers: range ? { Range: range } : {} })
    } catch { return new Response(null, { status: 403 }) }
  })
}

async function start() {
  const path = resolve(process.env.PERSONAL_ASSISTANT_VAULT || join(app.isPackaged ? app.getPath('documents')
    : resolve(app.getAppPath(), '../..'), 'PersonalAssistantVault'))
  mkdirSync(path, { recursive: true })
  const root = realpathSync(path)
  const userData = realpathSync(app.getPath('userData'))
  if ([root, userData].some((dir, i) => !relative(dir, i ? root : userData).startsWith('..' + sep) &&
      !/^[a-z]:/i.test(relative(dir, i ? root : userData)))) throw new Error('个人资料与凭据目录必须相互独立')
  bindResources(root)
  const keys = credentials(userData)
  const vault = new PersonalAssistantVault(root)
  const docs = new Documents(vault)
  const engine = new SyncEngine(vault, { privateKey: keys.privateKey, name: '我的电脑' })
  const lan = new LanDirectTransport(engine)
  let mailbox = new WebDavEncryptedMailboxTransport(engine, keys.config)
  let lanStatus = '正在启动'
  let restore: (() => void) | undefined
  let timer: NodeJS.Timeout | undefined
  let ready = false
  const failed: string[] = []
  const quick = makeWindow(true)
  const send = (win: BrowserWindow | undefined, message: Notice) => {
    if (win && !win.isDestroyed()) win.webContents.send('desk:notice', message)
  }
  const changed = () => send(main, { type: 'changed' })
  const dismiss = () => {
    clearTimeout(timer)
    // Windows permits the current foreground process to transfer focus. Hiding first loses that grant.
    if (quick.isFocused()) restore?.()
    quick.hide()
    restore = undefined
  }
  function showMain() {
    if (!main) {
      const win = main = makeWindow(false)
      win.once('ready-to-show', () => win.show())
      win.on('closed', () => { main = undefined })
      void win.loadURL(origin + 'index.html')
    } else {
      if (main.isMinimized()) main.restore()
      main.show()
      main.focus()
    }
  }
  function wake(mode: Mode) {
    const start = Date.now()
    if (!ready) return
    clearTimeout(timer)
    if (!quick.isFocused()) restore = previousWindow()
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
    quick.setBounds({ x: Math.round(area.x + (area.width - 620) / 2), y: Math.round(area.y + area.height * .26), width: 620, height: 158 })
    quick.show()
    quick.focus()
    send(quick, { type: 'open', mode, recent: actions.candidates(), start })
  }
  const releaseDir = resolve(process.env.ASSISTANT_ANDROID_RELEASES ||
    (app.isPackaged ? join(app.getPath('documents'), 'SecretaryReleases') : join(app.getAppPath(), '../android/releases')))
  const delivered = new Set<string>()
  let release: AndroidRelease | undefined
  let delivering = false
  async function deliverUpdates() {
    if (delivering || !keys.config.url || !release || !vault.db.open) return
    delivering = true
    const current = release, target = mailbox
    try {
      const ids = vault.db.prepare("SELECT device_id FROM paired_devices WHERE status='ACTIVE' AND platform='ANDROID'").pluck().all() as string[]
      for (const id of ids) {
        if (target !== mailbox || release !== current || !vault.db.open) break
        try {
          const token = current.info.sha256 + ':' + id + ':' + engine.requirePeer(id).public_key_b64
          if (delivered.has(token)) continue
          await target.publishUpdate(id, current)
          if (target === mailbox && release === current) delivered.add(token)
        } catch { /* 单台手机投递失败不影响其他设备，下轮重试。 */ }
      }
    } finally { delivering = false }
  }
  async function readRelease() {
    try {
      const next = await AndroidRelease.load(releaseDir)
      if (!next || (release && release.info.versionCode >= next.info.versionCode)) return
      release = next
      delivered.clear()
      lan.setAndroidRelease(next)
      void deliverUpdates()
    } catch { console.warn('安卓更新包校验失败，请重新发包') }
  }
  let releaseWatcher: ReturnType<typeof watch> | undefined
  const watchError = () => console.warn('无法监听安卓发包目录')
  try {
    mkdirSync(releaseDir, { recursive: true })
    releaseWatcher = watch(join(releaseDir, 'latest.json'), { followSymlinks: false })
    releaseWatcher.on('add', readRelease).on('change', readRelease).on('error', watchError)
  } catch { watchError() }
  let syncing = false
  async function sync() {
    if (syncing || !keys.config.url) return
    syncing = true
    try {
      const ids = vault.db.prepare("SELECT device_id FROM paired_devices WHERE status='ACTIVE'").pluck().all() as string[]
      for (const id of ids) await mailbox.sync(id)
      changed()
    } finally { syncing = false }
  }
  const actions = createActions(vault, engine, docs, {
    changed, copy: text=>clipboard.writeText(text), quick: wake, dismiss, locate: file => shell.showItemInFolder(file), sync,
    async pair() { return (await lan.createPairingCode()).svg },
    mail(config) {
      keys.save(config)
      mailbox = new WebDavEncryptedMailboxTransport(engine, keys.config)
      delivered.clear()
      void deliverUpdates()
      changed()
    },
    status: () => ({ lan: lanStatus, url: keys.config.url, username: keys.config.username, shortcuts: failed }),
  })
  await actions.initialize()
  for (const action of new Set([...mainActions, ...quickActions])) {
    ipcMain.handle('desk:' + action, async (event, ...args: unknown[]) => {
      const sender = event.sender === quick.webContents ? 'quick' : event.sender === main?.webContents ? 'main' : null
      const expected = origin + (sender === 'quick' ? 'capture.html' : 'index.html')
      if (!sender || !allowed(sender, action, event.senderFrame === event.sender.mainFrame) ||
          event.senderFrame?.url !== expected) throw new Error('无权限')
      const result = await Reflect.apply(actions[action], null, args)
      if (sender === 'quick' && action === 'capture') {
        dismiss()
        const data=args[0] as import('../shared').Capture
        if(data.category==='ledger')send(main,{type:'posted',text:data.text,id:result.recordId})
        if (result.until && result.target) {
          quick.setSize(620, 70)
          send(quick, { type: 'receipt', ...result, all: actions.targets() })
          quick.showInactive()
          timer = setTimeout(dismiss, Math.max(0, result.until - Date.now()))
        }
      }
      if (sender === 'quick' && action === 'reassign') dismiss()
      return result
    })
  }
  quick.on('close', e => { if (!quitting) { e.preventDefault(); dismiss() } })
  await quick.loadURL(origin + 'capture.html')
  ready = true
  for (const mode of ['reminder', 'note'] as const) {
    if (!globalShortcut.register(shortcuts[mode], () => wake(mode))) failed.push(shortcuts[mode])
  }
  tray = new Tray(trayIcon())
  tray.setToolTip('个人助理')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '打开工作台', click: showMain }, { label: '随手交代    Ctrl+Alt+R', click: () => wake('reminder') },
    { label: '学习速记    Ctrl+Alt+N', click: () => wake('note') }, { type: 'separator' },
    { label: '退出个人助理', click: () => app.quit() },
  ]))
  tray.on('click', showMain)
  app.on('second-instance', showMain)
  showMain()
  const watcher = watch([join(root, 'docs'), join(root, 'operations.jsonl'), join(root, 'memory/devices_status.json'), join(root, 'memory/sync_state.json')],
    { ignoreInitial: true, followSymlinks: false, awaitWriteFinish: { stabilityThreshold: 160, pollInterval: 50 } })
  watcher.on('all', (_, file) => {
    const path = relative(root, file).split(sep).join('/')
    if(path==='operations.jsonl' && vault.db.open)actions.reconcile()
    if (path.startsWith('docs/')) {
      if (!/\.md$/i.test(path)) { if (!path.endsWith('.tmp')) changed(); return }
      try { docs.refresh(path) } catch { return }
      send(main, { type: 'file', path })
    }
    changed()
  })
  const periodic = setInterval(() => {
    void sync().catch(() => {})
    void deliverUpdates()
  }, 60000)
  app.on('will-quit', () => {
    clearInterval(periodic)
    globalShortcut.unregisterAll()
    void watcher.close()
    void releaseWatcher?.close()
    void lan.close()
    vault.close()
    tray?.destroy()
  })
  try {
    await lan.start()
    lanStatus = '可配对'
  } catch { lanStatus = '不可用' }
  changed()
  void sync().catch(() => {})
}

app.on('before-quit', () => { quitting = true })
app.on('window-all-closed', () => {})
if (!app.requestSingleInstanceLock()) app.quit()
else app.whenReady().then(start).catch(error => {
  dialog.showErrorBox('个人助理启动失败', error.message)
  app.quit()
})
