// github.com/android/nowinandroid · Apache-2.0 · Room as local source, adapted for offline causal sync.
package cn.secretary

import android.app.Application
import android.content.Context
import androidx.work.*
import java.util.concurrent.TimeUnit
import androidx.room.Room
import kotlinx.coroutines.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.ZoneId
import java.util.concurrent.Callable

class Secretary : Application() {
    val repo by lazy { Repository(this) }
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    override fun onCreate() {
        super.onCreate()
        Alarms.channel(this)
        scope.launch {
            repo.restore()
            queueSync(this@Secretary, periodic=true)
        }
    }
}
val Context.app get() = applicationContext as Secretary
val Context.repo get() = app.repo

class Repository(val context: Context) {
    val database = Room.databaseBuilder(context, LibraryDb::class.java, "secretary.db").build()
    val store = database.store()
    val files = Vault(context)
    val secrets = Secrets(context)
    val alarms = Alarms(this)
    val sync = Exchange(this)
    val updates by lazy { Updates(this) }
    val device by lazy {
        store.value("identity") ?: id().also { store.put(Local("identity",it)) }
    }

    @Synchronized fun <T> write(block: () -> T): T {
        val before = store.sequence(device)
        val result = database.runInTransaction(Callable {
            block().also { store.put(Local("revision",id())) }
        })
        if (store.sequence(device)>before) queueSync(context)
        context.app.scope.launch { refreshWidget(context) }
        return result
    }
    fun log(kind: String, uid: String, type: String, payload: JSONObject, base: String? = null, op: String = id()) {
        store.put(Op(op,kind,uid,base,device,store.sequence(device)+1,store.clock()+1,type,payload.toString(),now()))
    }
    private fun create(c: Capture, project: String?, source: String?): Reminder {
        require(c.choices.isEmpty() && c.title.isNotBlank())
        val t=Reminder(task_uid=id(),title=c.title,project_uid=project,source_record_uid=source,
            event_time_ms=c.event,notify_time_ms=c.notify,lead_minutes=c.lead.toDouble(),
            time_zone_id=ZoneId.systemDefault().id,latest_op_id=id(),updated_at_ms=now())
        store.put(t)
        log("REMINDER",t.task_uid,"UPSERT",t.json(),op=t.latest_op_id)
        return t
    }
    fun capture(c: Capture, project: String?=null, source: String?=null, nextStep: Boolean=false) {
        var task: Reminder?=null
        write {
            when(c.kind) {
                Kind.NOTE -> record(c.title.replaceFirst(Regex("^(速记|笔记|记录一下)[：: ]*"),""),"QUICK_NOTE")
                Kind.LEDGER, Kind.ITEM -> files.add(c)
                Kind.CONTACT, Kind.TODO -> {
                    val t=create(c,project,source)
                    task=t
                    if(c.kind==Kind.CONTACT) files.add(c,t.task_uid)
                    if(source!=null) curate(source,project)
                    if(nextStep && project!=null) {
                        val p=store.project(project)!!
                        val nodes=JSONArray(p.nodes_json).put(obj("nodeId" to id(),"title" to t.title,"status" to "current","reminderId" to t.task_uid))
                        saveProject(p.copy(current_node_title=t.title,nodes_json=nodes.toString(),status="ACTIVE",waiting_on="ME"))
                    }
                }
            }
        }
        task?.let { alarms.schedule(it.task_uid) }
    }
    fun saveProject(p: Project) {
        val updated=p.copy(updated_at_ms=now())
        log("PROJECT",p.project_uid,"UPSERT",updated.json(),store.projectHead(p.project_uid))
        store.put(updated)
        files.project(updated)
    }
    fun record(text: String, type: String, image: String?=null, audio: String?=null, time: Long=now()): Entry {
        val entry=Entry(record_uid=id(),source_type=type,occurred_at_ms=time,captured_at_ms=time,raw_text=text,
            asset_rel_path=image,audio_rel_path=audio,origin_device_id=device,latest_op_id=id(),updated_at_ms=now(),
            ocr_state=if(image!=null) "PENDING_IDLE" else "NONE")
        val grouped=entry.copy(group_uid=group(store.previous(device),entry))
        return save(grouped)
    }
    fun save(entry: Entry): Entry {
        val old=store.entry(entry.record_uid)
        val row=entry.copy(latest_op_id=id(),updated_at_ms=now())
        if(row.privacy_scope!="LOCAL_ONLY") log("RECORD",row.record_uid,"UPSERT",row.json(),old?.latest_op_id,row.latest_op_id)
        store.put(row)
        return row
    }
    fun curate(uid: String, project: String?) {
        val r=store.entry(uid) ?: return
        save(r.copy(project_uid=project,curation_tier="LINKED_EVIDENCE"))
    }
    fun change(uid: String, op: String, kind: String, at: Long?=null, notify: Long?=null,
               tips: List<String>?=null): Boolean {
        val changed=write {
            val t=store.reminder(uid) ?: return@write false
            if(t.latest_op_id!=op || t.closed || t.forks.isNotEmpty() && kind!="RESOLVE_CONFLICT") return@write false
            val next=t.change(kind,id(),at,notify)
            val payload=next.json()
            if(kind=="RESOLVE_CONFLICT") {
                val current=t.forks.map { it.getString("opId") }
                require(current.size>=2 && current==tips)
                payload.put("resolvedOpIds",JSONArray(current))
            }
            log("REMINDER",uid,kind,payload,op,next.latest_op_id)
            store.put(next)
            if(kind=="COMPLETE") finishLinks(next,true)
            true
        }
        if(changed) alarms.schedule(uid)
        return changed
    }
    fun finishLinks(task: Reminder, local: Boolean) {
        files.finish(task.task_uid)
        val project=task.project_uid?.let(store::project) ?: return
        val nodes=JSONArray(project.nodes_json)
        val step=nodes.objects().firstOrNull { files.boundReminder(project,it)==task.task_uid } ?: return
        step.put("status","done")
        val next=nodes.objects().find { it.optString("status")=="current" }
        val updated=project.copy(nodes_json=nodes.toString(),current_node_title=next?.optString("title") ?: "待排下一步",
            status=if (next==null) "WAITING_NEXT_STEP" else "ACTIVE")
        if(local) saveProject(updated) else { store.put(updated); files.project(updated) }
    }
    fun receipts(rows: List<Triple<Reminder,Long?,String>>) = write {
        for ((task,actual,mode) in rows) {
        val t=store.reminder(task.task_uid) ?: continue
        if(t.latest_op_id!=task.latest_op_id || t.conflict_fork_json!=null || t.closed) continue
        val seq=maxOf(store.value("ack_seq")?.toLong() ?: 0, if(t.ack_device_id==device) t.ack_seq else 0)+1
        val a=ack(t,actual,mode,seq)
        store.put(Local("ack_seq",seq.toString()))
        store.put(t.withAck(a,device))
        log("REMINDER",t.task_uid,"ALARM_ACK",a,t.latest_op_id)
        }
    }
    fun hidden()=JSONArray(store.value("trash") ?: "[]").let { a -> List(a.length()){a.getString(it)}.toSet() }
    fun trash(ids: List<String>, remove: Boolean) {
        write {
            val hidden=hidden().toMutableSet()
            if(remove) hidden.addAll(ids) else hidden.removeAll(ids.toSet())
            store.put(Local("trash",JSONArray(hidden).toString()))
        }
        ids.forEach { uid ->
            val t=store.reminder(uid) ?: return@forEach
            alarms.schedule(uid)
            if(remove) {
                // Survives activity disposal and process death. An undo clears the tombstone first.
                val request=OneTimeWorkRequestBuilder<TrashWorker>().setInitialDelay(5,TimeUnit.SECONDS)
                    .setInputData(workDataOf("task" to uid,"op" to t.latest_op_id)).build()
                WorkManager.getInstance(context).enqueueUniqueWork("trash:$uid",ExistingWorkPolicy.REPLACE,request)
            }
        }
    }
    @Synchronized fun finalizeTrash(uid: String, op: String) {
        if(uid in hidden()) change(uid,op,"CANCEL")
    }
    fun restore(force: Boolean=false) {
        alarms.restore(force)
        if(store.records().any { it.origin_device_id==device && it.ocr_state=="PENDING_IDLE" }) queueOcr(context)
    }
}

class TrashWorker(ctx: Context, params: WorkerParameters): CoroutineWorker(ctx, params) {
    override suspend fun doWork()=withContext(Dispatchers.IO) {
        applicationContext.repo.finalizeTrash(inputData.getString("task")!!,inputData.getString("op")!!)
        Result.success()
    }
}
