import { createHash, randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import type { PersonalAssistantVault, VaultRecord } from '@assistant/core'
import { indexText } from '@assistant/core/src/database'

export function localPath(root: string, sub: 'docs' | 'projects' | 'assets' | '.trash', rel: string) {
  const parts = rel.split('/')
  if (parts[0] !== sub || parts.length < 2 || parts.some(p => !p || /[<>:"\\|?*\x00-\x1f]|[. ]$/.test(p) ||
      /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p))) throw new Error('无效路径')
  let path = root
  for (const part of parts) {
    path = join(path, part)
    if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('不能通过链接访问文件')
  }
  return path
}

export function safePath(root: string, sub: 'docs' | 'projects' | 'assets', rel: string) {
  const parts=rel.split('/')
  if (sub === 'docs' && !/\.md$/i.test(rel)) throw new Error('仅支持 Markdown 文档')
  if (sub === 'projects' && (parts.length !== 3 || parts[2] !== 'PROJECT_BRIEF.md')) throw new Error('仅可查看项目简报')
  if (sub === 'assets' && !/\.(png|jpe?g|webp|gif|avif|bmp|opus|ogg|mp3|wav|m4a)$/i.test(rel)) throw new Error('附件格式不支持')
  return localPath(root, sub, rel)
}

export function atomic(path: string, data: string | Buffer) {
  const tmp = path + '.' + randomUUID() + '.tmp'
  writeFileSync(tmp, data, { flag: 'wx' })
  renameSync(tmp, path)
}

export function documentList(root: string, folder = 'docs'): string[] {
  if (lstatSync(join(root, folder)).isSymbolicLink()) return []
  return readdirSync(join(root, folder), { withFileTypes: true }).flatMap(entry => {
    const path = folder + '/' + entry.name
    return entry.isDirectory() ? documentList(root, path) : entry.isFile() && /\.md$/i.test(path) ? [path] : []
  })
}

export const hash = (value: string) => createHash('sha256').update(value).digest('hex')
export class Documents {
  constructor(private readonly vault: PersonalAssistantVault) {}

  read(path: string) {
    const body = readFileSync(safePath(this.vault.vaultPath, 'docs', path), 'utf8')
    return { path, body, version: hash(body) }
  }

  refresh(path: string) {
    const file = safePath(this.vault.vaultPath, 'docs', path)
    indexText(this.vault.db, 'DOCUMENT', path, existsSync(file) ? path + '\n' + readFileSync(file, 'utf8') : null, true)
  }

  create(name: string) {
    const path = 'docs/' + name.trim().replace(/\.md$/i, '') + '.md'
    if (path.endsWith('/.md')) throw new Error('请填写文档名')
    const file = safePath(this.vault.vaultPath, 'docs', path)
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, '# ' + posix.basename(path, '.md') + '\n', { flag: 'wx' })
    this.refresh(path)
    return this.read(path)
  }

  save(path: string, version: string, body: string) {
    const disk = this.read(path)
    if (disk.version !== version) return { conflict: true as const, disk }
    if (body !== disk.body) {
      atomic(safePath(this.vault.vaultPath, 'docs', path), body)
      this.refresh(path)
    }
    return { conflict: false as const, disk: { path, body, version: hash(body) } }
  }

  append(path: string, row: VaultRecord) {
    const doc = this.read(path)
    const back = '[原始记录](assistant://record/' + encodeURIComponent(row.record_uid) + ')'
    if (doc.body.includes(back)) return
    const media = [row.asset_rel_path, row.audio_rel_path].filter((s): s is string => !!s).map(rel => {
      localPath(this.vault.vaultPath, 'assets', rel)
      const href = posix.relative(posix.dirname(path), rel).split('/').map(encodeURIComponent).join('/')
      return (rel === row.audio_rel_path ? '[原音]' : /\.(png|jpe?g|gif|bmp|avif|webp)$/i.test(rel)?'![截图]':'[附件]') + '(' + href + ')'
    })
    const note = [row.raw_text, row.ocr_text, ...media, back].filter(Boolean).join('\n\n')
    if (this.save(path, doc.version, doc.body + '\n\n' + note + '\n').conflict) throw new Error('文档已修改，请重新追加')
  }
}
