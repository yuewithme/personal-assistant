package cn.secretary

import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.time.ZoneId

class Exchange(private val repo: Repository) {
    private val db = repo.store

    fun pair(identity: JSONObject, endpoint: String): Peer {
        val peer=Peer.read(identity).copy(endpoint=endpoint,last_seen_at_ms=now(),local_key=repo.secrets.identity.publicKey)
        require(peer.platform=="WINDOWS" && peer.status=="ACTIVE" && peer.device_id!=repo.device)
        require(db.peer(peer.device_id)?.status!="REVOKED")
        repo.write { db.put(peer); db.put(Local("bootstrap:"+peer.device_id,"pending")) }
        return peer
    }
    fun peer(id: String) = requireNotNull(db.peer(id)).also {
        require(it.status=="ACTIVE" && it.local_key==repo.secrets.identity.publicKey) { "需要重新扫码配对" }
    }
    fun bootstrap(id: String, data: JSONObject) {
        val tasks=mutableListOf<String>()
        repo.write {
            for(row in data.list("reminders")) {
                val t=Reminder.read(row)
                if(db.reminder(t.task_uid)!=null) continue
                db.put(t)
                // History can follow the snapshot. Do not replay ancestors over a scheduled head.
                db.put(Local("snapshot:"+t.task_uid,t.latest_op_id))
                tasks.add(t.task_uid)
            }
            for(row in data.list("projects")) {
                val p=Project.read(row)
                if(db.project(p.project_uid)==null) db.put(p)
            }
            db.put(Local("bootstrap:"+id,"done"))
        }
        repo.alarms.batch(tasks, true)
    }
    private fun pending(id: String) = JSONArray(db.value("pending:$id") ?: "[]").objects().map(Op::read)
    fun envelope(id: String): JSONObject {
        val peer=peer(id)
        val ranges=JSONArray(peer.requested)
        val requested=List(ranges.length()) { ranges.getJSONArray(it).let { a -> a.getLong(0)..a.getLong(1) } }
        val outgoing=db.outgoing(repo.device,peer.confirmed).filter { op ->
            requested.isEmpty() || requested.any { op.device_seq in it }
        }
        val through=db.sequence(id)
        val gaps=missing(through,pending(id).map { it.device_seq })
        return obj("protocolVersion" to 1,"senderDeviceId" to repo.device,"senderLamportClock" to db.clock(),
            "contiguousPeerSeq" to through,"missingPeerSeqRanges" to JSONArray(gaps.map { JSONArray(listOf(it.first,it.last)) }),
            "ops" to JSONArray(outgoing.map(Op::json)),
            "alarmAcks" to JSONArray(outgoing.filter { it.op_type=="ALARM_ACK" }.map { JSONObject(it.payload_json) }),
            "permissionsHealth" to repo.alarms.health())
    }

    fun receive(id: String, frame: JSONObject): Long {
        val affected=mutableSetOf<String>()
        val through=repo.write {
            val p=peer(id)
            val confirmed=frame.getLong("contiguousPeerSeq")
            require(frame.getInt("protocolVersion")==1 && frame.getString("senderDeviceId")==id &&
                confirmed in 0..db.sequence(repo.device))
            var seq=db.sequence(id)
            val queue=pending(id).associateBy { it.device_seq }.toSortedMap()
            val mirrored=mutableSetOf<List<String>>()
            fun signature(a: JSONObject)=listOf("taskUid","scheduledOpId","ackedAtMs","ackSeq").map { a.optString(it) }
            for(j in frame.getJSONArray("ops").objects()) {
                val op=Op.read(j)
                require(op.device_id==id && op.device_seq>0 && op.op_id.isNotBlank())
                if(op.op_type=="ALARM_ACK") mirrored.add(signature(JSONObject(op.payload_json)))
                if(op.device_seq<=seq) {
                    val old=db.op(op.op_id)
                    require(old?.device_id==id && old.device_seq==op.device_seq)
                    continue
                }
                require(queue[op.device_seq]?.op_id?.let { it==op.op_id }!=false)
                queue[op.device_seq]=op
            }
            while(true) {
                val op=queue.remove(seq+1) ?: break
                db.put(op)
                apply(op,affected)
                seq++
            }
            for(a in frame.list("alarmAcks")) if(signature(a) !in mirrored) {
                val t=db.reminder(a.getString("taskUid")) ?: continue
                if(db.op(a.getString("scheduledOpId"))?.entity_uid==t.task_uid) db.put(t.withAck(a,id))
            }
            db.put(Local("pending:$id",JSONArray(queue.values.map(Op::json)).toString()))
            db.put(p.copy(last_seen_at_ms=now(),confirmed=maxOf(confirmed,p.confirmed),
                permissions_health_json=frame.optJSONObject("permissionsHealth")?.toString() ?: p.permissions_health_json,
                requested=if(confirmed>=p.confirmed) frame.optJSONArray("missingPeerSeqRanges")?.toString() ?: "[]" else p.requested))
            seq
        }
        repo.alarms.batch(affected,false)
        return through
    }

    private fun apply(op: Op, affected: MutableSet<String>) {
        val row=JSONObject(op.payload_json)
        val uid=op.entity_uid
        when(op.entity_type) {
            "RECORD" -> db.put(Entry.read(row).copy(record_uid=uid,latest_op_id=op.op_id))
            "PROJECT" -> {
                val p=Project.read(row).copy(project_uid=uid)
                db.put(p)
                repo.files.project(p)
            }
            "DECISION" -> {
                val decision=Decision.read(row).copy(decision_uid=uid)
                decision.supersedes_decision_uid?.let { db.decision(it) }?.let { db.put(it.copy(status="SUPERSEDED")) }
                db.put(decision)
            }
            "MEMORY_TOMBSTONE" -> db.put(Local("tombstone:$uid",op.payload_json))
            "REMINDER" -> {
                val existing=db.reminder(uid)
                val marker=db.value("snapshot:$uid")
                if(!marker.isNullOrEmpty()) {
                    if(marker==op.op_id) db.put(Local("snapshot:$uid",""))
                    return
                }
                if(op.op_type=="ALARM_ACK") {
                    require(row.getString("scheduledOpId")==op.base_op_id)
                    if(existing!=null) db.put(existing.withAck(row,op.device_id))
                    return
                }
                val t=Reminder.read(row)
                require(t.task_uid==uid && t.latest_op_id==op.op_id && t.base_op_id==op.base_op_id)
                val result=when {
                    op.op_type=="UPSERT" -> existing ?: t
                    existing==null -> error("没有这条提醒的创建记录")
                    else -> {
                        val resolved=if(op.op_type=="RESOLVE_CONFLICT") row.getJSONArray("resolvedOpIds").let { a ->
                            List(a.length()) { a.getString(it) }
                        } else null
                        merge(existing, db.op(existing.latest_op_id)?.device_id ?: repo.device,t,op.device_id,resolved)
                    }
                }
                if(existing!=result) {
                    db.put(result)
                    if(result.status=="DONE") repo.finishLinks(result,false)
                    affected.add(uid)
                }
            }
            else -> error("不允许同步设备授权")
        }
    }
}
