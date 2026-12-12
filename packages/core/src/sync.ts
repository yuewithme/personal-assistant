import { createPublicKey, generateKeyPairSync, randomBytes, type KeyObject } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fingerprint, sharedKey } from './crypto'
import { replace } from './snapshots'
import type { DeviceStatus, Operation, Reminder, SyncEnvelope, SyncOp } from './types'
import type { PersonalAssistantVault } from './vault'

interface PeerState {
  deviceId: string
  localFingerprint: string
  publicKey: string
  confirmed: number
  pending: SyncOp[]
  requested: [number, number][]
}

interface Options {
  name?: string
  platform?: DeviceStatus['platform']
  // The host may supply its X25519 key from the system credential store. Never serialize it here.
  privateKey?: KeyObject
}

function toWire(op: Operation): SyncOp {
  return { opId: op.op_id, entityType: op.entity_type, entityUid: op.entity_uid,
    baseOpId: op.base_op_id, deviceId: op.device_id, deviceSeq: op.device_seq,
    opType: op.op_type, payloadJson: op.payload_json, lamportClock: op.lamport_clock, createdAtMs: op.created_at_ms }
}

export class SyncEngine {
  readonly identity: DeviceStatus
  readonly fingerprint: string
  private readonly privateKey: KeyObject
  private readonly statePath: string
  private readonly peers = new Map<string, PeerState>()
  private mailboxSalt = randomBytes(32)
  permissionsHealth?: SyncEnvelope['permissionsHealth']

  constructor(readonly vault: PersonalAssistantVault, options: Options = {}) {
    this.privateKey = options.privateKey ?? generateKeyPairSync('x25519').privateKey
    if (this.privateKey.asymmetricKeyType !== 'x25519') throw new Error('需要 X25519 身份私钥')
    const publicKey = createPublicKey(this.privateKey).export({ format: 'der', type: 'spki' }).toString('base64')
    this.fingerprint = fingerprint(publicKey)
    this.identity = { device_id: vault.deviceId, device_name: options.name ?? vault.deviceId,
      platform: options.platform ?? 'WINDOWS', public_key_b64: publicKey, status: 'ACTIVE' }
    this.statePath = join(vault.vaultPath, 'memory/sync_state.json')
    if (existsSync(this.statePath)) {
      const states: PeerState[] = JSON.parse(readFileSync(this.statePath, 'utf8'))
      for (const peer of states) this.peers.set(peer.deviceId, peer)
    }
  }

  private persist() {
    replace(this.statePath, JSON.stringify([...this.peers.values()], null, 2) + '\n')
  }

  get needsRepairing() {
    return ![...this.peers].some(([id, state]) => state.localFingerprint === this.fingerprint &&
      this.vault.device(id)?.status === 'ACTIVE' && this.vault.device(id)?.public_key_b64 === state.publicKey)
  }

  assertAllowed(id: string, publicKey: string) {
    if (!id || id === this.vault.deviceId || id.length > 256 || publicKey === this.identity.public_key_b64) {
      throw new Error('无效的设备身份')
    }
    if (this.vault.db.prepare(`SELECT 1 FROM paired_devices WHERE status='REVOKED'
      AND (device_id=? OR public_key_b64=?)`).get(id, publicKey)) throw new Error('403 DEVICE_REVOKED')
  }

  registerPeer(device: DeviceStatus) {
    const { device_id: deviceId, public_key_b64: publicKey } = device
    this.assertAllowed(deviceId, publicKey)
    this.vault.saveDevice({ ...device, status: 'ACTIVE' })
    const prior = this.peers.get(deviceId)
    this.peers.set(deviceId, { deviceId, publicKey, localFingerprint: this.fingerprint, confirmed: 0,
      pending: prior?.publicKey === publicKey ? prior.pending : [], requested: [] })
    this.persist()
  }

  requirePeer(id: string) {
    const peer = this.vault.device(id)
    if (peer?.status === 'REVOKED') throw new Error('403 DEVICE_REVOKED')
    const state = this.peers.get(id)
    if (!peer || peer.status !== 'ACTIVE' || state?.localFingerprint !== this.fingerprint ||
        state.publicKey !== peer.public_key_b64) throw new Error('需要重新扫码配对')
    return peer
  }

  sessionKey(publicKey: string, nonce: Buffer) {
    return sharedKey(this.privateKey, publicKey, nonce, 'lan')
  }

  mailboxKey(peerId: string, salt: Buffer = this.mailboxSalt) {
    return { key: sharedKey(this.privateKey, this.requirePeer(peerId).public_key_b64, salt, 'mailbox'), salt }
  }

  revokeDeviceAndRotateMailboxKey(deviceId: string) {
    const device = this.vault.device(deviceId)
    if (!device) throw new Error('未配对的设备')
    this.vault.saveDevice({ ...device, status: 'REVOKED' })
    this.mailboxSalt = randomBytes(32)
    this.peers.delete(deviceId)
    this.persist()
  }

