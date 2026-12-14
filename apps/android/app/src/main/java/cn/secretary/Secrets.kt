package cn.secretary

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import org.json.JSONObject
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class Secrets(context: Context) {
    private val prefs = context.getSharedPreferences("device_sealed", Context.MODE_PRIVATE)
    private val wrappingKey by lazy {
        val alias = "assistant.wrap.v1"
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        ks.getKey(alias, null) as? SecretKey ?: KeyGenerator.getInstance("AES", "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setKeySize(256)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
            generateKey()
        }
    }
    private fun put(name: String, value: String) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, wrappingKey)
        cipher.updateAAD(name.toByteArray())
        val encrypted = cipher.iv + cipher.doFinal(value.toByteArray())
        check(prefs.edit().putString(name, encrypted.b64()).commit())
    }
    private fun get(name: String): String? {
        val bytes = prefs.getString(name, null)?.bytes64() ?: return null
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, wrappingKey, GCMParameterSpec(128, bytes.copyOf(12)))
        cipher.updateAAD(name.toByteArray())
        return cipher.doFinal(bytes, 12, bytes.size - 12).decodeToString()
    }
    data class Identity(val privateKey: PrivateKey, val publicKey: String)
    val identity by lazy {
        val encoded = get("identity") ?: KeyPairGenerator.getInstance("XDH").generateKeyPair().let {
            (it.private.encoded.b64() + ":" + it.public.encoded.b64()).also { s -> put("identity", s) }
        }
        Identity(Wire.privateKey(encoded.substringBefore(':').bytes64()), encoded.substringAfter(':'))
    }
    fun mail(): JSONObject? = get("mail")?.let(::JSONObject)
    fun configure(url: String, user: String, password: String) {
        if (url.isBlank()) check(prefs.edit().remove("mail").commit())
        else {
            require(url.startsWith("https://"))
            put("mail", obj("url" to url, "username" to user, "password" to password).toString())
        }
    }
}
