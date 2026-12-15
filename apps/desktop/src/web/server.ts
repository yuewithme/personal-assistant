import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createReadStream, statSync, statfsSync } from 'node:fs'
import { extname, join } from 'node:path'
import { PersonalAssistantVault, SyncEngine } from '@assistant/core'
import { createActions } from '../main/actions'
import { Documents, safePath } from '../main/files'
import { webActions } from './wire'

const origin = new URL(process.env.PUBLIC_ORIGIN!).origin
const root = '/data/PersonalAssistantVault'
const vault = new PersonalAssistantVault(root)
const unavailable = (): never => { throw new Error('请在 Windows 客户端操作') }
let clipboard = ''
const actions = createActions(vault, new SyncEngine(vault), new Documents(vault), {
  changed() {}, copy(text) { clipboard = text }, quick: unavailable, dismiss: unavailable,
  pair: unavailable, mail: unavailable, sync: unavailable, status: unavailable,
})
const downloads = new Set(['personal-assistant-windows.zip', 'personal-assistant-android.apk'])
const clients = new Set<ServerResponse>()
const readOnly = new Set(['workbench','search','preview','openProject','openDoc','copyBaseline'])
const events = setInterval(() => {
  for (const client of clients) client.write(': keep-alive\n\n')
}, 25000)
events.unref()
const rates = new Map<string, number>()
setInterval(() => rates.clear(), 60000).unref()
const mime: Record<string, string> = {
  '.js':'text/javascript', '.css':'text/css', '.html':'text/html; charset=utf-8', '.svg':'image/svg+xml',
  '.woff':'font/woff', '.woff2':'font/woff2', '.ttf':'font/ttf', '.ico':'image/x-icon',
  '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.gif':'image/gif', '.webp':'image/webp', '.avif':'image/avif',
  '.bmp':'image/bmp', '.png':'image/png', '.opus':'audio/ogg', '.ogg':'audio/ogg', '.mp3':'audio/mpeg',
  '.wav':'audio/wav', '.m4a':'audio/mp4', '.apk':'application/vnd.android.package-archive', '.zip':'application/zip',
}

function file(req: IncomingMessage, res: ServerResponse, path: string) {
  const { size } = statSync(path)
  res.setHeader('Content-Type', mime[extname(path).toLowerCase()] ?? 'application/octet-stream')
  res.setHeader('Accept-Ranges', 'bytes')
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '')
  const start = Number(range?.[1] || 0), end = Math.min(size - 1, Number(range?.[2] || size - 1))
  if (range && (start > end || !Number.isSafeInteger(start))) {
    res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end()
    return
  }
  if (range) {
    res.statusCode = 206
    res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
  }
  res.setHeader('Content-Length', end - start + 1)
  if (req.method === 'HEAD' || !size) return res.end()
  const stream = createReadStream(path, { start, end })
  res.on('close', () => stream.destroy())
  stream.on('error', () => res.destroy()).pipe(res)
}

async function read(req: IncomingMessage, limit: number) {
  const chunks: Buffer[] = []
  let length = 0
  for await (const part of req) {
    length += part.length
    if (length > limit) throw new Error('内容超过大小限制')
    chunks.push(part)
  }
  return Buffer.concat(chunks)
}


async function handle(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
  const path = (req.url ?? '').split('?')[0]
  const get = req.method === 'GET' || req.method === 'HEAD'
  if (!get && (req.method !== 'POST' || req.headers.origin !== origin)) return res.writeHead(403).end()
  res.setHeader('X-Robots-Tag','noindex, nofollow')
  if (get && path === '/events') {
    if (clients.size >= 128) return res.writeHead(503).end()
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform'})
    res.write(': connected\n\n')
    clients.add(res)
    res.on('close',()=>clients.delete(res))
    return
  }
  if (get) {
    if (path === '/login') return res.writeHead(303,{ Location:'./' }).end()
    if (path === '/') return file(req,res,join(__dirname,'ui/index.html'))
    if (/^\/assets\/[\w.+~-]+\.(js|css|woff2?|ttf|svg|png|webp|ico)$/.test(path)) {
      res.setHeader('Cache-Control','private, max-age=86400, immutable')
      return file(req,res,join(__dirname,'ui',path))
    }
    if (path.startsWith('/media/assets/')) return file(req,res,safePath(root,'assets',decodeURIComponent(path.slice(7))))
    if (path.startsWith('/downloads/') && downloads.has(path.slice(11))) {
      const name = path.slice(11)
      res.setHeader('Content-Disposition','attachment; filename="'+name+'"')
      return file(req,res,join('/downloads',name))
    }
    return res.writeHead(404).end()
  }
  const action = webActions.find(a => path === '/api/'+a)
  if (!action) return res.writeHead(404).end()
  if (req.headers['content-type'] !== 'application/json') return res.writeHead(415).end()
  const writer = !readOnly.has(action)
  if (writer) {
    const address = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',').at(-1)!.trim()
    const count = (rates.get(address) ?? 0) + 1
    rates.set(address, count)
    if (count > 120) return res.writeHead(429).end('{"error":"操作过于频繁，请稍后再试"}')
    const fs = statfsSync('/data')
    if (fs.bavail * fs.bsize < 2 * 1024 ** 3) return res.writeHead(507).end('{"error":"服务器可用空间不足"}')
  }
  const upload = action === 'attach' || action === 'importExcel'
  const args = JSON.parse((await read(req, (upload ? 48 : 16)*1024*1024)).toString(), (key,v) => {
    if (['__proto__','prototype','constructor'].includes(key)) throw new Error('无效字段')
    return v
  })
  if (!Array.isArray(args) || args.length > 8) return res.writeHead(400).end()
  if (upload) {
    if (typeof args[1] !== 'string') return res.writeHead(400).end()
    args[1] = Buffer.from(args[1], 'base64')
  }
  if (action === 'manage' && args[0]?.action === 'locate') return res.writeHead(400).end()
  const result = Reflect.apply(actions[action], actions, args.map(x => x === null ? undefined : x))
  const value = action === 'copyBaseline' ? clipboard : await result
  if (action === 'copyBaseline') clipboard = ''
  if (writer) {
    const from = String(req.headers['x-workbench-tab'] ?? '')
    const sender = /^[0-9a-f-]{36}$/.test(from) ? from : 'server'
    for (const client of clients) client.write('data: '+sender+'\n\n')
  }
  if (action === 'workbench') {
    for (const task of value.todos) if (task.remindTime && !task.completed) task.receiptLabel = '已保存到网页端 · 未设置手机闹钟'
  }
  res.writeHead(200,{ 'Content-Type':'application/json' }).end(JSON.stringify({ value }))
}

async function start() {
  await actions.initialize()
  const server = createServer((req,res) => {
    handle(req,res).catch(error => {
      if (res.headersSent) return res.destroy()
      const message = String(error?.message ?? '')
      const safe = /^[\u4e00-\u9fa5][^\/\\\n]{0,100}$/.test(message) ? message : '操作失败，请检查输入或刷新后重试'
      res.writeHead(400,{'Content-Type':'application/json'}).end(JSON.stringify({error:safe}))
    })
  })
  server.listen(8080, '0.0.0.0')
  process.once('SIGTERM', () => {
    for (const client of clients) client.end()
    server.close(() => vault.close())
  })
}
void start()
