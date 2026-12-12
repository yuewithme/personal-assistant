import { createPrivateKey, generateKeyPairSync } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { safeStorage } from 'electron'
import type { MailConfig } from '../shared'
import { atomic } from './files'

export function credentials(userData: string) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('系统加密服务不可用，未保存任何凭据')
  const identity = join(userData, 'identity.bin')
  const mailbox = join(userData, 'mailbox.bin')
  if (!existsSync(identity)) {
    const key = generateKeyPairSync('x25519').privateKey.export({ format: 'pem', type: 'pkcs8' })
    atomic(identity, safeStorage.encryptString(key.toString()))
  }
  const privateKey = createPrivateKey(safeStorage.decryptString(readFileSync(identity)))
  const config: MailConfig = existsSync(mailbox) ? JSON.parse(safeStorage.decryptString(readFileSync(mailbox)))
    : { url: '', username: '', password: '' }
  return {
    privateKey, config,
    save({ url, username, password }: MailConfig) {
      const sameAccount = url === config.url && username === config.username
      const next = { url, username: url ? username : '', password: url ? password || (sameAccount ? config.password : '') : '' }
      atomic(mailbox, safeStorage.encryptString(JSON.stringify(next)))
      Object.assign(config, next)
    },
  }
}
