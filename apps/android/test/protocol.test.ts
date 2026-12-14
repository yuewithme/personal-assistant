import { createCipheriv, createHash, createPrivateKey } from 'node:crypto'
import { expect, it } from 'vitest'
import { sharedKey, unseal } from '../../../packages/core/src/crypto'
import vectors from '../app/src/test/resources/wire.json'

const bytes = (size: number, offset: number) => Buffer.from(Array.from({length:size}, (_, i) => offset+i))
const salt = bytes(32,64)
const privateKey = createPrivateKey({
  format:'der', type:'pkcs8',
  key:Buffer.concat([Buffer.from('302e020100300506032b656e04220420','hex'),bytes(32,0)]),
})

it('Android 与 core 共享同一组 X25519、RPC 和中文信箱分片向量', () => {
  const lan = sharedKey(privateKey,vectors.b,salt,'lan')
  expect(lan.toString('hex')).toBe(vectors.lan)
  const auth = Buffer.from(vectors.packet,'base64')
  expect(unseal(lan,auth,'request/0').toString()).toBe(vectors.auth)
  expect(() => unseal(lan,auth,'response/0')).toThrow()
  const key = sharedKey(privateKey,vectors.b,salt,'mailbox')
  expect(key.toString('hex')).toBe(vectors.mailbox)
  const body = Buffer.from(JSON.stringify({note:'测试'.repeat(12000)}))
  const aad = JSON.stringify(['phone','pc'])
  const capacity = 65536 - 32 - 28 - 24 - 1
  const pieces = vectors.chunks.map((hash, index) => {
    const header = Buffer.alloc(24)
    bytes(16,96).copy(header)
    header.writeUInt32BE(index,16)
    header.writeUInt32BE(vectors.chunks.length,20)
    const iv = bytes(12,128 + 12*index)
    const cipher = createCipheriv('aes-256-gcm',key,iv)
    cipher.setAAD(Buffer.from(aad))
    const data = body.subarray(index*capacity,(index+1)*capacity)
    const packet = Buffer.concat([salt,iv,cipher.update(header),cipher.update(data),cipher.final(),cipher.getAuthTag()])
    expect(createHash('sha256').update(packet).digest('hex')).toBe(hash)
    return unseal(key,packet.subarray(32),aad).subarray(24)
  })
  expect(Buffer.concat(pieces)).toEqual(body)
})
