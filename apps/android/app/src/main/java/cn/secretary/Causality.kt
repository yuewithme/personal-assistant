package cn.secretary

import org.json.JSONArray
import org.json.JSONObject

val Reminder.closed get() = status == "DONE" || status == "CANCELED"
val Reminder.forks get() = conflict_fork_json?.let { JSONArray(it).objects() }.orEmpty()
fun Reminder.tip(device: String) = obj("opId" to latest_op_id, "baseOpId" to base_op_id,
    "deviceId" to device, "eventTimeMs" to event_time_ms, "notifyTimeMs" to notify_time_ms, "status" to status)

fun Reminder.change(kind: String, op: String, at: Long? = null, notify: Long? = null): Reminder {
    require(!closed && (kind == "RESOLVE_CONFLICT") == (conflict_fork_json != null))
    val next = copy(latest_op_id=op, base_op_id=latest_op_id, updated_at_ms=now(),
        snooze_until_ms=null, conflict_fork_json=null)
    return when (kind) {
        "SNOOZE" -> next.copy(status="SNOOZED", snooze_until_ms=requireNotNull(at), notify_time_ms=at, postpone_count=postpone_count+1)
        "RESCHEDULE", "RESOLVE_CONFLICT" -> {
            val planned = notify ?: at?.minus((lead_minutes*60000).toLong())
            next.copy(status="OPEN", event_time_ms=at, notify_time_ms=planned,
                lead_minutes=if (at!=null && planned!=null) (at-planned)/60000.0 else lead_minutes,
                postpone_count=postpone_count + if(kind=="RESCHEDULE") 1 else 0)
        }
        "DISMISS" -> next.copy(status="DISMISSED_UNRESOLVED")
        "COMPLETE" -> next.copy(status="DONE")
        "CANCEL" -> next.copy(status="CANCELED")
        else -> error("未知提醒操作")
    }
}

fun merge(current: Reminder, headDevice: String, candidate: Reminder, device: String,
          resolved: List<String>? = null): Reminder {
    if (current.closed || current.latest_op_id == candidate.latest_op_id) return current
    val next = candidate.copy(scheduled_op_id=current.scheduled_op_id, actual_notify_time_ms=current.actual_notify_time_ms,
        ack_seq=current.ack_seq, acked_at_ms=current.acked_at_ms, ack_device_id=current.ack_device_id,
        schedule_mode=current.schedule_mode, conflict_fork_json=null)
    val tips=current.forks
    if (resolved!=null) {
        val ids=tips.map { it.getString("opId") }
        require(ids.size>=2 && ids.size==resolved.size && ids.all { it in resolved } && next.base_op_id!=null && next.base_op_id in ids)
        return next
    }
    val head=current.latest_op_id==next.base_op_id
    if (tips.isEmpty()) {
        if (head) return next
        if (current.status==next.status && current.event_time_ms==next.event_time_ms && current.notify_time_ms==next.notify_time_ms) return current
    }
    val branches=tips.ifEmpty { listOf(current.tip(headDevice)) }.filter { it.getString("opId")!=next.base_op_id } + next.tip(device)
    return (if (head) next else current).copy(conflict_fork_json=JSONArray(branches).toString(),
        updated_at_ms=maxOf(current.updated_at_ms,next.updated_at_ms))
}

fun mode(notifications: Boolean, exact: Boolean) = when {
    !notifications -> "PERMISSION_BLOCKED"
    exact -> "EXACT"
    else -> "INEXACT_FALLBACK"
}
fun ack(task: Reminder, actual: Long?, mode: String, seq: Long, at: Long=now()): JSONObject {
    require(seq>0 && (mode=="PERMISSION_BLOCKED")== (actual==null))
    return obj("taskUid" to task.task_uid,"scheduledOpId" to task.latest_op_id,"actualNotifyTimeMs" to actual,
        "scheduleMode" to mode,"ackedAtMs" to at,"ackSeq" to seq)
}
fun Reminder.withAck(a: JSONObject, source: String): Reminder {
    require(a.getString("taskUid")==task_uid)
    val seq=a.optLong("ackSeq",0)
    val time=a.getLong("ackedAtMs")
    val target=a.getString("scheduledOpId")
    if (closed || (scheduled_op_id==latest_op_id && conflict_fork_json==null && target!=latest_op_id)) return this
    if (ack_device_id==source && ack_seq>0 && a.has("ackSeq")) {
        if (seq<=ack_seq) return this
    } else if (acked_at_ms!=null && time<acked_at_ms) return this
    val mode=a.getString("scheduleMode")
    val actual=a.number("actualNotifyTimeMs")
    require(mode in listOf("EXACT","INEXACT_FALLBACK","PERMISSION_BLOCKED") && (actual!=null || mode=="PERMISSION_BLOCKED"))
    return copy(ack_device_id=source, ack_seq=seq, acked_at_ms=time, actual_notify_time_ms=actual,
        schedule_mode=mode, scheduled_op_id=target, updated_at_ms=maxOf(updated_at_ms,time))
}

fun group(previous: Entry?, entry: Entry): String? {
    if (entry.source_type!="SCREENSHOT" || entry.group_uid!=null) return entry.group_uid
    return previous?.takeIf { it.source_type=="SCREENSHOT" && it.origin_device_id==entry.origin_device_id &&
        it.project_uid==entry.project_uid && entry.captured_at_ms-it.captured_at_ms in 0..15000 }?.group_uid ?: entry.record_uid
}
fun missing(through: Long, pending: List<Long>): List<LongRange> {
    var expected=through+1
    return buildList {
        for(seq in pending.sorted()) {
            if (seq>expected) add(expected until seq)
            expected=maxOf(expected,seq+1)
        }
    }
}
const val publicLabel="个人秘书 · 1 项到期提醒"
fun notificationText(task: Reminder, unlocked: Boolean) = if (unlocked) task.title else publicLabel
