package cn.secretary

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import androidx.core.content.FileProvider
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import java.io.File
import java.io.IOException

data class Update(val code: Long, val name: String, val notes: String, val hash: String, val size: Long) {
    companion object {
        const val chunk=256*1024
        fun read(j: JSONObject): Update {
            val update=Update(j.getLong("versionCode"),j.getString("versionName"),j.getString("notes"),
                j.getString("sha256"),j.getLong("size"))
            require(update.code>0 && update.name.isNotBlank() && update.name.length<=60 && update.notes.length<=1000)
            require(update.hash.matches(Regex("[0-9a-f]{64}")) && update.size in 1..512L*1024*1024)
            return update
        }
    }
    fun newer(installed: Long, known: Long)=code>installed && code>known
    fun shouldNotify(notified: Long, allowed: Boolean)=allowed && code>notified
    fun verify(pkg: String, localPkg: String, installed: Long, actual: Long, expectedSigners: Set<String>,
               signers: Set<String>, length: Long, digest: String) {
        require(pkg==localPkg && actual==code && code>installed && length==size && digest==hash)
        require(expectedSigners.isNotEmpty() && expectedSigners==signers)
    }
}

class Updates(private val repo: Repository) {
    private val ctx=repo.context
    private val prefs=ctx.getSharedPreferences("android_updates",Context.MODE_PRIVATE)
    private val manager=ctx.getSystemService(NotificationManager::class.java)
    private val flags=PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong())
    private val installed=ctx.packageManager.getPackageInfo(ctx.packageName,flags)
    private val key="available"
    private val channel="versions"
    private val downloads=Mutex()
    val current=installed.versionName.orEmpty()
    val progress=MutableStateFlow<Int?>(null)
    val available=MutableStateFlow(runCatching {
        Update.read(JSONObject(prefs.getString(key,null)!!)).takeIf { it.code>installed.longVersionCode }
    }.getOrNull())

    init {
        manager.createNotificationChannel(NotificationChannel(channel,"版本更新",NotificationManager.IMPORTANCE_DEFAULT))
        if(available.value==null) {
            manager.cancel(channel,1)
            prefs.edit().remove(key).apply()
        }
    }

    @Synchronized fun accept(j: JSONObject?) {
        val update=j?.let { runCatching { Update.read(it) }.getOrNull() }
        if(update!=null && update.newer(installed.longVersionCode,available.value?.code ?: 0)) {
            prefs.edit().putString(key,j.toString()).apply()
            available.value=update
        }
        val offer=available.value ?: return
        val allowed=manager.areNotificationsEnabled() &&
            manager.getNotificationChannel(channel)?.importance!=NotificationManager.IMPORTANCE_NONE
        if(!offer.shouldNotify(prefs.getLong("notified",0),allowed)) return
        val pending=PendingIntent.getActivity(ctx,17,Intent(ctx,ShortcutActivity::class.java).setAction("UPDATE"),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val n=Notification.Builder(ctx,channel).setSmallIcon(R.drawable.leaf).setContentTitle("个人秘书有新版本 "+offer.name)
            .setContentText(offer.notes.ifBlank { "轻触查看并更新" }).setContentIntent(pending)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).build()
        if(runCatching { manager.notify(channel,1,n) }.isSuccess) prefs.edit().putLong("notified",offer.code).apply()
    }

    private fun authenticated(peer: Peer, address: String): Rpc {
        val socket=Rpc(repo,address)
        try {
            val verified=socket.auth(digest(peer.public_key_b64.bytes64()),null)
            require(verified.getString("device_id")==peer.device_id)
            repo.sync.peer(peer.device_id)
            return socket
        } catch(e: Exception) { socket.close();throw e }
    }

    private suspend fun connect(peer: Peer): Rpc? {
        runCatching { return runInterruptible { authenticated(peer,peer.endpoint) } }
        currentCoroutineContext().ensureActive()
        val found=runCatching { discover(ctx,peer.device_id) }.getOrNull() ?: return null
        return runCatching { runInterruptible { authenticated(peer,found) } }.getOrNull()
    }

    // No foreground service. Listen for authenticated release events only while the app is visible.
    suspend fun watch()=withContext(Dispatchers.IO) {
        while(isActive) {
            accept(null)
            val peer=repo.store.connected()
            if(peer!=null) {
                val connected=runCatching {
                    connect(peer)?.use { socket ->
                        runInterruptible {
                            accept(socket.call(obj("type" to "androidUpdate","watch" to true)) as? JSONObject)
                            var index=0
                            while(true) accept(socket.nextUpdate(index++))
                        }
                    }
                }
                ensureActive()
                if(connected.isFailure || connected.getOrNull()==null) runCatching { checkDav() }
            }
            delay(if(peer==null) 5000L else 30000L)
        }
    }
    suspend fun checkNow(): String = withContext(Dispatchers.IO) {
        val peer=repo.store.connected() ?: return@withContext "请先连接我的电脑"
        val checked=runCatching {
            connect(peer)?.use { socket ->
                accept(socket.call(obj("type" to "androidUpdate")) as? JSONObject)
                true
            }
        }.getOrNull()
        ensureActive()
        if(checked!=true) {
            val config=repo.secrets.mail() ?: return@withContext "暂时连不上电脑，请稍后重试"
            accept(Mailbox(repo,config).offer(peer))
        }
        if(available.value==null) "已是最新版本" else "发现新版本"
    }

    fun checkDav() {
        val peer=repo.store.connected() ?: return
        val config=repo.secrets.mail() ?: return
        accept(Mailbox(repo,config).offer(peer))
    }

    private fun PackageInfo.signers()=signingInfo?.apkContentsSigners?.map { digest(it.toByteArray()) }?.toSet().orEmpty()
    private fun validate(file: File, expected: Update) {
        val archive=requireNotNull(ctx.packageManager.getPackageArchiveInfo(file.absolutePath,flags))
        expected.verify(archive.packageName,ctx.packageName,installed.longVersionCode,archive.longVersionCode,
            installed.signers(),archive.signers(),file.length(),sha256(file))
    }

    suspend fun download(expected: Update): Intent = withContext(Dispatchers.IO) {
        downloads.withLock {
            require(expected==available.value)
            val folder=File(ctx.cacheDir,"updates").apply { mkdirs() }
            val file=File(folder,expected.hash+".apk")
            val part=File(folder,expected.hash+".part.apk")
            folder.listFiles()?.filter { it!=file && it!=part }?.forEach { it.delete() }
            progress.value=0
            try {
                if(!file.exists()) {
                    val peer=requireNotNull(repo.store.connected())
                    fun report(bytes: Long) { progress.value=(bytes*100/expected.size).toInt() }
                    val received=runCatching {
                        connect(peer)?.use { socket ->
                            if(part.length()>expected.size) part.delete()
                            java.io.FileOutputStream(part,true).use { out ->
                                var offset=part.length()
                                while(offset<expected.size) {
                                    ensureActive()
                                    val value=socket.call(obj("type" to "androidChunk","sha256" to expected.hash,"offset" to offset))
                                    val bytes=(value as String).bytes64()
                                    require(bytes.size.toLong()==minOf(Update.chunk.toLong(),expected.size-offset))
                                    out.write(bytes)
                                    offset+=bytes.size
                                    report(offset)
                                }
                            }
                            true
                        }
                    }.getOrNull()
                    ensureActive()
                    if(received!=true) {
                        val config=repo.secrets.mail() ?: throw IOException("请连接发包电脑")
                        Mailbox(repo,config).download(peer,expected,part,::report)
                    }
                    try { validate(part,expected) } catch(e: Exception) { part.delete();throw e }
                    require(expected==available.value && part.renameTo(file))
                } else {
                    try { validate(file,expected) } catch(e: Exception) { file.delete();throw e }
                }
                val uri=FileProvider.getUriForFile(ctx,"cn.secretary.camera",file)
                Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            } finally { progress.value=null }
        }
    }
}
