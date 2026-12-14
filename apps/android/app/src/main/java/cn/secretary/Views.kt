package cn.secretary

import android.media.MediaPlayer
import android.graphics.Color as AndroidColor
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.*
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.io.File
import org.json.JSONObject
import org.json.JSONArray

@Composable fun Folding(title: String, content: @Composable ()->Unit) {
    var expanded by remember { mutableStateOf(false) }
    Row(whole.clickable { expanded=!expanded }.padding(vertical=8.dp),verticalAlignment=Alignment.CenterVertically) {
        Icon(if(expanded) Icons.Outlined.ExpandMore else Icons.Outlined.ChevronRight,null,Modifier.size(18.dp),Gray)
        Text("  $title",color=Gray,fontSize=14.sp)
    }
    if(expanded) content()
}
@Composable fun Tick(a: MainActivity,t: Reminder) {
    IconButton({
        if(t.conflict_fork_json!=null) { a.ui.sheet=Panel("待办",t.task_uid);return@IconButton }
        a.runIO {
            val linked=t.project_uid?.let(a.repo.store::project)?.let { p ->
                JSONArray(p.nodes_json).objects().any { a.repo.files.boundReminder(p,it)==t.task_uid }
            }==true
            if(a.repo.change(t.task_uid,t.latest_op_id,"COMPLETE") && linked)
                withContext(Dispatchers.Main) { a.ui.next=t.project_uid.orEmpty() }
        }
    },Modifier.size(39.dp),enabled=!t.closed) {
        Icon(if(t.closed) Icons.Outlined.CheckCircle else Icons.Outlined.RadioButtonUnchecked,"完成 "+t.title,
            Modifier.size(21.dp),if(t.closed) Green else Color(0xFFA9BBB6))
    }
}
@Composable fun Next(a: MainActivity,ui: ScreenState) {
    if(ui.next=="") return
    var editing by remember { mutableStateOf(false) }
    Row(whole, horizontalArrangement=Arrangement.SpaceBetween) {
        TextButton({ editing=true }) { Text("顺手排下一步？") }
        TextButton({ ui.next="" }) { Text("稍后",color=Gray) }
    }
    if(editing) Composer(a,ui,"",project=ui.next,step=true)
}
@Composable fun TaskList(a: MainActivity,lib: Library,rows: List<Reminder>,future: Boolean=false) {
    SurfaceList {
        rows.forEachIndexed { i,t ->
            if(i>0) HorizontalDivider(color=PaperColor)
            Row(whole.padding(end=13.dp),verticalAlignment=Alignment.CenterVertically) {
                Tick(a,t)
                Row(Modifier.weight(1f).clickable { a.ui.sheet=Panel("待办",t.task_uid) }.heightIn(min=56.dp).padding(vertical=9.dp),
                    verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(6.dp)) {
                    Column(Modifier.weight(1f)) {
                        Text(t.title,color=if(t.closed) Gray else Ink,fontSize=15.sp,lineHeight=21.sp)
                        val note=when {
                            t.status=="DISMISSED_UNRESOLVED" -> "响过，待处理"
                            !t.closed && t.event_time_ms!=null && stamp(t.event_time_ms,"yyyy-MM-dd")<LocalDate.now().toString() -> "前日未完"
                            else -> null
                        }
                        val hint=listOfNotNull(note,lib.project(t.project_uid)?.name).joinToString(" · ")
                        if(hint!="") Sub(hint,if(note!=null) Color(0xFFB16C2A) else Gray)
                    }
                    t.event_time_ms?.let {
                        Text(stamp(it,if(future) "M/d HH:mm" else "HH:mm"),color=Ink,fontSize=13.sp,fontFamily=FontFamily.Monospace)
                        if(!t.closed) Icon(Icons.Outlined.NotificationsNone,"提醒",Modifier.size(16.dp),Gray)
                    }
                }
            }
        }
        if(rows.isEmpty()) Text("暂无事项",Modifier.padding(16.dp),color=Gray,fontSize=14.sp)
    }
}

