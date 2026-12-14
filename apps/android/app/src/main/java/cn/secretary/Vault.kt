package cn.secretary

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract as DC
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.security.MessageDigest
import java.time.*
import java.time.format.DateTimeFormatter
import java.util.Locale

fun sha256(file: File): String {
    val digest=MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
        val buffer=ByteArray(65536)
        while(true) {
            val count=input.read(buffer)
            if(count<0) break
            digest.update(buffer,0,count)
        }
    }
    return digest.digest().hex()
}
fun File.atomic(text: String) {
    parentFile!!.mkdirs()
    val tmp=File(parentFile,"."+id()+".tmp")
    tmp.writeText(text)
    check(tmp.renameTo(this))
}
fun File.json()=if(isFile) JSONObject(readText()) else JSONObject()
fun JSONObject.array(name: String): JSONArray = optJSONArray(name) ?: JSONArray().also { put(name,it) }
data class Doc(val path: String,val project: String?,val text: String) {
    val name get()=path.substringAfterLast('/').replace(".sheet.json",".xlsx").removeSuffix(".bitable.json")
    val data by lazy { if(path.endsWith(".json")) JSONObject(text) else JSONObject() }
}
fun money(n: Double)="¥"+java.text.NumberFormat.getNumberInstance(Locale.CHINA).format(n)
fun stamp(ms: Long,format: String="HH:mm")=Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern(format,Locale.CHINA))

class Vault(private val ctx: Context) {
    val root=File(ctx.filesDir,"PersonalAssistantVault")
    val assets=File(root,"assets").apply { mkdirs() }
    val docs=File(root,"docs").apply { mkdirs() }
    val crm=File(root,"memory/crm_ledger.json")
    val catalog=File(root,"memory/catalog.json")
    fun safe(path: String): File {
        require(path.split('/').none { it.isBlank() || it.endsWith(".") || it.endsWith(" ") || ':' in it || '\\' in it })
        return File(root,path).also { require(it.canonicalPath==it.absolutePath && it.path.startsWith(root.path+"/")) }
    }
    fun asset(input: InputStream, suffix: String): String {
        require(suffix.matches(Regex("[a-z0-9]{1,8}")))
        val tmp=File(root,id()+".part")
        try {
            input.use { source -> tmp.outputStream().use { source.copyTo(it) } }
            val hash=sha256(tmp)
            val path="assets/"+stamp(now(),"yyyy/MM")+"/"+hash+"."+suffix
            val target=safe(path)
            target.parentFile!!.mkdirs()
            if(!target.exists()) {
                val other=assets.walkTopDown().find { it.isFile && it.nameWithoutExtension==hash && sha256(it)==hash }
                if(other!=null) return other.relativeTo(root).invariantSeparatorsPath
                check(tmp.renameTo(target))
            }
            return path
        } finally { tmp.delete() }
    }
    fun documents(): List<Doc> {
        val index=if(catalog.isFile) JSONArray(catalog.readText()).objects().associateBy { it.getString("path") } else emptyMap()
        return docs.walkTopDown().filter { it.isFile && isDocument(it.name) }.map {
            val path=it.relativeTo(root).invariantSeparatorsPath
            Doc(path,index[path]?.string("projectId"),it.readText())
        }.sortedBy { it.path }.toList()
    }
    fun isDocument(name: String)=listOf(".md",".bitable.json",".sheet.json").any { name.endsWith(it,true) }
    fun append(path: String, text: String, images: List<String>) {
        require(path.startsWith("docs/") && path.endsWith(".md"))
        val f=safe(path)
        val content=images.map { safe(it).relativeTo(f.parentFile!!).invariantSeparatorsPath }
            .joinToString("\n\n") { "![现场照片]($it)" }
        f.atomic(listOf(f.readText(),text,content).filter(String::isNotBlank).joinToString("\n\n")+"\n")
    }
    fun status(doc: Doc,row: String,label: String) {
        val f=safe(doc.path)
        val data=f.json()
        val options=data.list("fields").first { it.getString("id")=="status" }.list("options")
        require(options.any { it.getString("label")==label })
        data.list("records").first { it.getString("id")==row }.getJSONObject("cells").put("status",label)
        f.atomic(data.toString(2))
        val fields=data.list("fields")
        val rows=listOf(fields.map { it.optString("name") })+data.list("records").map { r ->
            fields.map { r.getJSONObject("cells").string(it.getString("id")).orEmpty() }
        }
        safe(doc.path.removeSuffix(".bitable.json")+".csv").atomic(rows.joinToString("\r\n") { values ->
            values.joinToString(",") { "\""+it.replace("\"","\"\"")+"\"" }
        })
    }
    fun work(p: Project)=safe("projects/"+p.slug+"/workbench.json")
    fun boundReminder(p: Project, node: JSONObject): String? = node.string("reminderId") ?:
        work(p).json().list("steps").find { it.string("id")==node.string("nodeId") }?.string("reminderId")
    fun project(p: Project) {
        require('/' !in p.slug)
        val file=work(p)
        val w=file.json()
        val steps=w.list("steps").associateBy { it.optString("id") }
        val nodes=JSONArray(p.nodes_json).objects()
        val merged=nodes.map { n ->
            val row=steps[n.optString("nodeId")] ?: obj("id" to n.optString("nodeId"))
            row.put("title",n.optString("title")).put("status",n.optString("status"))
            n.string("reminderId")?.let { row.put("reminderId",it) }
            row
        }
        w.put("id",p.project_uid).put("name",p.name).put("steps",JSONArray(merged)).put("currentNodeTitle",p.current_node_title)
        file.atomic(w.toString(2))
        val brief=File(file.parentFile,"PROJECT_BRIEF.md")
        val existing=if(brief.exists()) brief.readText().substringBefore("\n## 手机进度") else "# "+p.name+"\n"
        brief.atomic(existing+"\n## 手机进度\n"+p.current_node_title+"\n"+merged.joinToString("\n") {
            (if(it.optString("status")=="done") "- [x] " else "- [ ] ")+it.optString("title")
        })
    }
    fun finish(task: String) {
        val state=crm.json()
        val rows=state.list("commitments").filter { it.string("reminderId")==task }
        if(rows.isEmpty()) return
        rows.forEach { it.put("status","done") }
        crm.atomic(state.toString(2))
    }
    fun add(c: Capture, task: String?=null) {
        val state=crm.json()
        val row=obj("id" to id())
        val title=c.title
        when(c.kind) {
            Kind.LEDGER -> {
                val m=Regex("""(\d+(?:\.\d+)?)\s*(?:元|块)?$""").find(title)!!
                state.array("ledgerEntries").put(row.put("amount",m.groupValues[1].toDouble())
                    .put("merchant",title.take(m.range.first).ifBlank { "随手记账" }).put("channel","手动")
                    .put("type","expense").put("dateStr",LocalDate.now().toString()).put("time",stamp(now())).put("verified",true))
            }
            Kind.CONTACT -> {
                val person=state.list("people").find { title.contains(it.getString("name")) } ?: run {
                    val name=title.removePrefix("我答应").split(Regex("借走|借给|借了|答应|欠我|归还|还给| ")).first().ifBlank { "待补联系人" }
                    obj("id" to id(),"name" to name).also { state.array("people").put(it) }
                }
                state.array("commitments").put(row.put("personId",person.getString("id")).put("personName",person.getString("name"))
                    .put("direction",if(title.startsWith("我答应") || title.startsWith("我借了")) "i_owe" else "waiting_on")
                    .put("title",title).put("status","open").put("reminderId",task).put("dueLabel",c.event?.let { stamp(it,"M月d日 HH:mm") } ?: "待安排"))
            }
            Kind.ITEM -> {
                val m=Regex("""^(.+?(?:抽屉|收纳盒|储物柜|库存))\s*(\d+\s*[根个件条盒包支枚套只]?)?\s*(.+)$""").find(title)?.groupValues
                state.array("inventory").put(row.put("name",m?.get(3) ?: title).put("location",m?.get(1) ?: "待归位").put("quantity",m?.get(2).orEmpty()))
            }
            else -> error("不能归入管家")
        }
        crm.atomic(state.toString(2))
    }
    fun settle(pair: String, split: Boolean) {
        val state=crm.json()
        val p=state.list("candidatePairs").first { it.getString("id")==pair && it.optString("status")=="pending" }
        val bill=state.list("ledgerEntries").first { !it.optBoolean("verified") && it.getDouble("amount")==p.getDouble("amount") &&
            p.getString("time").endsWith(it.getString("time")) }
        p.put("status",if(split) "split" else "merged")
        bill.put("verified",true).put("merchant",p.getString("merchant")).put("channel",p.getJSONObject("sourceA").getString("channel"))
        if(split) state.array("ledgerEntries").put(JSONObject(bill.toString()).put("id",id()).put("channel",p.getJSONObject("sourceB").getString("channel")))
        crm.atomic(state.toString(2))
    }

