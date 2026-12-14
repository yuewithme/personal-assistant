package cn.secretary

import android.util.Xml
import okhttp3.Credentials
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import org.xmlpull.v1.XmlPullParser
import java.io.ByteArrayOutputStream
import java.io.IOException

class Mailbox(private val repo: Repository, config: JSONObject) {
    private val base=config.getString("url").trimEnd('/').toHttpUrl().newBuilder().addPathSegment("secretary_mailbox").build()
    private val auth=Credentials.basic(config.getString("username"),config.getString("password"),Charsets.UTF_8)
    private fun tag(peer: Peer)=digest((repo.secrets.identity.publicKey+"."+peer.public_key_b64).toByteArray())
    private fun getUpdate(peer: Peer, name: String): okhttp3.Response {
        repo.sync.peer(peer.device_id)
        require(base.isHttps && base.username.isEmpty() && base.password.isEmpty())
        val url=base.newBuilder().removePathSegment(base.pathSize-1).addPathSegment("secretary_updates")
            .addPathSegment("$name.bin").build()
        return http.newCall(Request.Builder().url(url).header("Authorization",auth).build()).execute()
    }
    fun offer(peer: Peer): JSONObject? {
        val tag=tag(peer)
        getUpdate(peer,tag).use { r ->
            if(r.code==404) return null
            if(!r.isSuccessful) throw IOException("无法读取更新信息")
            val bytes=r.peekBody(8193).bytes()
            require(bytes.size in 61..8192)
            val key=Wire.derive(repo.secrets.identity.privateKey,peer.public_key_b64,bytes.copyOf(32),"mailbox")
            return JSONObject(Wire.open(key,bytes.copyOfRange(32,bytes.size),"android-update/$tag").decodeToString())
        }
    }

    fun download(peer: Peer, update: Update, part: java.io.File, progress: (Long)->Unit) {
        val tag=tag(peer)
        getUpdate(peer,digest((tag+update.hash).toByteArray())).use { r ->
            if(!r.isSuccessful) throw IOException("安装包尚未送达")
            val source=r.body!!.source()
            val key=Wire.derive(repo.secrets.identity.privateKey,peer.public_key_b64,source.readByteArray(32),"mailbox")
            part.outputStream().use { out ->
                var offset=0L
                while(offset<update.size) {
                    val size=minOf(Update.chunk.toLong(),update.size-offset)
                    val aad="android-update/$tag/"+update.hash+"/"+offset
                    out.write(Wire.open(key,source.readByteArray(size+28),aad))
                    offset+=size
                    progress(offset)
                }
                require(source.exhausted())
            }
        }
    }
    private fun call(method: String, file: String?=null, body: ByteArray?=null): ByteArray {
        require(base.isHttps && base.username.isEmpty() && base.password.isEmpty())
        val request=Request.Builder().url(if(file==null) base else base.newBuilder().addPathSegment(file).build())
            .header("Authorization",auth)
        if(method=="PROPFIND") request.header("Depth","1")
        if(method=="PUT") request.header("If-None-Match","*")
        http.newCall(request.method(method,body?.toRequestBody()).build()).execute().use { r ->
            if(method=="MKCOL" && r.code==405) return byteArrayOf()
            if(!r.isSuccessful) throw IOException("信箱暂不可用")
            if(method=="GET") return r.peekBody(65537).bytes()
            return r.body?.bytes() ?: byteArrayOf()
        }
    }
    private fun names(): Set<String> {
        val xml=Xml.newPullParser()
        xml.setInput(call("PROPFIND").inputStream(),"UTF-8")
        val names=mutableSetOf<String>()
        while(xml.next()!=XmlPullParser.END_DOCUMENT) {
            if(xml.eventType==XmlPullParser.START_TAG && xml.name.substringAfter(':')=="href") {
                val name=xml.nextText().substringAfterLast('/')
                if(name.matches(Regex("msg_[0-9]+_[0-9a-f]{32}\\.bin"))) names.add(name)
            }
        }
        return names
    }

    private data class Batch(val count: Int, val parts: MutableMap<Int,ByteArray> = mutableMapOf(),
                             val names: MutableList<String> = mutableListOf())
    fun sync(id: String) {
        val exchange=repo.sync
        val identity=repo.secrets.identity
        fun key(salt: ByteArray)=Wire.derive(identity.privateKey,exchange.peer(id).public_key_b64,salt,"mailbox")
        fun aad(from: String,to: String)=org.json.JSONArray(listOf(from,to)).toString().replace("\\/","/")
        call("MKCOL")
        val before=repo.store.sequence(id)
        val pending=mutableMapOf<String,Batch>()
        val committed=mutableListOf<Pair<Long,List<String>>>()
        for(name in names()) {
            val packet=runCatching { call("GET",name) }.getOrNull() ?: continue
            if(packet.size !in 85..65536) continue
            val part=runCatching { Wire.unpack(key(packet.copyOf(32)),aad(id,repo.device),packet) }.getOrNull() ?: continue
            val batch=pending.getOrPut(part.id) { Batch(part.count) }
            if(batch.count!=part.count) continue
            batch.names.add(name)
            batch.parts[part.index]=part.data
            if(batch.parts.size!=batch.count) continue
            val data=ByteArrayOutputStream()
            repeat(batch.count) { data.write(batch.parts.getValue(it)) }
            val frame=JSONObject(data.toString("UTF-8"))
            val through=exchange.receive(id,frame)
            committed.add((frame.list("ops").maxOfOrNull { it.getLong("deviceSeq") } ?: 0L) to batch.names)
            pending.remove(part.id)
            // GET/PROPFIND order is arbitrary. Only burn complete batches behind the durable watermark.
            committed.removeAll { (last,paths) ->
                if(last>through) false else {
                    paths.forEach { call("DELETE",it) }
                    true
                }
            }
        }
        val frame=exchange.envelope(id)
        if(frame.list("ops").isEmpty() && frame.getJSONArray("missingPeerSeqRanges").length()==0 &&
            before==frame.getLong("contiguousPeerSeq")) return
        val salt=Wire.random(32)
        for(packet in Wire.pack(key(salt),salt,aad(repo.device,id),frame.toString().toByteArray())) {
            call("PUT","msg_"+now()+"_"+Wire.random(16).hex()+".bin",packet)
        }
    }
}
