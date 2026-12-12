import { createHash } from 'node:crypto'
import { closeSync, existsSync, linkSync, lstatSync, mkdirSync, openSync, readSync, readdirSync,
  renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export interface Asset {
  path: string
  hash: string
  size: number
}

const CHUNK = 64 * 1024

function digest(path: string) {
  const hash = createHash('sha256')
  const fd = openSync(path, 'r')
  try {
    const buffer = Buffer.alloc(CHUNK)
    let n: number
    while ((n = readSync(fd, buffer, 0, CHUNK, null))) hash.update(buffer.subarray(0, n))
    return hash.digest('hex')
  } finally {
    closeSync(fd)
  }
}

export class AssetTransfer {
  private readonly files = new Map<string, Asset>()
  private readonly byHash = new Map<string, string>()

  constructor(private readonly root: string) {
    this.scan('assets')
  }

  private scan(dir: string) {
    const path = join(this.root, dir)
    if (lstatSync(path).isSymbolicLink()) throw new Error('附件目录不得为链接')
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const rel = dir + '/' + entry.name
      if (entry.isDirectory()) this.scan(rel)
      else if (entry.isFile()) {
        const full = join(this.root, rel)
        const file = { path: rel, hash: digest(full), size: lstatSync(full).size }
        this.files.set(rel, file)
        this.byHash.set(file.hash, full)
      }
    }
  }

  list() {
    return [...this.files.values()]
  }

  read(file: Asset, offset: number) {
    const source = this.files.get(file.path)
    if (!source || source.hash !== file.hash || !Number.isSafeInteger(offset) || offset < 0 || offset >= source.size) {
      throw new Error('无效附件请求')
    }
    const fd = openSync(join(this.root, source.path), 'r')
    try {
      const buffer = Buffer.alloc(Math.min(CHUNK, source.size - offset))
      const n = readSync(fd, buffer, 0, buffer.length, offset)
      if (!n) throw new Error('附件已变更')
      return buffer.subarray(0, n).toString('base64')
    } finally {
      closeSync(fd)
    }
  }

  // Both a new offer and a resumed chunk use the actual partial file length.
  receive(file: Asset, offset?: number, data?: string) {
    const parts = file.path.split('/')
    if (parts.length < 2 || parts[0] !== 'assets' || parts.some(p => !p || /[\\:\0]|[. ]$/.test(p)) ||
        !/^[0-9a-f]{64}$/.test(file.hash) || !Number.isSafeInteger(file.size) || file.size < 0) {
      throw new Error('无效附件路径或摘要')
    }
    let dest = this.root
    for (const part of parts.slice(0, -1)) {
      dest = join(dest, part)
      if (!existsSync(dest)) mkdirSync(dest)
      if (lstatSync(dest).isSymbolicLink()) throw new Error('禁止经链接写入附件')
    }
    dest = join(dest, parts.at(-1)!)
    if (existsSync(dest)) {
      if (!lstatSync(dest).isFile() || digest(dest) !== file.hash) throw new Error('附件同名冲突')
      return file.size
    }
    const existing = this.byHash.get(file.hash)
    if (existing) {
      linkSync(existing, dest)
      return file.size
    }
    const temp = join(this.root, '.assistant', file.hash + '.part')
    const size = existsSync(temp) ? lstatSync(temp).size : 0
    if (existsSync(temp) && !lstatSync(temp).isFile()) throw new Error('无效续传文件')
    const bytes = data ? Buffer.from(data, 'base64') : Buffer.alloc(0)
    if ((offset !== undefined && offset !== size) || bytes.length > CHUNK || size + bytes.length > file.size) {
      throw new Error('附件分块偏移不匹配')
    }
    if (bytes.length || !file.size) writeFileSync(temp, bytes, { flag: 'a' })
    const next = size + bytes.length
    if (next === file.size) {
      if (digest(temp) !== file.hash) {
        unlinkSync(temp)
        throw new Error('附件 SHA-256 校验失败')
      }
      renameSync(temp, dest)
      this.byHash.set(file.hash, dest)
    }
    return next
  }
}
