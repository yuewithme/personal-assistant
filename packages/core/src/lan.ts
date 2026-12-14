import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { networkInterfaces } from 'node:os'
import { Bonjour } from 'bonjour-service'
import QRCode from 'qrcode'
import WebSocket, { WebSocketServer } from 'ws'
import type { AndroidRelease } from './androidRelease'
import { AssetTransfer, type Asset } from './assets'
import { fingerprint, seal, unseal } from './crypto'
import type { SyncEngine } from './sync'
import type { DeviceStatus, SyncEnvelope, SyncTransport } from './types'

const SERVICE = 'personal-secretary'
export interface PairingPayload {
  addresses: string[]
  code: string
  fingerprint: string
}

type Request =
  | { type: 'androidUpdate', watch?: boolean }
  | { type: 'androidChunk', sha256: string, offset: number }
  | { type: 'auth', code?: string, name: string, platform: DeviceStatus['platform'] }
  | { type: 'sync', frame: SyncEnvelope }
  | { type: 'bootstrap' | 'list' }
  | { type: 'read', file: Asset, offset: number }
  | { type: 'write', file: Asset, offset?: number, data?: string }

type Rpc = <T>(request: Request) => Promise<T>
type Bootstrap = ReturnType<SyncEngine['exportActiveBootstrapSnapshot']>
type Progress = { signal?: AbortSignal, onProgress?: (file: Asset, bytes: number) => void }

function reply(socket: WebSocket) {
  return new Promise<Buffer>((resolve, reject) => {
    const timer = setTimeout(() => fail(new Error('局域网响应超时')), 15_000)
    const cleanup = () => {
      clearTimeout(timer)
      socket.off('message', receive).off('close', closed).off('error', fail).off('unexpected-response', refused)
    }
    function receive(data: Buffer) { cleanup(); resolve(data) }
    function fail(error: Error) { cleanup(); reject(error) }
    function closed() { fail(new Error('局域网连接已断开')) }
    function refused(_: unknown, response: import('node:http').IncomingMessage) {
      let message = ''
      response.on('data', chunk => { message += chunk.toString().slice(0, 128) })
      response.on('end', () => fail(new Error(response.statusCode + ' ' + message)))
    }
    socket.once('message', receive).once('close', closed).once('error', fail).once('unexpected-response', refused)
  })
}

export class LanDirectTransport implements SyncTransport {
  private release?: AndroidRelease
  private readonly subscribers = new Set<() => void>()

  setAndroidRelease(release: AndroidRelease) {
    if (this.release && this.release.info.versionCode >= release.info.versionCode) return
    this.release = release
    for (const notify of this.subscribers) notify()
  }

  private server?: WebSocketServer
  private bonjour?: Bonjour
  private addresses: string[] = []
  private readonly endpoints = new Map<string, string>()
  private invitation?: { code: string, expires: number }

  constructor(readonly engine: SyncEngine) {}

  async start(host = '0.0.0.0', port = 0) {
    if (this.server) throw new Error('已启动局域网服务')
    const server = this.server = new WebSocketServer({
      host, port, perMessageDeflate: false,
      verifyClient: ({ req }, done) => {
        try {
          this.engine.assertAllowed(String(req.headers['x-device-id'] ?? ''), String(req.headers['x-public-key'] ?? ''))
          done(true)
        } catch (err) {
          done(false, 403, String(err).includes('DEVICE_REVOKED') ? 'DEVICE_REVOKED' : 'INVALID_DEVICE')
        }
      },
    })
    server.on('connection', (socket, req) => {
      socket.on('error', () => socket.terminate())
      try {
        this.serve(socket, String(req.headers['x-device-id']), String(req.headers['x-public-key']))
      } catch { socket.close(1008) }
    })
    await once(server, 'listening')
    const address = server.address()
    if (typeof address !== 'object' || !address) throw new Error('无法绑定局域网地址')
    const hosts = host === '0.0.0.0' ? Object.values(networkInterfaces()).flat()
      .filter(n => n && !n.internal && n.family === 'IPv4').map(n => n!.address) : [host]
    this.addresses = hosts.map(ip => `ws://${ip}:${address.port}`)
    if (host !== '127.0.0.1') {
      this.bonjour ??= new Bonjour()
      this.bonjour.publish({ name: this.engine.identity.device_id, type: SERVICE, protocol: 'tcp', port: address.port })
    }
    return this.addresses
  }

