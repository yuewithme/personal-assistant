// https://github.com/android/nowinandroid (Apache-2.0). SyncWorker adapted to LAN-first encrypted delivery.
package cn.secretary

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import androidx.work.*
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import okhttp3.*
import okio.ByteString
import okio.ByteString.Companion.toByteString
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.IOException
import java.net.InetAddress
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

internal val http=OkHttpClient.Builder().connectTimeout(5,TimeUnit.SECONDS).readTimeout(15,TimeUnit.SECONDS)
    .pingInterval(30,TimeUnit.SECONDS).followRedirects(false).followSslRedirects(false).build()

internal class Rpc(private val repo: Repository, address: String): WebSocketListener(), AutoCloseable {
    private val replies=LinkedBlockingQueue<Any>(3)
    private val socket: WebSocket
    private lateinit var key: ByteArray
    private var seq=0
    init {
        val identity=repo.secrets.identity
        require(address.startsWith("ws://"))
        val request=Request.Builder().url(address).header("x-device-id",repo.device)
            .header("x-public-key",identity.publicKey).build()
        val host=request.url.host
        require(host.matches(Regex("[0-9.]+")) && InetAddress.getByName(host).let { it.isSiteLocalAddress || it.isLinkLocalAddress || it.isLoopbackAddress })
        socket=http.newWebSocket(request,this)
    }
    override fun onMessage(webSocket: WebSocket, text: String) { replies.offer(text.toByteArray()) }
    override fun onMessage(webSocket: WebSocket, bytes: ByteString) { replies.offer(bytes.toByteArray()) }
    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
        replies.offer(IOException(if(response?.code==403) "设备已被拒绝，请重新配对" else "电脑连接中断",t))
    }
    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) { replies.offer(IOException("电脑已断开")) }
    override fun close() = socket.cancel()
    private fun read(): ByteArray = when(val data=replies.poll(15,TimeUnit.SECONDS)) {
        is ByteArray -> data
        is IOException -> throw data
        else -> throw IOException("等待电脑响应超时")
    }
    fun nextUpdate(index: Int): JSONObject {
        val packet=replies.take() as? ByteArray ?: throw IOException("更新连接已断开")
        return JSONObject(Wire.open(key,packet,"update/$index").decodeToString())
    }
    fun auth(pin: String, code: String?): JSONObject {
        val hello=JSONObject(read().decodeToString())
        val identity=hello.getJSONObject("identity")
        val peer=identity.getString("public_key_b64")
        val salt=hello.getString("nonce").bytes64()
        require(salt.size==32 && digest(peer.bytes64())==pin)
        key=Wire.derive(repo.secrets.identity.privateKey,peer,salt,"lan")
        val verified=call(obj("type" to "auth","name" to Build.MODEL,"platform" to "ANDROID").apply {
            if(code!=null) put("code",code)
        }) as JSONObject
        require(verified.getString("public_key_b64")==peer && verified.getString("device_id")==identity.getString("device_id"))
        return verified
    }
    fun call(request: JSONObject): Any {
        val round=seq++
        check(socket.send(Wire.seal(key,request.toString().toByteArray(),"request/$round").toByteString()))
        val value=JSONTokener(Wire.open(key,read(),"response/$round").decodeToString()).nextValue()
        if(value is JSONObject && value.has("error")) throw IOException("电脑未接受这次操作")
        return value
    }
}

@Suppress("DEPRECATION")
internal suspend fun discover(context: Context, id: String): String? = withTimeoutOrNull(4200) {
    val nsd=context.getSystemService(NsdManager::class.java)
    val endpoint=CompletableDeferred<String>()
    val listener=object : NsdManager.DiscoveryListener {
        override fun onDiscoveryStarted(type: String) {}
        override fun onDiscoveryStopped(type: String) {}
        override fun onStartDiscoveryFailed(type: String, code: Int) { endpoint.cancel() }
        override fun onStopDiscoveryFailed(type: String, code: Int) {}
        override fun onServiceLost(info: NsdServiceInfo) {}
        override fun onServiceFound(info: NsdServiceInfo) {
            if(info.serviceName!=id) return
            nsd.resolveService(info,object : NsdManager.ResolveListener {
                override fun onResolveFailed(info: NsdServiceInfo, code: Int) {}
                override fun onServiceResolved(info: NsdServiceInfo) {
                    endpoint.complete("ws://"+info.host.hostAddress+":"+info.port)
                }
            })
        }
    }
    nsd.discoverServices("_personal-secretary._tcp.",NsdManager.PROTOCOL_DNS_SD,listener)
    try { endpoint.await() } finally { runCatching { nsd.stopServiceDiscovery(listener) } }
}

