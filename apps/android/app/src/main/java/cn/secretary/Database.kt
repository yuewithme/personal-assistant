// Repository layout informed by github.com/android/nowinandroid (Apache-2.0).
// Adapted to the secretary's offline, causally ordered Room journal.
package cn.secretary

import androidx.room.*
import kotlinx.coroutines.flow.Flow
import org.json.JSONArray
import org.json.JSONObject

fun obj(vararg fields: Pair<String, Any?>) = JSONObject().apply {
    for ((key, value) in fields) put(key, value ?: JSONObject.NULL)
}
fun JSONObject.string(key: String) = if (isNull(key)) null else getString(key)
fun JSONObject.number(key: String) = if (isNull(key)) null else getLong(key)
fun JSONArray.objects() = List(length()) { getJSONObject(it) }
fun JSONObject.list(key: String) = optJSONArray(key)?.objects().orEmpty()
fun id(): String = java.util.UUID.randomUUID().toString()
fun now() = System.currentTimeMillis()

@Entity(tableName = "reminders")
data class Reminder(
    @PrimaryKey val task_uid: String,
    val title: String,
    val detail_note: String = "",
    val project_uid: String? = null,
    val source_record_uid: String? = null,
    val event_time_ms: Long? = null,
    val notify_time_ms: Long? = null,
    val lead_minutes: Double = 0.0,
    val time_anchor_mode: String = "FLOATING_WALL_TIME",
    val time_zone_id: String = "Asia/Shanghai",
    val calendar_rule: String = "GREGORIAN",
    val repeat_rule_json: String? = null,
    val urgency: String = "NORMAL",
    val status: String = "OPEN",
    val snooze_until_ms: Long? = null,
    val postpone_count: Long = 0,
    val latest_op_id: String,
    val base_op_id: String? = null,
    val conflict_fork_json: String? = null,
    val scheduled_op_id: String? = null,
    val actual_notify_time_ms: Long? = null,
    val acked_at_ms: Long? = null,
    val ack_seq: Long = 0,
    val ack_device_id: String? = null,
    val schedule_mode: String = "UNSCHEDULED",
    val updated_at_ms: Long
) {
    fun json() = obj(
        "task_uid" to task_uid,
        "title" to title,
        "detail_note" to detail_note,
        "project_uid" to project_uid,
        "source_record_uid" to source_record_uid,
        "event_time_ms" to event_time_ms,
        "notify_time_ms" to notify_time_ms,
        "lead_minutes" to lead_minutes,
        "time_anchor_mode" to time_anchor_mode,
        "time_zone_id" to time_zone_id,
        "calendar_rule" to calendar_rule,
        "repeat_rule_json" to repeat_rule_json,
        "urgency" to urgency,
        "status" to status,
        "snooze_until_ms" to snooze_until_ms,
        "postpone_count" to postpone_count,
        "latest_op_id" to latest_op_id,
        "base_op_id" to base_op_id,
        "conflict_fork_json" to conflict_fork_json,
        "scheduled_op_id" to scheduled_op_id,
        "actual_notify_time_ms" to actual_notify_time_ms,
        "acked_at_ms" to acked_at_ms,
        "ack_seq" to ack_seq,
        "ack_device_id" to ack_device_id,
        "schedule_mode" to schedule_mode,
        "updated_at_ms" to updated_at_ms
    )
    companion object {
        fun read(j: JSONObject) = Reminder(
            task_uid = j.getString("task_uid"),
            title = j.getString("title"),
            detail_note = j.optString("detail_note", ""),
            project_uid = j.string("project_uid"),
            source_record_uid = j.string("source_record_uid"),
            event_time_ms = j.number("event_time_ms"),
            notify_time_ms = j.number("notify_time_ms"),
            lead_minutes = j.optDouble("lead_minutes", 0.0),
            time_anchor_mode = j.optString("time_anchor_mode", "FLOATING_WALL_TIME"),
            time_zone_id = j.optString("time_zone_id", "Asia/Shanghai"),
            calendar_rule = j.optString("calendar_rule", "GREGORIAN"),
            repeat_rule_json = j.string("repeat_rule_json"),
            urgency = j.optString("urgency", "NORMAL"),
            status = j.optString("status", "OPEN"),
            snooze_until_ms = j.number("snooze_until_ms"),
            postpone_count = j.optLong("postpone_count", 0L),
            latest_op_id = j.getString("latest_op_id"),
            base_op_id = j.string("base_op_id"),
            conflict_fork_json = j.string("conflict_fork_json"),
            scheduled_op_id = j.string("scheduled_op_id"),
            actual_notify_time_ms = j.number("actual_notify_time_ms"),
            acked_at_ms = j.number("acked_at_ms"),
            ack_seq = j.optLong("ack_seq", 0L),
            ack_device_id = j.string("ack_device_id"),
            schedule_mode = j.optString("schedule_mode", "UNSCHEDULED"),
            updated_at_ms = j.getLong("updated_at_ms")
        )
    }
}