  discover(onFound: (id: string, address: string) => void) {
    this.bonjour ??= new Bonjour()
    const browser = this.bonjour.find({ type: SERVICE, protocol: 'tcp' }, service => {
      const ip = service.addresses?.find(a => !a.includes(':'))
      if (!ip || service.name === this.engine.identity.device_id) return
      const address = `ws://${ip}:${service.port}`
      this.endpoints.set(service.name, address)
      onFound(service.name, address)
    })
    return () => browser.stop()
  }

  async createPairingCode() {
    if (!this.addresses.length) throw new Error('没有可用的局域网端点')
    const code = randomBytes(24).toString('base64url')
    this.invitation = { code, expires: Date.now() + 120_000 }
    const payload = { addresses: this.addresses, fingerprint: this.engine.fingerprint, code }
    return { payload, svg: await QRCode.toString(JSON.stringify(payload), { type: 'svg' }) }
  }

  private serve(socket: WebSocket, id: string, publicKey: string) {
    const nonce = randomBytes(32)
    const key = this.engine.sessionKey(publicKey, nonce)
    socket.send(JSON.stringify({ identity: this.engine.identity, nonce: nonce.toString('base64') }))
    let counter = 0
    let authenticated = false
    let synced = false
    let files: AssetTransfer | undefined
    const timeout = setTimeout(() => socket.terminate(), 10_000)
    socket.on('close', () => clearTimeout(timeout))
    let event = 0
    const notify = () => {
      try {
        if (this.engine.requirePeer(id).public_key_b64 !== publicKey) throw new Error()
        const bytes = Buffer.from(JSON.stringify(this.release!.info))
        socket.send(seal(key, bytes, 'update/' + event++))
      } catch { socket.close(1008) }
    }
    socket.on('close', () => this.subscribers.delete(notify))
    const handle = (request: Request) => {
      this.engine.assertAllowed(id, publicKey)
      if (!authenticated && request.type === 'auth') {
        if (request.code !== undefined) {
          if (!this.invitation || this.invitation.expires <= Date.now() || request.code !== this.invitation.code) {
            throw new Error('配对码无效或已过期')
          }
          this.invitation = undefined
          this.engine.registerPeer({ device_id: id, device_name: request.name, platform: request.platform,
            public_key_b64: publicKey, status: 'ACTIVE' })
        }
        authenticated = true
        clearTimeout(timeout)
        if (this.engine.requirePeer(id).public_key_b64 !== publicKey) throw new Error('设备公钥不匹配')
        return this.engine.identity
      }
      if (!authenticated || this.engine.requirePeer(id).public_key_b64 !== publicKey) throw new Error('未授权')
      if (request.type === 'androidUpdate' || request.type === 'androidChunk') {
        if (this.engine.requirePeer(id).platform !== 'ANDROID') throw new Error('仅手机可用')
        if (request.type === 'androidUpdate') {
          if (request.watch) this.subscribers.add(notify)
          return this.release?.info ?? null
        }
        if (!this.release) throw new Error('没有可用安装包')
        return this.release.read(request.sha256, request.offset).toString('base64')
      }
      if (request.type === 'bootstrap') return this.engine.exportActiveBootstrapSnapshot()
      if (request.type === 'sync') {
        this.engine.receiveEnvelope(request.frame, id)
        synced = true
        const frame = this.engine.buildEnvelope(id)
        return this.release && this.engine.requirePeer(id).platform === 'ANDROID'
          ? { ...frame, androidUpdate: this.release.info } : frame
      }
      if (!synced) throw new Error('先同步操作')
      files ??= new AssetTransfer(this.engine.vault.vaultPath)
      switch (request.type) {
        case 'list': return files.list()
        case 'read': return files.read(request.file, request.offset)
        case 'write': return files.receive(request.file, request.offset, request.data)
        default: throw new Error('无效请求')
      }
    }
    socket.on('message', (data: Buffer) => {
      const seq = counter++
      try {
        const request = JSON.parse(unseal(key, data, 'request/' + seq).toString())
        socket.send(seal(key, Buffer.from(JSON.stringify(handle(request))), 'response/' + seq))
      } catch (err) {
        socket.send(seal(key, Buffer.from(JSON.stringify({ error: String(err) })), 'response/' + seq))
        socket.close(1008)
      }
    })
  }

