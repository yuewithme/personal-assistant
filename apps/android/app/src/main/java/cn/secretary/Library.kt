package cn.secretary

import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.*

// https://github.com/NateScarlet/holiday-cn · MIT. Read the shared JSON unchanged; missing years are explicit.
fun workday(table: JSONObject, date: LocalDate): Boolean {
    require(table.getInt("year")==date.year)
    val override=table.list("days").find { it.getString("date")==date.toString() }
    return if(override!=null) !override.getBoolean("isOffDay") else date.dayOfWeek.value<=5
}

data class Library(
    val tasks: List<Reminder>, val records: List<Entry>, val projects: List<Project>,
    val works: Map<String,JSONObject>, val decisions: List<Decision>, val docs: List<Doc>,
    val crm: JSONObject, val peer: Peer?, val health: JSONObject, val calendar: Boolean, val files: Vault,
    val device: String, val folders: List<String>
) {
    val open=tasks.filter { !it.closed }
    val pair=crm.list("candidatePairs").firstOrNull { it.optString("status")=="pending" }
    val people=crm.list("people")
    val commitments=crm.list("commitments").filter { c -> c.optString("status")!="done" &&
        tasks.none { it.task_uid==c.string("reminderId") && it.closed } }
    fun person(id: String?)=people.find { it.string("id")==id }
    fun project(id: String?)=projects.find { it.project_uid==id }
}
@Synchronized fun Repository.library(): Library {
    val hidden=hidden()
    val projects=store.projects()
    val date=LocalDate.now()
    val tasks=store.tasks().filterNot { it.task_uid in hidden || it.status=="CANCELED" }
    val calendar=runCatching {
        context.assets.open("${date.year}.json").bufferedReader().use { workday(JSONObject(it.readText()),date) }
    }.isSuccess && tasks.filter { !it.closed && it.calendar_rule=="CN_WORKDAY_ADJUSTED" }.all { t ->
        t.notify_time_ms?.let { stamp(it,"yyyy")+".json" in context.assets.list("").orEmpty() } ?: true
    }
    return Library(tasks,
        store.records().filterNot { it.record_uid in hidden }, projects,
        projects.associate { it.project_uid to files.work(it).json() },
        store.conclusions(), files.documents(),files.crm.json(),store.connected(),alarms.health(),calendar,files,device,
        files.docs.walkTopDown().filter { it.isDirectory && it!=files.docs }.map { it.relativeTo(files.root).invariantSeparatorsPath }.toList())
}

fun Repository.importDirectory(uri: Uri) = write {
    files.importTree(uri)
    files.safe("projects").listFiles()?.filter { it.isDirectory }?.forEach { dir ->
        val w=File(dir,"workbench.json").json()
        val uid=w.string("id") ?: return@forEach
        if(store.project(uid)==null) store.put(fromWorkbench(w,dir.name))
    }
}
private fun fromWorkbench(w: JSONObject, slug: String): Project {
    val nodes=w.list("steps").map { s -> obj("nodeId" to s.getString("id"),"title" to s.optString("title"),
        "status" to s.optString("status"),"reminderId" to s.string("reminderId")) }
    return Project(w.getString("id"),slug,w.getString("name"),current_node_title=w.optString("currentNodeTitle"),
        nodes_json=JSONArray(nodes).toString(),updated_at_ms=now())
}

fun Repository.examples() = write {
    require(store.tasks().isEmpty() && store.projects().isEmpty() && !files.crm.exists() && files.documents().isEmpty())
    val sample=context.assets.open("examples.json").bufferedReader().use { JSONObject(it.readText()) }
    val crm=sample.getJSONObject("crm")
    crm.list("ledgerEntries").forEach { it.put("dateStr",LocalDate.now().toString()) }
    files.crm.atomic(crm.toString(2))
    val catalog=JSONArray()
    for(item in sample.list("files")) {
        val path=item.getString("path").removeSuffix(".xlsx").let { if(item.getString("path").endsWith(".xlsx")) "$it.sheet.json" else it }
        files.safe(path).atomic(item.get("content").toString())
        catalog.put(obj("path" to path,"projectId" to item.string("projectId")))
    }
    files.catalog.atomic(catalog.toString())
    for(w in sample.list("projects")) {
        val p=fromWorkbench(w,w.getString("id"))
        files.work(p).atomic(w.toString(2))
        saveProject(p)
    }
    for(item in sample.list("todos")) {
        val done=item.optBoolean("completed")
        val task=Reminder(task_uid=id(),title=item.getString("title"),project_uid=item.string("projectId"),
            latest_op_id=id(),updated_at_ms=now())
        val oldId=item.getString("id")
        // Use fresh identities on each device. Sample tasks deliberately carry no real alarm.
        for(c in crm.list("commitments")) if(c.string("reminderId")==oldId) c.put("reminderId",task.task_uid).put("dueLabel","待安排")
        for(p in store.projects()) {
            val nodes=JSONArray(p.nodes_json)
            val linked=nodes.objects().firstOrNull { it.string("reminderId")==oldId } ?: continue
            linked.put("reminderId",task.task_uid)
            saveProject(p.copy(nodes_json=nodes.toString()))
        }
        store.put(task)
        log("REMINDER",task.task_uid,"UPSERT",task.json(),op=task.latest_op_id)
        if(done) {
            val closed=task.change("COMPLETE",id())
            store.put(closed)
            log("REMINDER",task.task_uid,"COMPLETE",closed.json(),task.latest_op_id,closed.latest_op_id)
        }
    }
    files.crm.atomic(crm.toString(2))
    record("书房插座离地 320 毫米，记得给背板留好过线孔。","QUICK_NOTE")
}

fun grids(doc: Doc): List<Pair<String,List<List<String>>>> {
    val sheets=doc.data.optJSONArray("sheets")
    if(sheets!=null) return sheets.objects().map { sheet ->
        val cols=sheet.getJSONArray("columns")
        sheet.optString("name") to sheet.list("rows").map { r ->
            List(cols.length()) { r.getJSONObject("cells").string(cols.getString(it)).orEmpty() }
        }
    }
    val book=doc.data.getJSONObject("sheets")
    val order=doc.data.optJSONArray("sheetOrder")
    return (order?.let { a -> List(a.length()){ a.getString(it) } } ?: book.keys().asSequence().toList()).map { key ->
        val sheet=book.getJSONObject(key)
        val data=sheet.optJSONObject("cellData") ?: JSONObject()
        val rows=data.keys().asSequence().mapNotNull { it.toIntOrNull() }.sorted().map { data.getJSONObject(it.toString()) }.toList()
        val n=rows.flatMap { it.keys().asSequence().mapNotNull(String::toIntOrNull).toList() }.maxOrNull() ?: 0
        sheet.optString("name") to rows.map { r -> List(n+1) { i ->
            r.optJSONObject(i.toString())?.let { it.string("v") ?: it.string("f") }.orEmpty()
        } }
    }
}
