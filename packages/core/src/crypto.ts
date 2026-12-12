import { createCipheriv, createDecipheriv, createHash, createPublicKey, diffieHellman, hkdfSync,
  randomBytes, type KeyObject } from 'node:crypto'

export function fingerprint(publicKey: string) {
  return createHash('sha256').update(Buffer.from(publicKey, 'base64')).digest('hex')
}

export function sharedKey(privateKey: KeyObject, peer: string, salt: Buffer, purpose: string) {
  const publicKey = createPublicKey({ key: Buffer.from(peer, 'base64'), format: 'der', type: 'spki' })
  if (publicKey.asymmetricKeyType !== 'x25519' || publicKey.export({ format: 'der', type: 'spki' }).toString('base64') !== peer) {
    throw new Error('无效的 X25519 公钥')
  }
  const shared = diffieHellman({ privateKey, publicKey })
  return Buffer.from(hkdfSync('sha256', shared, salt, 'personal-secretary/v1/' + purpose, 32))
}

export function seal(key: Buffer, data: Buffer, context: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(context))
  return Buffer.concat([iv, cipher.update(data), cipher.final(), cipher.getAuthTag()])
}

export function unseal(key: Buffer, data: Buffer, context: string) {
  if (data.length < 28) throw new Error('密文不完整')
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12), { authTagLength: 16 })
  decipher.setAAD(Buffer.from(context))
  decipher.setAuthTag(data.subarray(-16))
  return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()])
}
