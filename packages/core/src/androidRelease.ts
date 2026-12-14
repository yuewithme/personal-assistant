import { createHash, randomBytes } from 'node:crypto'
import { closeSync, createReadStream, lstatSync, openSync, readSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import type { WebDAVClient } from 'webdav'
import { seal, unseal } from './crypto'
import type { SyncEngine } from './sync'

export interface AndroidUpdate {
  versionCode: number
  versionName: string
  notes: string
  sha256: string
  size: number
}
const CHUNK = 256 * 1024
const DIR = '/secretary_updates'
const hash = (data: string) => createHash('sha256').update(data).digest('hex')

export class AndroidRelease {
  private constructor(private readonly apk: string, readonly info: AndroidUpdate) {}

  static async load(directory: string) {
    const meta = join(directory, 'latest.json')
    if (!lstatSync(meta, { throwIfNoEntry: false })?.isFile()) return
    const { versionCode, versionName, notes, sha256, size } = JSON.parse(await readFile(meta, 'utf8'))
    if (!Number.isSafeInteger(versionCode) || versionCode < 1 || typeof versionName !== 'string' ||
        !versionName || versionName.length > 60 || typeof notes !== 'string' || notes.length > 1000 ||
        !/^[a-f0-9]{64}$/.test(sha256) || !Number.isSafeInteger(size) || size < 1 || size > 512 * 1024 ** 2) {
      throw new Error('无效的安卓版本信息')
    }
    const apk = join(directory, sha256 + '.apk')
    const file = lstatSync(apk)
    if (!file.isFile() || file.size !== size) throw new Error('安卓安装包不完整')
    const digest = createHash('sha256')
    for await (const part of createReadStream(apk)) digest.update(part)
    if (digest.digest('hex') !== sha256) throw new Error('安卓安装包校验失败')
    return new AndroidRelease(apk, { versionCode, versionName, notes, sha256, size })
  }

  read(sha256: string, offset: number) {
    if (sha256 !== this.info.sha256 || !Number.isSafeInteger(offset) || offset < 0 || offset >= this.info.size) {
      throw new Error('安装包已更新，请重新检查')
    }
    const fd = openSync(this.apk, 'r')
    try {
      const bytes = Buffer.alloc(Math.min(CHUNK, this.info.size - offset))
      if (readSync(fd, bytes, 0, bytes.length, offset) !== bytes.length) throw new Error('安装包不完整')
      return bytes
    } finally { closeSync(fd) }
  }

  // Large packages are kept separate from the 64 KiB, delete-on-delivery operation mailbox.
  // Every phone has a different encryption key and opaque path. Publish the pointer last.
  async deliver(client: WebDAVClient, engine: SyncEngine, id: string) {
    const peer = engine.requirePeer(id)
    if (peer.platform !== 'ANDROID') return
    const tag = hash(peer.public_key_b64 + '.' + engine.identity.public_key_b64)
    const pointer = DIR + '/' + tag + '.bin'
    const aad = 'android-update/' + tag
    const { size, sha256 } = this.info
    const previous = await client.getFileContents(pointer, { format: 'binary', signal: AbortSignal.timeout(10000) })
      .catch(err => { if (err.status !== 404) throw err })
    let old: AndroidUpdate | undefined
    if (previous) {
      const bytes = Buffer.from(previous as Uint8Array)
      const { key } = engine.mailboxKey(id, bytes.subarray(0, 32))
      old = JSON.parse(unseal(key, bytes.subarray(32), aad).toString())
      if (old && old.versionCode >= this.info.versionCode) return
    } else {
      await client.createDirectory(DIR, { signal: AbortSignal.timeout(10000) }).catch(err => {
        if (err.status !== 405) throw err
      })
    }
    const { key, salt } = engine.mailboxKey(id, randomBytes(32))
    const path = (digest: string) => DIR + '/' + hash(tag + digest) + '.bin'
    function *pack(release: AndroidRelease) {
      yield salt
      for (let offset = 0; offset < size; offset += CHUNK) {
        engine.requirePeer(id)
        yield seal(key, release.read(sha256, offset), aad + '/' + sha256 + '/' + offset)
      }
    }
    const length = 32 + size + 28 * Math.ceil(size / CHUNK)
    const stored = await client.putFileContents(path(sha256), Readable.from(pack(this)), {
      headers: { 'Content-Length': String(length) }, signal: AbortSignal.timeout(15 * 60_000),
    })
    if (!stored) throw new Error('安装包上传失败')
    engine.requirePeer(id)
    const offer = Buffer.concat([salt, seal(key, Buffer.from(JSON.stringify(this.info)), aad)])
    if (!await client.putFileContents(pointer, offer, { signal: AbortSignal.timeout(10000) })) throw new Error('更新通知上传失败')
    if (old && old.sha256 !== sha256 && /^[a-f0-9]{64}$/.test(old.sha256)) {
      await client.deleteFile(path(old.sha256), { signal: AbortSignal.timeout(10000) }).catch(() => {})
    }
  }
}
