import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { LanDirectTransport, PersonalAssistantVault, rebuildIndexFromVault, scheduleState,
  SyncEngine, WebDavEncryptedMailboxTransport } from '../src'
import { unseal } from '../src/crypto'

let root: string
let pc: SyncEngine
let phone: SyncEngine
let server: LanDirectTransport
let client: LanDirectTransport
const vaults: PersonalAssistantVault[] = []
const future = Date.now() + 86400_000

function device(id: string) {
  const vault = new PersonalAssistantVault(join(root, id), id)
  vaults.push(vault)
  return new SyncEngine(vault, { platform: id === 'pc' ? 'WINDOWS' : 'ANDROID' })
}

beforeEach(async () => {
  const scratch = resolve(__dirname, '../../../scratch')
  mkdirSync(scratch, { recursive: true })
  root = mkdtempSync(join(scratch, 'sync-'))
  pc = device('pc')
  phone = device('phone')
  server = new LanDirectTransport(pc)
  client = new LanDirectTransport(phone)
  await server.start('127.0.0.1')
  const { payload, svg } = await server.createPairingCode()
  expect(svg).toContain('<svg')
  expect(Object.keys(payload).sort()).toEqual(['addresses', 'code', 'fingerprint'])
  expect(await client.pair(payload)).toBe('pc')
  await expect(client.pair(payload)).rejects.toThrow('配对码')
})

afterEach(async () => {
  await server.close()
  await client.close()
  for (const vault of vaults.splice(0)) if (vault.db.open) vault.close()
  rmSync(root, { recursive: true })
})

it('真实 WebSocket 先传操作再续传附件，哈希去重，手机回执与分叉裁决双向收敛', async () => {
  const project = pc.vault.saveProject({ slug: 'cabinet', name: '书柜' })
  const task = pc.vault.createReminder({ project_uid: project.project_uid, title: '改图', event_time_ms: future })
  const taskUid = task.task_uid
  pc.vault.createReminder({ title: '过期', event_time_ms: 1 })
  const snapshot = await client.pullBootstrap('pc')
  expect(snapshot.reminders.map(r => r.task_uid)).toEqual([taskUid])
  expect(snapshot.projects).toHaveLength(1)
  await client.sync('pc')
  expect(phone.vault.getReminder(taskUid)).toEqual(task)
  phone.vault.applyAlarmAck({ taskUid, scheduledOpId: task.latest_op_id, scheduleMode: 'EXACT',
    actualNotifyTimeMs: future, ackedAtMs: Date.now(), ackSeq: 1 })
  const bytes = randomBytes(160_000)
  for (const name of ['a.jpg', 'b.jpg']) writeFileSync(join(root, 'phone/assets', name), bytes)
  phone.vault.saveRecord({ source_type: 'SCREENSHOT', asset_rel_path: 'assets/a.jpg',
    project_uid: project.project_uid, ocr_text: '安装报价' })
  const cancel = new AbortController()
  await expect(client.sync('pc', { signal: cancel.signal, onProgress: () => cancel.abort() })).rejects.toThrow()
  expect(scheduleState(pc.vault.getReminder(taskUid)!)).toBe('EXACT_SCHEDULED')
  expect(pc.vault.search('安装报价')).toHaveLength(1)
  expect(readFileSync(join(root, 'pc/projects/cabinet/PROJECT_BRIEF.md'), 'utf8')).toContain('1 条')
  const progress: number[] = []
  await client.sync('pc', { onProgress: (_, n) => progress.push(n) })
  expect(progress[0]).toBe(131072)
  expect(readFileSync(join(root, 'pc/assets/a.jpg'))).toEqual(bytes)
  expect(statSync(join(root, 'pc/assets/a.jpg')).ino).toEqual(statSync(join(root, 'pc/assets/b.jpg')).ino)
  const base = { taskUid, baseOpId: task.latest_op_id, opType: 'RESCHEDULE' as const }
  const a = pc.vault.applyReminderOperation({ ...base, eventTimeMs: future + 1000 })
  const b = phone.vault.applyReminderOperation({ ...base, eventTimeMs: future + 2000 })
  await client.sync('pc')
  expect(scheduleState(phone.vault.getReminder(taskUid)!)).toBe('CONFLICT')
  const chosen = pc.vault.applyReminderOperation({ opType: 'RESOLVE_CONFLICT', taskUid, baseOpId: a.latest_op_id,
    eventTimeMs: future + 2000, resolvedOpIds: [a.latest_op_id, b.latest_op_id] })
  await client.sync('pc')
  expect(phone.vault.getReminder(taskUid)).toEqual(chosen)
})

async function mailbox() {
  const files = new Map<string, Buffer>()
  const http = createServer(async (req, res) => {
    const key = req.url!
    if (req.method === 'MKCOL') { res.writeHead(201).end(); return }
    if (req.method === 'PUT') {
      const parts = []
      for await (const chunk of req) parts.push(Buffer.from(chunk))
      files.set(key, Buffer.concat(parts))
      res.writeHead(201).end()
    } else if (req.method === 'PROPFIND') {
      const rows = [...files].reverse().map(([path, data]) => `<d:response><d:href>${path}</d:href>
        <d:propstat><d:prop><d:resourcetype/><d:getcontentlength>${data.length}</d:getcontentlength></d:prop>
        <d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('')
      res.writeHead(207, { 'Content-Type': 'application/xml' })
        .end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${rows}</d:multistatus>`)
    } else if (req.method === 'GET') res.end(files.get(key))
    else if (req.method === 'DELETE') { files.delete(key); res.writeHead(204).end() }
    else res.writeHead(404).end()
  })
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  const address = http.address()
  if (!address || typeof address === 'string') throw new Error('临时端口绑定失败')
  return { files, config: { url: 'http://127.0.0.1:' + address.port }, close() { http.close(); http.closeAllConnections() } }
}

