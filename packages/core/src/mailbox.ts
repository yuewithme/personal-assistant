import { randomBytes } from 'node:crypto'
import type { WebDAVClient } from 'webdav'
import type { AndroidRelease } from './androidRelease'
import { seal, unseal } from './crypto'
import type { SyncEngine } from './sync'
import type { SyncEnvelope, SyncTransport } from './types'

const DIR = '/secretary_mailbox'
const LIMIT = 64 * 1024
// Public HKDF salt, GCM nonce/tag, encrypted batch id/index/count.
const CAPACITY = LIMIT - 32 - 12 - 16 - 24 - 1
const timeout = () => ({ signal: AbortSignal.timeout(3000) })

interface MailboxConfig {
  url: string
  username?: string
  password?: string
}

interface Batch {
  parts: Map<number, Buffer>
  count: number
  paths: string[]
}

export class WebDavEncryptedMailboxTransport implements SyncTransport {
  private client?: WebDAVClient
  constructor(readonly engine: SyncEngine, private readonly config?: MailboxConfig) {}

  private async open() {
    if (!this.config?.url) return
    if (!this.client) {
      const { url, ...auth } = this.config
      const { createClient } = await import('webdav')
      this.client = createClient(url, { ...auth, maxContentLength: LIMIT })
    }
    return this.client
  }

  async publishUpdate(id: string, release: AndroidRelease) {
    const client = await this.open()
    if (client) await release.deliver(client, this.engine, id)
  }

  private *pack(peerId: string, frame: SyncEnvelope) {
    const { key, salt } = this.engine.mailboxKey(peerId)
    const body = Buffer.from(JSON.stringify(frame))
    const batch = randomBytes(16)
    const count = Math.ceil(body.length / CAPACITY)
    for (let i = 0; i < count; i++) {
      const header = Buffer.alloc(24)
      batch.copy(header)
      header.writeUInt32BE(i, 16)
      header.writeUInt32BE(count, 20)
      const plain = Buffer.concat([header, body.subarray(i * CAPACITY, (i + 1) * CAPACITY)])
      yield Buffer.concat([salt, seal(key, plain, JSON.stringify([frame.senderDeviceId, peerId]))])
    }
  }

  async send(peerId: string, frame?: SyncEnvelope) {
    const client = await this.open()
    if (!client) return 0
    const outgoing = frame ?? this.engine.buildEnvelope(peerId)
    const packets = this.pack(peerId, outgoing)
    let sent = 0
    try {
      await client.createDirectory(DIR, timeout())
    } catch (err) {
      if ((err as { status?: number }).status !== 405) return 0
    }
    for (const bytes of packets) {
      this.engine.requirePeer(peerId)
      const path = DIR + '/msg_' + Date.now() + '_' + randomBytes(16).toString('hex') + '.bin'
      const stored = await client.putFileContents(path, bytes, { ...timeout(), overwrite: false }).catch(() => false)
      if (!stored) break
      sent++
    }
    return sent
  }

  async pull(peerId: string) {
    const client = await this.open()
    if (!client) return 0
    this.engine.requirePeer(peerId)
    const files = await client.getDirectoryContents(DIR, { ...timeout(), details: false }).catch(() => [])
    const batches = new Map<string, Batch>()
    const accepted: { paths: string[], through: number }[] = []
    let deleted = 0
    for (const file of files) {
      if (!/^msg_\d+_[a-f0-9]+\.bin$/.test(file.basename) || file.size > LIMIT) continue
      const path = DIR + '/' + file.basename
      const data = await client.getFileContents(path, { ...timeout(), format: 'binary' }).catch(() => undefined)
      if (!data) continue
      const bytes = Buffer.from(data as Uint8Array)
      if (bytes.length > LIMIT || bytes.length < 84) continue
      const { key } = this.engine.mailboxKey(peerId, bytes.subarray(0, 32))
      let plain: Buffer
      try {
        plain = unseal(key, bytes.subarray(32), JSON.stringify([peerId, this.engine.vault.deviceId]))
      } catch {
        // The directory is shared by both directions. Never remove an unauthenticated file.
        continue
      }
      const token = plain.subarray(0, 16).toString('hex')
      const index = plain.readUInt32BE(16), count = plain.readUInt32BE(20)
      const batch: Batch = batches.get(token) ?? { parts: new Map(), count, paths: [] }
      if (index >= count || count !== batch.count) continue
      batches.set(token, batch)
      batch.parts.set(index, plain.subarray(24))
      batch.paths.push(path)
      if (batch.parts.size !== count) continue
      const body = Buffer.concat(Array.from({ length: count }, (_, i) => batch.parts.get(i)!))
      const frame: SyncEnvelope = JSON.parse(body.toString())
      const progress = this.engine.receiveEnvelope(frame, peerId)
      batches.delete(token)
      accepted.push({ paths: batch.paths, through: frame.ops.reduce((max, op) => Math.max(max, op.deviceSeq), 0) })
      // An out-of-order ciphertext stays available until all earlier operations have committed.
      for (const item of accepted) {
        if (item.through > progress.contiguousPeerSeq) continue
        for (const name of item.paths.splice(0)) {
          if (await client.deleteFile(name, timeout()).then(() => true, () => false)) deleted++
        }
      }
    }
    return deleted
  }

  async sync(peerId: string) {
    if (!this.config?.url) return
    const before = this.engine.vault.deviceSeq(peerId)
    await this.pull(peerId)
    const frame = this.engine.buildEnvelope(peerId)
    if (frame.ops.length || frame.missingPeerSeqRanges?.length || frame.contiguousPeerSeq !== before) {
      await this.send(peerId, frame)
    }
  }
}