@Entity(tableName = "records")
data class Entry(
    @PrimaryKey val record_uid: String,
    val source_type: String,
    val occurred_at_ms: Long,
    val captured_at_ms: Long,
    val raw_text: String = "",
    val ocr_text: String = "",
    val ocr_state: String = "NONE",
    val asset_rel_path: String? = null,
    val audio_rel_path: String? = null,
    val group_uid: String? = null,
    val curation_tier: String = "RAW_STREAM",
    val privacy_scope: String = "NORMAL",
    val project_uid: String? = null,
    val origin_device_id: String,
    val latest_op_id: String,
    val updated_at_ms: Long
) {
    fun json() = obj(
        "record_uid" to record_uid,
        "source_type" to source_type,
        "occurred_at_ms" to occurred_at_ms,
        "captured_at_ms" to captured_at_ms,
        "raw_text" to raw_text,
        "ocr_text" to ocr_text,
        "ocr_state" to ocr_state,
        "asset_rel_path" to asset_rel_path,
        "audio_rel_path" to audio_rel_path,
        "group_uid" to group_uid,
        "curation_tier" to curation_tier,
        "privacy_scope" to privacy_scope,
        "project_uid" to project_uid,
        "origin_device_id" to origin_device_id,
        "latest_op_id" to latest_op_id,
        "updated_at_ms" to updated_at_ms
    )
    companion object {
        fun read(j: JSONObject) = Entry(
            record_uid = j.getString("record_uid"),
            source_type = j.getString("source_type"),
            occurred_at_ms = j.getLong("occurred_at_ms"),
            captured_at_ms = j.getLong("captured_at_ms"),
            raw_text = j.optString("raw_text", ""),
            ocr_text = j.optString("ocr_text", ""),
            ocr_state = j.optString("ocr_state", "NONE"),
            asset_rel_path = j.string("asset_rel_path"),
            audio_rel_path = j.string("audio_rel_path"),
            group_uid = j.string("group_uid"),
            curation_tier = j.optString("curation_tier", "RAW_STREAM"),
            privacy_scope = j.optString("privacy_scope", "NORMAL"),
            project_uid = j.string("project_uid"),
            origin_device_id = j.getString("origin_device_id"),
            latest_op_id = j.getString("latest_op_id"),
            updated_at_ms = j.getLong("updated_at_ms")
        )
    }
}

@Entity(tableName = "projects")
data class Project(
    @PrimaryKey val project_uid: String,
    val slug: String,
    val name: String,
    val status: String = "ACTIVE",
    val current_node_title: String = "",
    val waiting_on: String = "ME",
    val nodes_json: String = "[]",
    val updated_at_ms: Long
) {
    fun json() = obj(
        "project_uid" to project_uid,
        "slug" to slug,
        "name" to name,
        "status" to status,
        "current_node_title" to current_node_title,
        "waiting_on" to waiting_on,
        "nodes" to JSONArray(nodes_json),
        "updated_at_ms" to updated_at_ms
    )
    companion object {
        fun read(j: JSONObject) = Project(
            project_uid = j.getString("project_uid"),
            slug = j.getString("slug"),
            name = j.getString("name"),
            status = j.optString("status", "ACTIVE"),
            current_node_title = j.optString("current_node_title", ""),
            waiting_on = j.optString("waiting_on", "ME"),
            nodes_json = j.optJSONArray("nodes")?.toString() ?: "[]",
            updated_at_ms = j.getLong("updated_at_ms")
        )
    }
}

@Entity(tableName = "decisions")
data class Decision(
    @PrimaryKey val decision_uid: String,
    val project_uid: String,
    val topic_key: String,
    val statement: String,
    val evidence_level: String,
    val evidence_ref_json: String,
    val status: String = "ACTIVE",
    val supersedes_decision_uid: String? = null,
    val decided_at_ms: Long
) {
    fun json() = obj(
        "decision_uid" to decision_uid,
        "project_uid" to project_uid,
        "topic_key" to topic_key,
        "statement" to statement,
        "evidence_level" to evidence_level,
        "evidence_ref_json" to evidence_ref_json,
        "status" to status,
        "supersedes_decision_uid" to supersedes_decision_uid,
        "decided_at_ms" to decided_at_ms
    )
    companion object {
        fun read(j: JSONObject) = Decision(
            decision_uid = j.getString("decision_uid"),
            project_uid = j.getString("project_uid"),
            topic_key = j.getString("topic_key"),
            statement = j.getString("statement"),
            evidence_level = j.getString("evidence_level"),
            evidence_ref_json = j.getString("evidence_ref_json"),
            status = j.optString("status", "ACTIVE"),
            supersedes_decision_uid = j.string("supersedes_decision_uid"),
            decided_at_ms = j.getLong("decided_at_ms")
        )
    }
}