it('信箱先到序号 2，直连补齐 1，重复帧幂等，大包分片验签后删除', async () => {
  const dav = await mailbox()
  try {
    const out = new WebDavEncryptedMailboxTransport(phone, dav.config)
    const inbox = new WebDavEncryptedMailboxTransport(pc, dav.config)
    const task = phone.vault.createReminder({ title: '不公开的事项', event_time_ms: future })
    const later = phone.vault.applyReminderOperation({ taskUid: task.task_uid, baseOpId: task.latest_op_id,
      opType: 'RESCHEDULE', eventTimeMs: future + 10_000 })
    const frame = phone.buildEnvelope('pc')
    await out.send('pc', { ...frame, ops: frame.ops.slice(1) })
    expect(dav.files.size).toBe(1)
    expect([...dav.files.values()][0].includes('不公开的事项')).toBe(false)
    expect(await inbox.pull('phone')).toBe(0)
    expect(pc.buildEnvelope('phone')).toMatchObject({ contiguousPeerSeq: 0, missingPeerSeqRanges: [[1, 1]] })
    expect(pc.vault.getReminder(task.task_uid)).toBeUndefined()
    phone.receiveEnvelope(pc.buildEnvelope('phone'))
    expect(phone.buildEnvelope('pc').ops.map(op => op.deviceSeq)).toEqual([1])
    await client.sync('pc')
    expect(pc.vault.getReminder(task.task_uid)).toEqual(later)
    expect(await inbox.pull('phone')).toBe(1)
    expect(dav.files.size).toBe(0)
    expect(pc.vault.deviceSeq('phone')).toBe(2)
    expect(pc.vault.db.prepare('SELECT count(*) FROM oplog.ops_log').pluck().get()).toBe(2)
    const note = phone.vault.saveRecord({ source_type: 'QUICK_NOTE', raw_text: '隐私文字'.repeat(12000) })
    expect(await out.send('pc')).toBeGreaterThan(1)
    for (const [path, data] of dav.files) {
      expect(path).toMatch(/^\/secretary_mailbox\/msg_\d+_[a-f0-9]+\.bin$/)
      expect(data.length).toBeLessThan(65536)
      expect(data.includes('隐私文字')).toBe(false)
    }
    const one = [...dav.files.values()][0]
    one[one.length - 1] ^= 1
    expect(await inbox.pull('phone')).toBe(0)
    one[one.length - 1] ^= 1
    expect(await inbox.pull('phone')).toBeGreaterThan(1)
    expect(dav.files.size).toBe(0)
    expect(pc.vault.db.prepare('SELECT raw_text FROM records').pluck().get()).toBe(note.raw_text)
    expect(await new WebDavEncryptedMailboxTransport(pc).send('phone')).toBe(0)
  } finally { dav.close() }
})

it('吊销旧机拒绝握手，新机与新信封隔离，冷重建不恢复旧授权', async () => {
  const dav = await mailbox()
  try {
    const replacement = device('replacement')
    const next = new LanDirectTransport(replacement)
    await next.pair((await server.createPairingCode()).payload)
    const oldKey = pc.mailboxKey('replacement').key
    pc.revokeDeviceAndRotateMailboxKey('phone')
    await expect(client.sync('pc')).rejects.toThrow('403 DEVICE_REVOKED')
    expect(pc.mailboxKey('replacement').key).not.toEqual(oldKey)
    pc.vault.createReminder({ title: '新机专属', event_time_ms: future })
    const sender = new WebDavEncryptedMailboxTransport(pc, dav.config)
    expect(await sender.send('replacement')).toBe(1)
    const bytes = [...dav.files.values()][0]
    const wrong = phone.mailboxKey('pc', bytes.subarray(0, 32)).key
    expect(() => unseal(wrong, bytes.subarray(32), JSON.stringify(['pc', 'replacement']))).toThrow()
    expect(await new WebDavEncryptedMailboxTransport(replacement, dav.config).pull('pc')).toBe(1)
    const path = pc.vault.vaultPath
    const status = JSON.parse(readFileSync(join(path, 'memory/devices_status.json'), 'utf8'))
    expect(Object.keys(status[0]).sort()).toEqual(['device_id', 'device_name', 'platform', 'public_key_b64', 'status'])
    pc.vault.close()
    rmSync(join(path, '.assistant'), { recursive: true })
    const rebuilt = rebuildIndexFromVault(path, 'pc')
    vaults.push(rebuilt)
    const fresh = new SyncEngine(rebuilt, { privateKey: generateKeyPairSync('x25519').privateKey })
    expect(fresh.needsRepairing).toBe(true)
    expect(() => fresh.requirePeer('phone')).toThrow('DEVICE_REVOKED')
    expect(() => fresh.requirePeer('replacement')).toThrow('重新扫码')
  } finally { dav.close() }
})