  exportActiveBootstrapSnapshot(now = Date.now()) {
    const reminders = this.vault.db.prepare<[number], Reminder>(`SELECT * FROM reminders WHERE status IN ('OPEN','SNOOZED')
      AND coalesce(snooze_until_ms, notify_time_ms, event_time_ms) >= ? ORDER BY notify_time_ms,task_uid`).all(now)
    const projects = this.vault.db.prepare(`SELECT project_uid,slug,name,status,current_node_title,waiting_on,updated_at_ms
      FROM projects WHERE status IN ('ACTIVE','WAITING_NEXT_STEP') ORDER BY project_uid`).all()
    return { reminders, projects }
  }

  peerProgress(id: string) {
    this.requirePeer(id)
    const contiguousPeerSeq = this.vault.deviceSeq(id)
    const missingPeerSeqRanges: [number, number][] = []
    let expected = contiguousPeerSeq + 1
    for (const op of this.peers.get(id)!.pending) {
      if (op.deviceSeq > expected) missingPeerSeqRanges.push([expected, op.deviceSeq - 1])
      expected = Math.max(expected, op.deviceSeq + 1)
    }
    return { contiguousPeerSeq, missingPeerSeqRanges }
  }

  buildEnvelope(id: string): SyncEnvelope {
    const progress = this.peerProgress(id)
    const state = this.peers.get(id)!
    const rows = this.vault.db.prepare<[string, number], Operation>(`SELECT * FROM oplog.ops_log
      WHERE device_id=? AND device_seq>? ORDER BY device_seq`).all(this.vault.deviceId, state.confirmed)
    const requested = state.requested
    const ops = rows.filter(row => !requested.length ||
      requested.some(([start, end]) => row.device_seq >= start && row.device_seq <= end)).map(toWire)
    return {
      protocolVersion: 1, senderDeviceId: this.vault.deviceId, ...progress,
      senderLamportClock: this.vault.db.prepare('SELECT coalesce(max(lamport_clock),0) FROM oplog.ops_log').pluck().get() as number,
      ops, alarmAcks: ops.filter(op => op.opType === 'ALARM_ACK').map(op => JSON.parse(op.payloadJson)),
      permissionsHealth: this.permissionsHealth,
    }
  }

  receiveEnvelope(frame: SyncEnvelope, id = frame.senderDeviceId) {
    this.requirePeer(id)
    if (frame.protocolVersion !== 1 || frame.senderDeviceId !== id || !Number.isSafeInteger(frame.contiguousPeerSeq) ||
        frame.contiguousPeerSeq < 0 || frame.contiguousPeerSeq > this.vault.deviceSeq(this.vault.deviceId)) {
      throw new Error('无效同步帧')
    }
    const state = this.peers.get(id)!
    const inbox = new Map(state.pending.map(op => [op.deviceSeq, op]))
    let contiguous = this.vault.deviceSeq(id)
    for (const op of frame.ops) {
      if (op.deviceId !== id || !op.opId || !Number.isSafeInteger(op.deviceSeq) || op.deviceSeq < 1) {
        throw new Error('无效设备序号')
      }
      if (op.deviceSeq <= contiguous) continue
      if (inbox.has(op.deviceSeq) && inbox.get(op.deviceSeq)!.opId !== op.opId) throw new Error('设备序号冲突')
      inbox.set(op.deviceSeq, op)
    }
    state.pending = [...inbox.values()].filter(op => op.deviceSeq > contiguous).sort((a, b) => a.deviceSeq - b.deviceSeq)
    for (const op of state.pending) {
      if (op.deviceSeq !== contiguous + 1) break
      this.vault.importOperation(op)
      if (this.vault.deviceSeq(id) !== op.deviceSeq) throw new Error('重复操作编号与序号不一致')
      contiguous++
    }
    state.pending = state.pending.filter(op => op.deviceSeq > contiguous)
    // An ACK mirrored from ops must wait for its sequence, even if the side list arrived first.
    const loggedAcks = frame.ops.filter(op => op.opType === 'ALARM_ACK').map(op => JSON.parse(op.payloadJson))
    for (const ack of frame.alarmAcks) {
      if (!loggedAcks.some(a => a.taskUid === ack.taskUid && a.scheduledOpId === ack.scheduledOpId &&
          a.ackedAtMs === ack.ackedAtMs && a.ackSeq === ack.ackSeq)) {
        this.vault.applyAlarmAck(ack, {}, id)
      }
    }
    if (frame.contiguousPeerSeq >= state.confirmed) {
      state.confirmed = frame.contiguousPeerSeq
      state.requested = frame.missingPeerSeqRanges ?? []
    }
    if (frame.permissionsHealth) this.vault.db.prepare(`UPDATE paired_devices SET permissions_health_json=?,
      last_seen_at_ms=? WHERE device_id=?`).run(JSON.stringify(frame.permissionsHealth), Date.now(), id)
    this.persist()
    return this.peerProgress(id)
  }
}
