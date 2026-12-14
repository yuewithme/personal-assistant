package cn.secretary

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.*
import org.json.JSONObject
import java.time.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable fun Sheet(a: MainActivity,lib: Library,ui: ScreenState,p: Panel) {
    fun finish() { ui.sheet=null }
    fun write(message: String,block: ()->Unit) {
        finish()
        a.runIO(message) { a.repo.write { block() } }
    }
    val task=lib.tasks.find { it.task_uid==p.id }
    val entries=lib.records.filter { it.record_uid==p.id || it.record_uid in p.group }
    val record=entries.firstOrNull()
    val text=entries.joinToString("\n") { it.raw_text.ifBlank { it.ocr_text } }.trim()
    val photos=entries.mapNotNull { it.asset_rel_path }
    fun detail(group: String)=lib.crm.list(group).find { it.string("id")==p.id }
    fun card(key: String?) { if(key!=null) ui.sheet=Panel("名片",key) }
    when(p.kind) {
        "连接与权限" -> Connection(a,lib)
        "版本更新" -> UpdateSheet(a)
        "信箱" -> MailForm(a)
        "载入示例" -> {
            Title("载入示例资料")
            Text("将书房书柜、联系人和账单样本加入当前个人库。示例待办不设闹钟，配对后会同步到电脑。")
            Button({ finish();a.runIO("已载入示例") { a.repo.examples() } }) { Text("载入") }
        }
        "待办" -> if(task!=null) {
            Title(task.title)
            Sub(task.event_time_ms?.let { stamp(it,"M月d日 HH:mm") } ?: "待安排")
            if(task.conflict_fork_json!=null) Decide(a,lib,task,null)
            else if(!task.closed) {
                Line("完成") { finish();a.runIO { a.repo.change(task.task_uid,task.latest_op_id,"COMPLETE") } }
                Line("改期") { ui.sheet=Panel("改期",task.task_uid,task.latest_op_id) }
                Line("改项目") { ui.sheet=p.copy(kind="改归属") }
                Line("删除") { a.delete(listOf(task.task_uid)) }
            } else Sub("已办结")
        }
        "改期" -> if(task==null || task.closed || task.latest_op_id!=p.key) Sub("这条提醒已更新，请重新打开")
        else if(task.conflict_fork_json!=null) Decide(a,lib,task,null)
        else {
            Title(task.title)
            val start=task.event_time_ms?.let { Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault()) }
            var date by remember { mutableStateOf(start?.toLocalDate() ?: LocalDate.now()) }
            var time by remember { mutableStateOf(start?.toLocalTime()) }
            Line("日期",date.toString()) {
                DatePickerDialog(a,{ _,y,m,d -> date=LocalDate.of(y,m+1,d) },date.year,date.monthValue-1,date.dayOfMonth).show()
            }
            Line("时间",time?.toString() ?: "点选时间") {
                val initial=time ?: LocalTime.now()
                TimePickerDialog(a,{ _,h,m -> time=LocalTime.of(h,m) },initial.hour,initial.minute,true).show()
            }
            Button({
                val at=date.atTime(time!!).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
                finish()
                a.runIO { if(!a.repo.change(p.id,p.key,"RESCHEDULE",at)) error("提醒已更新") }
            },enabled=time!=null,modifier=whole) { Text("确认改期") }
        }
        "记录" -> if(record!=null) {
            Title("收集记录")
            if(text!="") Text(text,maxLines=5)
            Line("设为待办") { ui.sheet=p.copy(kind="派生") }
            Line("追加到文档") { ui.sheet=p.copy(kind="追加到文档") }
            Line("归入项目") { ui.sheet=p.copy(kind="改归属") }
            Line("删除") { a.delete(entries.map { it.record_uid }) }
        }
        "派生" -> if(record!=null) {
            Title("设为待办")
            Composer(a,ui,text,record.project_uid,record.record_uid)
        }
        "改归属" -> {
            Title("归入项目")
            if(lib.projects.isEmpty()) Sub("还没有项目，请先连接电脑或导入资料")
            for(proj in lib.projects) Line(proj.name) {
                write("已归入 "+proj.name) {
                    entries.forEach { a.repo.curate(it.record_uid,proj.project_uid) }
                    if(task!=null) a.repo.store.put(task.copy(project_uid=proj.project_uid))
                }
            }
        }
        "追加到文档" -> {
            Title(p.kind)
            if(lib.docs.none { it.path.endsWith(".md") }) Sub("请先在资料页导入文档")
            lib.docs.filter { it.path.endsWith(".md") }.forEach { doc ->
                Line(doc.name) {
                    write("已追加到文末") {
                        lib.files.append(doc.path,text.ifBlank { if(photos.isEmpty()) "语音记录" else "" },photos)
                        entries.forEach { a.repo.curate(it.record_uid,doc.project ?: it.project_uid) }
                    }
                }
            }
        }
        "追加图文" -> {
            Title("追加到文末")
            var note by remember { mutableStateOf("") }
            var photo by remember { mutableStateOf<Uri?>(null) }
            OutlinedTextField(note,{note=it},whole,placeholder={ Text("写下现场笔记…") })
            Choice(if(photo==null) "添加照片" else "已选一张照片") { a.picked={ photo=it };a.pick() }
            Button({
                val image=photo
                finish()
                a.runIO("已追加到文末") {
                    val path=image?.let { lib.files.asset(a.contentResolver.openInputStream(it)!!,if(a.contentResolver.getType(it)=="image/png") "png" else "jpg") }
                    a.repo.write { lib.files.append(p.id,note,listOfNotNull(path)) }
                }
            },whole,enabled=photo!=null || note.isNotBlank()) { Text("追加") }
        }
        "选择状态","表格记录" -> {
            val doc=lib.docs.first { it.path==p.id }
            val cells=doc.data.list("records").first { it.string("id")==p.key }.getJSONObject("cells")
            Title(cells.optString("title"))
            if(p.kind=="选择状态") doc.data.options().forEach { opt ->
                val label=opt.getString("label")
                Line(label,if(cells.string("status")==label) "当前状态" else "") { write("已更新状态") { lib.files.status(doc,p.key,label) } }
            } else doc.data.list("fields").forEach { f ->
                val key=f.getString("id")
                val v=cells.string(key)
                if(!v.isNullOrBlank() && key!="title") when {
                    key=="status" -> Line(v) { ui.sheet=p.copy(kind="选择状态") }
                    f.string("kind")=="person" -> Line(lib.person(v)?.optString("name") ?: "联系人") { card(v) }
                    else -> { Sub(f.optString("name"));Text(v) }
                }
            }
        }
        "名片" -> lib.person(p.id)?.let { person ->
            Title(person.optString("name"))
            listOf("role","contactInfo","resources","communicationPref","privateNote").mapNotNull { person.string(it) }
                .filter(String::isNotBlank).forEach { Text(it,fontSize=15.sp) }
            lib.commitments.filter { it.string("personId")==p.id }.forEach { c ->
                Line(c.optString("title")) { ui.sheet=Panel("往来",c.getString("id")) }
            }
        }
        "往来" -> detail("commitments")?.let { c ->
            Title(c.optString("title"))
            Sub(c.optString("contextNote"))
            Line(c.optString("personName")) { card(c.string("personId")) }
            val t=lib.tasks.find { it.task_uid==c.string("reminderId") }
            if(t!=null && !t.closed) {
                Line("完成") { finish();a.runIO { a.repo.change(t.task_uid,t.latest_op_id,"COMPLETE") } }
                Line("改期") { ui.sheet=Panel("改期",t.task_uid,t.latest_op_id) }
            } else if(t==null && c.optString("status")!="done") Line("完成") { write("已办结") {
                c.string("reminderId")?.let { lib.files.finish(it) }
            } }
        }
        "合并账单" -> Decide(a,lib,null,lib.pair)
        "账单" -> detail("ledgerEntries")?.let {
            Title(it.optString("merchant"));Title(money(it.getDouble("amount")))
            Sub(it.optString("channel")+" · "+it.optString("time"))
        }
        "物品" -> detail("inventory")?.let {
            Title(it.optString("name")); Text(it.optString("location")); Sub(it.optString("quantity"))
        }
    }
}
@Composable private fun Connection(a: MainActivity,lib: Library) {
    Title("连接我的电脑")
    lib.peer?.let { Sub(it.device_name+" · "+stamp(it.last_seen_at_ms,"M月d日 HH:mm")) }
    Line("扫描配对码") { a.pair() }
    Line("从相册选择配对码") { a.pickCode() }
    if(lib.peer!=null) Line("立即同步") { a.connect() }
    val update by a.repo.updates.available.collectAsState()
    Line("版本更新",update?.let { "发现新版本 "+it.name } ?: "当前版本 "+a.repo.updates.current) { a.ui.sheet=Panel("版本更新") }
    Line("加密信箱") { a.ui.sheet=Panel("信箱") }
    Line("导入个人库","从所选文件夹补充手机上缺少的资料") { a.ui.sheet=null; a.folder() }
    Section("手机权限")
    for((key,label) in listOf("notifications" to "到期通知","exactAlarm" to "精确闹钟","notificationListener" to "通知使用权","batteryUnrestricted" to "后台运行")) {
        Line(label,if(lib.health.optBoolean(key)) "已开启" else if(key=="notificationListener") "未使用" else "前往设置") {
            a.permission(key)
        }
    }
}
@Composable private fun UpdateSheet(a: MainActivity) {
    val updates=a.repo.updates
    val offer by updates.available.collectAsState()
    val progress by updates.progress.collectAsState()
    val item=offer
    Title(item?.let { "发现新版本 "+it.name } ?: "版本更新")
    Sub("当前版本 "+updates.current)
    if(item!=null) {
        if(item.notes.isNotBlank()) Text(item.notes)
        Sub("安装包约 "+(item.size+1048575)/1048576+" MB · 安装需要你确认")
        Button({ a.install(item) },whole,enabled=progress==null) {
            Text(progress?.let { "正在下载并校验 $it%" } ?: "下载并安装")
        }
        TextButton({ a.ui.sheet=null }) { Text("稍后再说") }
    } else {
        Text("连接电脑或加密信箱后会自动检查新版本。")
        val scope=rememberCoroutineScope()
        var checking by remember { mutableStateOf(false) }
        var result by remember { mutableStateOf("") }
        if(result.isNotEmpty()) Sub(result)
        Button({
            checking=true
            result=""
            scope.launch {
                try { result=updates.checkNow() }
                catch(e: CancellationException) { throw e }
                catch(_: Exception) { result="无法检查更新，请稍后重试" }
                finally { checking=false }
            }
        },whole,enabled=!checking) { Text(if(checking) "正在检查…" else "立即检查") }
    }
}
@Composable private fun MailForm(a: MainActivity) {
    Title("加密信箱")
    var url by remember { mutableStateOf("") }
    var user by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    LaunchedEffect(Unit) {
        val config=withContext(Dispatchers.IO) { a.repo.secrets.mail() }
        url=config?.optString("url").orEmpty()
        user=config?.optString("username").orEmpty()
    }
    OutlinedTextField(url,{url=it},whole,label={Text("WebDAV 地址")},singleLine=true)
    OutlinedTextField(user,{user=it},whole,label={Text("用户名")},singleLine=true)
    OutlinedTextField(password,{password=it},whole,label={Text("应用密码")},singleLine=true,visualTransformation=PasswordVisualTransformation())
    Button({
        a.ui.sheet=null
        a.runIO("已保存") { a.repo.secrets.configure(url.trim(),user,password) }
    },enabled=url.isBlank() || (url.startsWith("https://") && password.isNotBlank()),modifier=whole) {
        Text(if(url.isBlank()) "停用信箱" else "保存")
    }
}