  private async connect<T>(address: string, pin: string, code: string | undefined, run: (rpc: Rpc, peer: DeviceStatus) => Promise<T>) {
    const self = this.engine.identity
    const socket = new WebSocket(address, { handshakeTimeout: 5000, perMessageDeflate: false,
      headers: { 'x-device-id': self.device_id, 'x-public-key': self.public_key_b64 } })
    socket.on('error', () => socket.terminate())
    try {
      const hello = JSON.parse((await reply(socket)).toString())
      const peer: DeviceStatus = hello.identity
      if (fingerprint(peer.public_key_b64) !== pin) throw new Error('公钥指纹不匹配')
      this.engine.assertAllowed(peer.device_id, peer.public_key_b64)
      const key = this.engine.sessionKey(peer.public_key_b64, Buffer.from(hello.nonce, 'base64'))
      let count = 0
      const rpc: Rpc = async request => {
        const seq = count++
        socket.send(seal(key, Buffer.from(JSON.stringify(request)), 'request/' + seq))
        const value = JSON.parse(unseal(key, await reply(socket), 'response/' + seq).toString())
        if (value?.error) throw new Error(value.error)
        return value
      }
      const verified = await rpc<DeviceStatus>({ type: 'auth', code, name: self.device_name, platform: self.platform })
      if (verified.public_key_b64 !== peer.public_key_b64 || verified.device_id !== peer.device_id) throw new Error('设备身份不匹配')
      return await run(rpc, verified)
    } finally {
      socket.terminate()
    }
  }

  async pair(payload: PairingPayload) {
    let failure: unknown
    for (const endpoint of payload.addresses) {
      try {
        return await this.connect(endpoint, payload.fingerprint, payload.code, async (_, peer) => {
          this.engine.registerPeer(peer)
          this.endpoints.set(peer.device_id, endpoint)
          return peer.device_id
        })
      } catch (err) { failure = err }
    }
    throw failure ?? new Error('无可用端点')
  }

  private withPeer<T>(id: string, run: (rpc: Rpc) => Promise<T>) {
    const peer = this.engine.requirePeer(id)
    const address = this.endpoints.get(id)
    if (!address) throw new Error('尚未发现设备')
    return this.connect(address, fingerprint(peer.public_key_b64), undefined, run)
  }

  pullBootstrap(id: string) {
    return this.withPeer(id, rpc => rpc<Bootstrap>({ type: 'bootstrap' }))
  }

  async sync(id: string, options: Progress = {}) {
    await this.withPeer(id, async rpc => {
      let outgoing = this.engine.buildEnvelope(id)
      for (;;) {
        const incoming = await rpc<SyncEnvelope>({ type: 'sync', frame: outgoing })
        this.engine.receiveEnvelope(incoming, id)
        if (!incoming.ops.length && !incoming.missingPeerSeqRanges?.length && !outgoing.ops.length) break
        outgoing = this.engine.buildEnvelope(id)
      }
      const files = new AssetTransfer(this.engine.vault.vaultPath)
      for (const file of files.list()) {
        let offset = await rpc<number>({ type: 'write', file })
        while (offset < file.size) {
          options.signal?.throwIfAborted()
          offset = await rpc<number>({ type: 'write', file, offset, data: files.read(file, offset) })
          options.onProgress?.(file, offset)
        }
      }
      for (const file of await rpc<Asset[]>({ type: 'list' })) {
        let offset = files.receive(file)
        while (offset < file.size) {
          options.signal?.throwIfAborted()
          const data = await rpc<string>({ type: 'read', file, offset })
          offset = files.receive(file, offset, data)
          options.onProgress?.(file, offset)
        }
      }
    })
  }

  async close() {
    this.invitation = undefined
    this.addresses = []
    if (this.bonjour) {
      const service = this.bonjour
      await new Promise<void>(resolve => service.unpublishAll(() => service.destroy(resolve)))
      this.bonjour = undefined
    }
    if (this.server) {
      for (const client of this.server.clients) client.terminate()
      await new Promise<void>(resolve => this.server!.close(() => resolve()))
      this.server = undefined
    }
  }
}