    // Import only open business files chosen via SAF. Never copy credentials or the desktop index.
    fun importTree(tree: Uri) {
        val cr=ctx.contentResolver
        fun walk(parent: String, dir: String) {
            val children=DC.buildChildDocumentsUriUsingTree(tree,parent)
            val cols=arrayOf(DC.Document.COLUMN_DOCUMENT_ID,DC.Document.COLUMN_DISPLAY_NAME,DC.Document.COLUMN_MIME_TYPE)
            cr.query(children,cols,null,null,null)!!.use { cursor ->
                while(cursor.moveToNext()) {
                    val key=cursor.getString(0)
                    val name=cursor.getString(1)
                    if('/' in name || name.startsWith('.')) continue
                    val path=dir+name
                    if(cursor.getString(2)==DC.Document.MIME_TYPE_DIR) {
                        if(dir.isNotEmpty() || name in listOf("docs","assets","memory","projects")) walk(key,"$path/")
                        continue
                    }
                    if(!(path.startsWith("docs/") && isDocument(name) ||
                        path.startsWith("assets/") || path in listOf("memory/catalog.json","memory/crm_ledger.json") ||
                        path.startsWith("projects/") && name in listOf("PROJECT_BRIEF.md","workbench.json"))) continue
                    val dest=safe(path)
                    if(dest.exists() && !path.endsWith("/workbench.json")) continue
                    val uri=DC.buildDocumentUriUsingTree(tree,key)
                    cr.openInputStream(uri)!!.use { source ->
                        if(dest.exists()) {
                            val old=dest.json()
                            val imported=JSONObject(source.bufferedReader().readText())
                            for(field in imported.keys()) if(!old.has(field) || field=="steps" && old.list("steps").none { it.has("reminderId") })
                                old.put(field,imported.get(field))
                            dest.atomic(old.toString(2))
                        } else {
                            dest.parentFile!!.mkdirs()
                            val temp=File(root,id()+".part")
                            temp.outputStream().use { source.copyTo(it) }
                            check(temp.renameTo(dest))
                        }
                    }
                }
            }
        }
        walk(DC.getTreeDocumentId(tree),"")
    }
}
