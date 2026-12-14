package cn.secretary

import java.nio.ByteBuffer
import java.security.*
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

fun ByteArray.b64(): String = Base64.getEncoder().encodeToString(this)
fun String.bytes64(): ByteArray = Base64.getDecoder().decode(this)
fun ByteArray.hex() = joinToString("") { "%02x".format(it) }
fun digest(input: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(input).hex()

object Wire {
    private val rng = SecureRandom()
    fun random(n: Int) = ByteArray(n).also(rng::nextBytes)
    fun privateKey(encoded: ByteArray): PrivateKey =
        KeyFactory.getInstance("XDH").generatePrivate(PKCS8EncodedKeySpec(encoded))

    fun derive(privateKey: PrivateKey, peer: String, salt: ByteArray, purpose: String): ByteArray {
        require(purpose == "lan" || purpose == "mailbox")
        val der = peer.bytes64()
        require(der.size == 44 && der.copyOf(12).hex() == "302a300506032b656e032100" && peer == der.b64())
        val publicKey = KeyFactory.getInstance("XDH").generatePublic(X509EncodedKeySpec(der))
        val agreement = KeyAgreement.getInstance("XDH")
        agreement.init(privateKey)
        agreement.doPhase(publicKey, true)
        val shared = agreement.generateSecret()
        require(shared.any { it.toInt() != 0 })
        fun hmac(key: ByteArray, data: ByteArray) = Mac.getInstance("HmacSHA256").run {
            init(SecretKeySpec(key, algorithm))
            doFinal(data)
        }
        return hmac(hmac(salt, shared), "personal-secretary/v1/$purpose".toByteArray() + 1.toByte())
    }

    private fun crypt(mode: Int, key: ByteArray, iv: ByteArray, aad: String, bytes: ByteArray): ByteArray {
        require(iv.size == 12 && key.size == 32)
        return Cipher.getInstance("AES/GCM/NoPadding").run {
            init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
            updateAAD(aad.toByteArray())
            doFinal(bytes)
        }
    }
    fun seal(key: ByteArray, data: ByteArray, aad: String, iv: ByteArray = random(12)) =
        iv + crypt(Cipher.ENCRYPT_MODE, key, iv, aad, data)
    fun open(key: ByteArray, packet: ByteArray, aad: String): ByteArray {
        require(packet.size >= 28)
        return crypt(Cipher.DECRYPT_MODE, key, packet.copyOf(12), aad, packet.copyOfRange(12, packet.size))
    }
    const val capacity = 65536 - 32 - 28 - 24 - 1
    data class Part(val id: String, val index: Int, val count: Int, val data: ByteArray)
    fun pack(key: ByteArray, salt: ByteArray, aad: String, body: ByteArray,
             batch: ByteArray = random(16), nonce: () -> ByteArray = { random(12) }) = sequence {
        require(salt.size == 32 && batch.size == 16 && body.isNotEmpty())
        val count = (body.size - 1) / capacity + 1
        repeat(count) { i ->
            val start = i * capacity
            val size = minOf(capacity, body.size - start)
            val bytes = ByteBuffer.allocate(24 + size).put(batch).putInt(i).putInt(count).put(body, start, size)
            yield(salt + seal(key, bytes.array(), aad, nonce()))
        }
    }
    fun unpack(key: ByteArray, aad: String, packet: ByteArray): Part {
        require(packet.size in 85..65536)
        val buf = ByteBuffer.wrap(open(key, packet.copyOfRange(32, packet.size), aad))
        val id = ByteArray(16).also { buf.get(it) }.hex()
        val i = buf.int
        val count = buf.int
        require(count > 0 && i in 0 until count)
        return Part(id, i, count, ByteArray(buf.remaining()).also { buf.get(it) })
    }
}