@Entity(tableName = "paired_devices")
data class Peer(
    @PrimaryKey val device_id: String,
    val device_name: String,
    val platform: String,
    val public_key_b64: String,
    val status: String = "ACTIVE",
    val permissions_health_json: String = "{}",
    val last_seen_at_ms: Long = 0,
    val endpoint: String = "",
    val confirmed: Long = 0,
    val requested: String = "[]",
    val local_key: String = ""
) {
    companion object {
        fun read(j: JSONObject) = Peer(
            device_id = j.getString("device_id"),
            device_name = j.getString("device_name"),
            platform = j.getString("platform"),
            public_key_b64 = j.getString("public_key_b64"),
            status = j.optString("status", "ACTIVE"),
            permissions_health_json = j.optString("permissions_health_json", "{}"),
            last_seen_at_ms = j.optLong("last_seen_at_ms", 0L),
            endpoint = j.optString("endpoint", ""),
            confirmed = j.optLong("confirmed", 0L),
            requested = j.optString("requested", "[]"),
            local_key = j.optString("local_key", "")
        )
    }
}

@Entity(tableName = "ops_log", indices = [Index(value = ["device_id","device_seq"], unique = true)])
data class Op(
    @PrimaryKey val op_id: String,
    val entity_type: String,
    val entity_uid: String,
    val base_op_id: String? = null,
    val device_id: String,
    val device_seq: Long,
    val lamport_clock: Long,
    val op_type: String,
    val payload_json: String,
    val created_at_ms: Long
) {
    fun json() = obj(
        "opId" to op_id,
        "entityType" to entity_type,
        "entityUid" to entity_uid,
        "baseOpId" to base_op_id,
        "deviceId" to device_id,
        "deviceSeq" to device_seq,
        "lamportClock" to lamport_clock,
        "opType" to op_type,
        "payloadJson" to payload_json,
        "createdAtMs" to created_at_ms
    )
    companion object {
        fun read(j: JSONObject) = Op(
            op_id = j.getString("opId"),
            entity_type = j.getString("entityType"),
            entity_uid = j.getString("entityUid"),
            base_op_id = j.string("baseOpId"),
            device_id = j.getString("deviceId"),
            device_seq = j.getLong("deviceSeq"),
            lamport_clock = j.getLong("lamportClock"),
            op_type = j.getString("opType"),
            payload_json = j.getString("payloadJson"),
            created_at_ms = j.getLong("createdAtMs")
        )
    }
}

@Entity(tableName = "local_state")
data class Local(@PrimaryKey val name: String, val value: String)

@Dao
interface Store {
    @Upsert fun put(row: Reminder)
    @Query("SELECT * FROM reminders WHERE task_uid=:key") fun reminder(key: String): Reminder?
    @Upsert fun put(row: Entry)
    @Query("SELECT * FROM records WHERE record_uid=:key") fun entry(key: String): Entry?
    @Upsert fun put(row: Project)
    @Query("SELECT * FROM projects WHERE project_uid=:key") fun project(key: String): Project?
    @Upsert fun put(row: Decision)
    @Query("SELECT * FROM decisions WHERE decision_uid=:key") fun decision(key: String): Decision?
    @Upsert fun put(row: Peer)
    @Query("SELECT * FROM paired_devices WHERE device_id=:key") fun peer(key: String): Peer?
    @Insert fun put(row: Op)
    @Query("SELECT * FROM ops_log WHERE op_id=:key") fun op(key: String): Op?
    @Upsert fun put(row: Local)
    @Query("SELECT value FROM local_state WHERE name=:key") fun value(key: String): String?
    @Query("SELECT op_id FROM ops_log WHERE entity_type='PROJECT' AND entity_uid=:key ORDER BY lamport_clock DESC LIMIT 1")
    fun projectHead(key: String): String?
    @Query("SELECT * FROM reminders ORDER BY notify_time_ms IS NULL, notify_time_ms") fun tasks(): List<Reminder>
    @Query("SELECT * FROM records ORDER BY captured_at_ms DESC") fun records(): List<Entry>
    @Query("SELECT * FROM projects") fun projects(): List<Project>
    @Query("SELECT * FROM decisions WHERE status='ACTIVE'") fun conclusions(): List<Decision>
    @Query("SELECT * FROM paired_devices WHERE status='ACTIVE' ORDER BY last_seen_at_ms DESC LIMIT 1") fun connected(): Peer?
    @Query("SELECT coalesce(max(lamport_clock),0) FROM ops_log") fun clock(): Long
    @Query("SELECT coalesce(max(device_seq),0) FROM ops_log WHERE device_id=:device") fun sequence(device: String): Long
    @Query("SELECT * FROM ops_log WHERE device_id=:device AND device_seq>:after ORDER BY device_seq")
    fun outgoing(device: String, after: Long): List<Op>
    @Query("SELECT value FROM local_state WHERE name='revision'") fun changes(): Flow<String?>
    @Query("SELECT * FROM records WHERE source_type='SCREENSHOT' AND origin_device_id=:origin ORDER BY captured_at_ms DESC LIMIT 1")
    fun previous(origin: String): Entry?
}

@Database(entities = [Reminder::class, Entry::class, Project::class, Decision::class, Peer::class, Op::class, Local::class],
    version = 1, exportSchema = false)
abstract class LibraryDb : RoomDatabase() {
    abstract fun store(): Store
}