private fun transfer(repo: Repository, rpc: Rpc) {
    val files=repo.files
    val known=mutableMapOf<String,java.io.File>()
    val blocked=repo.store.records().filter { it.privacy_scope=="LOCAL_ONLY" }
        .flatMap { listOfNotNull(it.asset_rel_path,it.audio_rel_path) }.toSet()
    files.assets.walkTopDown().filter { it.isFile }.forEach { f ->
        val path=f.relativeTo(files.root).invariantSeparatorsPath
        if(path in blocked) return@forEach
        val hash=sha256(f)
        known[hash]=f
        val size=f.length()
        val meta=obj("path" to path,"hash" to hash,"size" to size)
        val write=obj("type" to "write","file" to meta)
        var position=(rpc.call(write) as Number).toLong()
        require(position in 0..size)
        java.io.RandomAccessFile(f,"r").use { raf ->
            raf.seek(position)
            while(position<size) {
                val buf=ByteArray(minOf(size-position,65536L).toInt())
                raf.readFully(buf)
                val moved=(rpc.call(write.put("offset",position).put("data",buf.b64())) as Number).toLong()
                require(moved==position+buf.size)
                position=moved
            }
        }
    }
    for(meta in (rpc.call(obj("type" to "list")) as JSONArray).objects()) {
        val hash=meta.getString("hash")
        val size=meta.getLong("size")
        val path=meta.getString("path")
        require(hash.matches(Regex("[0-9a-f]{64}")) && size>=0 && path.startsWith("assets/"))
        val target=files.safe(path)
        if(target.exists()) { require(sha256(target)==hash); continue }
        target.parentFile!!.mkdirs()
        val existing=known[hash]
        if(existing!=null) {
            android.system.Os.link(existing.path,target.path)
            continue
        }
        val part=files.safe(".parts/$hash")
        part.parentFile!!.mkdirs()
        if(part.length()>size) part.delete()
        part.outputStreamForAppend().use { out ->
            var offset=part.length()
            while(offset<size) {
                val bytes=(rpc.call(obj("type" to "read","file" to meta,"offset" to offset)) as String).bytes64()
                require(bytes.size in 1..65536 && offset+bytes.size<=size)
                out.write(bytes)
                offset+=bytes.size
            }
        }
        if(sha256(part)!=hash) { part.delete(); error("原件校验失败") }
        check(part.renameTo(target))
        known[hash]=target
    }
    repo.write { }
}
private fun java.io.File.outputStreamForAppend() = java.io.FileOutputStream(this,true)

private val syncMutex=Mutex()
suspend fun Repository.synchronize(invite: JSONObject?=null): String = withContext(Dispatchers.IO) {
    syncMutex.withLock {
        var paired=store.connected()
        if(invite==null && paired==null) return@withLock "请先扫描电脑二维码"
        val endpoints=invite?.getJSONArray("addresses")?.let { a -> List(a.length()) { a.getString(it) } }
            ?: listOf(paired!!.endpoint)
        fun connect(endpoint: String, pairing: JSONObject?): String {
            Rpc(this@synchronize,endpoint).use { rpc ->
                val verified=rpc.auth(pairing?.getString("fingerprint") ?: digest(paired!!.public_key_b64.bytes64()),
                    pairing?.getString("code"))
                if(pairing!=null) paired=sync.pair(verified,endpoint)
                val id=paired!!.device_id
                require(verified.getString("device_id")==id)
                sync.peer(id)
                if(store.value("bootstrap:$id")=="pending")
                    sync.bootstrap(id,rpc.call(obj("type" to "bootstrap")) as JSONObject)
                var rounds=0
                do {
                    check(++rounds<=100)
                    val outgoing=sync.envelope(id)
                    val incoming=rpc.call(obj("type" to "sync","frame" to outgoing)) as JSONObject
                    sync.receive(id,incoming)
                    incoming.optJSONObject("androidUpdate")?.let { updates.accept(it) }
                } while(incoming.getJSONArray("ops").length()>0 || outgoing.getJSONArray("ops").length()>0 ||
                    (incoming.optJSONArray("missingPeerSeqRanges")?.length() ?: 0)>0)
                repoUpdateEndpoint(id,endpoint)
                transfer(this@synchronize,rpc)
                return "已和电脑同步"
            }
        }
        for(address in endpoints) {
            val result=runCatching { connect(address,invite) }
            result.getOrNull()?.let { return@withLock it }
            if(invite!=null && paired?.endpoint==address) break
        }
        if(invite!=null) throw IOException("请确认同一网络并刷新配对码")
        val peer=paired!!
        val found=runCatching { discover(context,peer.device_id) }.getOrNull()
        if(found!=null && found !in endpoints) runCatching { connect(found,null) }.getOrNull()?.let { return@withLock it }
        val config=secrets.mail() ?: throw IOException("电脑暂时离线，已保存在手机")
        Mailbox(this@synchronize,config).sync(peer.device_id)
        "已检查加密信箱"
    }
}
private fun Repository.repoUpdateEndpoint(id: String, endpoint: String) {
    val peer=sync.peer(id)
    if(peer.endpoint!=endpoint) store.put(peer.copy(endpoint=endpoint))
}
fun queueSync(context: Context,periodic: Boolean=false) {
    val manager=WorkManager.getInstance(context)
    val network=Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
    if(periodic) manager.enqueueUniquePeriodicWork("periodic",ExistingPeriodicWorkPolicy.KEEP,
        PeriodicWorkRequestBuilder<SyncWorker>(15,TimeUnit.MINUTES).setConstraints(network).build())
    else manager.enqueueUniqueWork("send",ExistingWorkPolicy.KEEP,OneTimeWorkRequestBuilder<SyncWorker>()
        .setConstraints(network).setInitialDelay(2,TimeUnit.SECONDS).build())
}
class SyncWorker(context: Context, params: WorkerParameters): CoroutineWorker(context,params) {
    override suspend fun doWork(): Result = try {
        val repo=applicationContext.repo
        try { repo.synchronize() }
        finally { withContext(Dispatchers.IO) { runCatching { repo.updates.checkDav() } } }
        Result.success()
    } catch(e: CancellationException) { throw e }
    catch(_: Exception) { if(runAttemptCount<2) Result.retry() else Result.failure() }
}