@Composable fun Decide(a: MainActivity, lib: Library, t: Reminder?, p: JSONObject?) {
    if(t==null && p==null) return
    Column(whole.clip(Rounded).background(Brush.horizontalGradient(listOf(Color(0xFFDDF3ED),Color(0xFFEDF6E9)))).padding(16.dp),
        verticalArrangement=Arrangement.spacedBy(9.dp)) {
        Sub("✧  等你拍板",Green)
        Title(if(t!=null) t.title+"，几点合适？" else p!!.optString("merchant")+" "+money(p.getDouble("amount"))+"，是同一笔吗？",16)
        Row(whole,horizontalArrangement=Arrangement.spacedBy(9.dp)) {
            if(t!=null) for(f in t.forks) {
                val time=f.number("eventTimeMs")
                Button({
                    a.ui.sheet=null
                    a.runIO { a.repo.change(t.task_uid,t.latest_op_id,"RESOLVE_CONFLICT",time,f.number("notifyTimeMs"),t.forks.map { it.getString("opId") }) }
                },Modifier.weight(1f),colors=ButtonDefaults.buttonColors(White,Green),contentPadding=PaddingValues(4.dp)) {
                    Text((if(f.optString("deviceId")==lib.device) "手机 " else "电脑 ")+(time?.let { stamp(it,"M/d HH:mm") } ?: "待安排"),fontSize=13.sp)
                }
            } else listOf("合为一笔","分开记").forEachIndexed { index,label ->
                Button({
                    a.ui.sheet=null
                    a.runIO { a.repo.write { lib.files.settle(p!!.getString("id"),index==1) } }
                },Modifier.weight(1f),colors=ButtonDefaults.buttonColors(White,Green)) { Text(label) }
            }
        }
    }
}
@Composable fun Today(a: MainActivity,lib: Library,ui: ScreenState) {
    val date=LocalDate.now().toString()
    val all=lib.open.filter { it.conflict_fork_json==null }
    val due=all.filter { it.status=="DISMISSED_UNRESOLVED" || it.event_time_ms?.let { ms -> stamp(ms,"yyyy-MM-dd")<=date }==true }
        .sortedByDescending { it.status=="DISMISSED_UNRESOLVED" }
    val unplanned=all.filter { it.event_time_ms==null && it !in due }
    val done=lib.tasks.filter { it.status=="DONE" && stamp(it.updated_at_ms,"yyyy-MM-dd")==date }
    val later=all.filter { it.event_time_ms!=null && it !in due }
    if(!lib.calendar) Sub("调休表待更新")
    if(!lib.health.getBoolean("notifications") || !lib.health.getBoolean("exactAlarm"))
        Choice("提醒权限待确认") { ui.sheet=Panel("连接与权限") }
    Decide(a,lib,lib.open.firstOrNull { it.conflict_fork_json!=null },lib.pair)
    Section("今日待办   "+due.size)
    Next(a,ui)
    TaskList(a,lib,due)
    Folding("待安排 · "+unplanned.size) { TaskList(a,lib,unplanned) }
    Folding("今日已办结 · "+done.size) { TaskList(a,lib,done) }
    if(later.isNotEmpty()) Folding("接下来 · "+later.size) { TaskList(a,lib,later,true) }
}
@Composable fun Pic(file: File,modifier: Modifier, large: Boolean=false) {
    val image by produceState<android.graphics.Bitmap?>(null,file,large,file.exists()) {
        value=withContext(Dispatchers.IO) { runCatching { thumbnail(file,if(large) 1200 else 250) }.getOrNull() }
    }
    image?.let { Image(it.asImageBitmap(),"照片",modifier,contentScale=if(large) ContentScale.Fit else ContentScale.Crop) }
        ?: Box(modifier.background(Mint),contentAlignment=Alignment.Center) { Sub("原图待同步") }
}
@Composable fun Lightbox(ui: ScreenState,lib: Library) {
    Dialog({ ui.light=emptyList() },DialogProperties(usePlatformDefaultWidth=false)) {
        val scroll=rememberScrollState()
        Column(Modifier.fillMaxSize().background(Color.Black).verticalScroll(scroll).clickable { ui.light=emptyList() }) {
            ui.light.forEach { Pic(lib.files.safe(it),whole.heightIn(min=280.dp,max=700.dp),true) }
        }
    }
}
@Composable fun Audio(file: File) {
    var playing by remember { mutableStateOf(false) }
    var duration by remember { mutableIntStateOf(0) }
    val player=remember(file) { MediaPlayer() }
    DisposableEffect(file) {
        runCatching {
            player.setDataSource(file.path)
            player.setOnPreparedListener { duration=it.duration }
            player.setOnCompletionListener { playing=false }
            player.prepareAsync()
        }
        onDispose { player.release() }
    }
    Choice(if(duration==0) "原音待同步" else (if(playing) "Ⅱ  " else "▶  ")+"%d:%02d".format(duration/60000,duration/1000%60)) {
        if(duration>0) { if(playing) player.pause() else player.start();playing=!playing }
    }
}
@Composable fun Entries(lib: Library,ui: ScreenState,items: List<Entry>) {
    items.groupBy { it.group_uid ?: it.record_uid }.values.forEach { group ->
        val r=group.first()
        val images=group.mapNotNull { it.asset_rel_path }
        Column(whole.clip(Rounded).background(White).clickable {
            ui.sheet=Panel("记录",r.record_uid,group=group.map { it.record_uid })
        }.padding(15.dp),verticalArrangement=Arrangement.spacedBy(10.dp)) {
            Sub(stamp(r.captured_at_ms,"M月d日 HH:mm")+" · "+(lib.project(r.project_uid)?.name ?: if(images.isNotEmpty()) "图片" else if(r.audio_rel_path!=null) "语音" else "速记"))
            if(images.isNotEmpty()) Row(whole.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)) {
                images.forEach { path -> Pic(lib.files.safe(path),Modifier.size(100.dp,126.dp).clip(Rounded).clickable {
                    ui.light=listOf(path)+(images-path)
                }) }
            }
            group.mapNotNull { it.audio_rel_path }.forEach { Audio(lib.files.safe(it)) }
            val text=group.joinToString("\n") { it.raw_text.ifBlank { it.ocr_text } }.trim()
            if(text.isNotBlank()) Text(text,color=Ink,fontSize=15.sp,maxLines=5)
        }
    }
    if(items.isEmpty()) Sub("这里还没有记录")
}
@Composable fun Stream(lib: Library,ui: ScreenState) {
    var tab by remember { mutableIntStateOf(0) }
    Tabs(listOf("待整理","全部"),tab) { tab=it }
    Entries(lib,ui,lib.records.filter { tab==1 || it.curation_tier=="RAW_STREAM" })
}
@Composable fun Search(lib: Library,ui: ScreenState) {
    var q by remember { mutableStateOf("") }
    fun match(s: String)=q.isNotBlank() && s.contains(q.trim(),true)
    Column(Modifier.fillMaxSize().background(PaperColor).padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment=Alignment.CenterVertically) {
            OutlinedTextField(q,{q=it},Modifier.weight(1f),singleLine=true,placeholder={Text("搜待办、资料、人或物品…")})
            TextButton({ui.search=false}) { Text("取消") }
        }
        Column(whole.verticalScroll(rememberScrollState())) {
            SurfaceList {
                lib.tasks.filter { match(it.title+it.detail_note) }.forEach { t ->
                    Line(t.title,"待办") { ui.sheet=Panel("待办",t.task_uid) }
                }
                lib.projects.filter { match(it.name+it.current_node_title) }.forEach { p ->
                    Line(p.name,"项目") { ui.select(2);ui.project=p.project_uid }
                }
                lib.docs.filter { match(it.name+it.text) }.forEach { doc ->
                    Line(doc.name,doc.path.substringBeforeLast('/')) { ui.select(2);ui.path=doc.path }
                }
                lib.people.filter { match(it.toString()) }.forEach { p ->
                    Line(p.optString("name"),"联系人") { ui.sheet=Panel("名片",p.getString("id")) }
                }
                for((type,name) in listOf("inventory" to "物品","ledgerEntries" to "账单","commitments" to "往来")) {
                    lib.crm.list(type).filter { match(it.toString()) }.forEach { r ->
                        Line(r.string("name") ?: r.string("title") ?: r.optString("merchant"),name) { ui.sheet=Panel(name,r.getString("id")) }
                    }
                }
            }
            val raw=lib.records.filter { match(it.raw_text+it.ocr_text) }
            if(raw.isNotEmpty()) Folding("收集流 · "+raw.size) { Entries(lib,ui,raw) }
        }
    }
}
