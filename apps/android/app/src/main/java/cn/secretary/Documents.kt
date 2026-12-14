package cn.secretary

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.MenuBook
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

@Composable private fun FileLine(doc: Doc, ui: ScreenState) {
    val (icon,color)=when {
        doc.path.endsWith(".md") -> Icons.Outlined.Description to Color(0xFF3370FF)
        doc.path.endsWith(".bitable.json") -> Icons.Outlined.TableChart to Color(0xFF00A896)
        else -> Icons.Outlined.GridOn to Color(0xFF15A164)
    }
    Line(doc.name,icon=icon,color=color) { ui.path=doc.path }
}
@Composable private fun FolderTree(lib: Library, ui: ScreenState, root: String) {
    lib.docs.filter { it.path.substringBeforeLast('/')==root }.forEach { FileLine(it,ui) }
    lib.folders.filter { it.substringBeforeLast('/')==root }.forEach { dir ->
        var expanded by remember(dir) { mutableStateOf(true) }
        Row(whole.clickable { expanded=!expanded }.padding(horizontal=10.dp,vertical=10.dp),
            verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(6.dp)) {
            Icon(if(expanded) Icons.Outlined.ExpandMore else Icons.Outlined.ChevronRight,null,Modifier.size(16.dp),Gray)
            Icon(Icons.Outlined.Folder,null,Modifier.size(20.dp),Color(0xFFE2AB4E))
            Text(dir.substringAfterLast('/'),color=Ink,fontSize=15.sp)
        }
        if(expanded) Column(Modifier.padding(start=17.dp)) { FolderTree(lib,ui,dir) }
    }
}

@Composable fun Documents(a: MainActivity, lib: Library, ui: ScreenState, doc: Doc?, p: Project?) {
    if(doc!=null) {
        when {
            doc.path.endsWith(".md") -> Markdown(lib,ui,doc)
            doc.path.endsWith(".bitable.json") -> Bitable(lib,ui,doc)
            else -> Grid(doc)
        }
        return
    }
    if(p!=null) {
        val work=lib.works.getValue(p.project_uid)
        Column(whole.clip(Rounded).background(Mint).padding(15.dp),verticalArrangement=Arrangement.spacedBy(6.dp)) {
            Sub("当前步骤",Green)
            Title(p.current_node_title.ifBlank { "待排下一步" },16)
            work.optJSONObject("procurement")?.let {
                Text("总价 "+money(it.optDouble("totalQuote",0.0))+" · 已付 "+money(it.optDouble("paidDeposit",0.0))+
                    " · 待付尾款 "+money(it.optDouble("remainingBalance",0.0)),fontSize=13.sp,color=Ink)
            }
        }
        var tab by remember { mutableIntStateOf(0) }
        Tabs(listOf("关键结论","步骤进度","项目资料"),tab) { tab=it }
        when(tab) {
            0 -> {
                val rows=lib.decisions.filter { it.project_uid==p.project_uid }.map { it.statement }+
                    work.list("briefItems").filter { it.isNull("supersededBy") }.map { it.optString("statement") }
                rows.distinct().forEach { Text(it,whole.background(White,Rounded).padding(15.dp),fontSize=15.sp,color=Ink) }
                if(rows.isEmpty()) Sub("还没有定下的结论")
            }
            1 -> {
                JSONArray(p.nodes_json).objects().forEach { node ->
                    val step=work.list("steps").find { it.optString("id")==node.optString("nodeId") }
                    val linked=node.string("reminderId") ?: step?.string("reminderId")
                    val task=lib.tasks.find { it.task_uid==linked } ?: lib.tasks.find { it.project_uid==p.project_uid && it.title==node.optString("title") }
                    Row(whole.background(White,Rounded).padding(10.dp),verticalAlignment=Alignment.CenterVertically) {
                        if(task!=null) Tick(a,task)
                        else Icon(if(node.optString("status")=="done") Icons.Outlined.Check else Icons.Outlined.MoreHoriz,null,Modifier.padding(end=8.dp),Green)
                        Column { Text(node.optString("title"),color=Ink,fontSize=15.sp)
                            Sub(if(task?.closed==true || node.optString("status")=="done") "已完成" else step?.string("ownerLabel") ?: "进行中") }
                    }
                }
                if(ui.next==p.project_uid) Next(a,ui)
                else if(p.current_node_title.isBlank() || p.current_node_title=="待排下一步") Choice("排下一步") { ui.next=p.project_uid }
            }
            2 -> {
                SurfaceList { lib.docs.filter { it.project==p.project_uid }.forEach { FileLine(it,ui) } }
                Entries(lib,ui,lib.records.filter { it.project_uid==p.project_uid })
            }
        }
        return
    }
    Section("进行中")
    SurfaceList { lib.projects.filter { it.status!="COMPLETED" }.forEach {
        Line(it.name,it.current_node_title,Icons.AutoMirrored.Outlined.MenuBook) { ui.project=it.project_uid }
    } }
    Section("资料目录")
    SurfaceList { FolderTree(lib,ui,"docs") }
    if(lib.folders.isEmpty() && lib.docs.isEmpty()) {
        Line("导入电脑资料目录","选择个人库的根文件夹",Icons.Outlined.FolderOpen) { a.folder() }
        if(lib.projects.isEmpty() && lib.tasks.isEmpty()) Choice("查看示例资料") { ui.sheet=Panel("载入示例") }
    }
}
@Composable private fun Markdown(lib: Library,ui: ScreenState,doc: Doc) {
    Column(whole.background(White,Rounded).padding(15.dp),verticalArrangement=Arrangement.spacedBy(9.dp)) {
        for(line in doc.text.lines().filter { it.isNotBlank() }) {
            val text=line.replace("**","")
            when {
                text.startsWith("#") -> Title(text.trimStart('#',' '),if(text.startsWith("##")) 17 else 21)
                text.startsWith("![") && text.contains("](") -> {
                    val path=text.substringAfter("](").substringBeforeLast(")")
                    val image=File(lib.files.safe(doc.path).parentFile,path).normalize()
                    if(image.startsWith(lib.files.assets)) Pic(image,whole.height(210.dp).clickable {
                        ui.light=listOf(image.relativeTo(lib.files.root).invariantSeparatorsPath)
                    },true)
                }
                text.startsWith(":::") -> Unit
                text.startsWith("|") -> Text(text.trim('|').replace("|","  ·  "),fontSize=13.sp,color=Ink)
                else -> Text(text,fontSize=15.sp,lineHeight=25.sp,color=Ink)
            }
        }
    }
}
fun JSONObject.options()=list("fields").firstOrNull { it.optString("id")=="status" }?.list("options").orEmpty()
@Composable private fun Bitable(lib: Library,ui: ScreenState,doc: Doc) {
    val opts=doc.data.options()
    doc.data.list("records").forEach { row ->
        val cells=row.getJSONObject("cells")
        val status=cells.optString("status")
        val color=opts.find { it.optString("label")==status }?.string("color")
        val tint=runCatching { Color(android.graphics.Color.parseColor(color)) }.getOrDefault(Mint)
        Column(whole.clip(Rounded).background(White).clickable {
            ui.sheet=Panel("表格记录",doc.path,row.getString("id"))
        }.padding(15.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment=Alignment.CenterVertically) {
                Text(cells.string("title") ?: cells.optString(doc.data.list("fields").first().getString("id")),
                    Modifier.weight(1f),color=Ink,fontWeight=FontWeight.SemiBold)
                if(opts.isNotEmpty()) Text(status.ifBlank { "选择状态" },Modifier.clip(CircleShape).background(tint).clickable {
                    ui.sheet=Panel("选择状态",doc.path,row.getString("id"))
                }.padding(10.dp,5.dp),fontSize=12.sp,color=Ink)
            }
            Sub(listOfNotNull(cells.string("vendorOrPlace"),cells.string("amount")?.toDoubleOrNull()?.let(::money)).joinToString(" · "))
            doc.data.list("fields").filter { it.string("kind")=="person" }.forEach { f ->
                lib.person(cells.string(f.getString("id")))?.let { person ->
                    Choice(person.optString("name")) { ui.sheet=Panel("名片",person.getString("id")) }
                }
            }
        }
    }
}
@Composable private fun Grid(doc: Doc) {
    val sheets=remember(doc) { grids(doc) }
    var tab by remember { mutableIntStateOf(0) }
    if(sheets.isEmpty()) return
    Tabs(sheets.map { it.first },tab) { tab=it }
    val rows=sheets[tab].second
    Column(Modifier.horizontalScroll(rememberScrollState())) {
        rows.forEachIndexed { r,values ->
            val color=when { r==0 -> Color(0xFFF5F6F7);values.firstOrNull()=="合计" -> Mint;else -> White }
            Row(Modifier.background(color).height(IntrinsicSize.Min)) {
                values.forEachIndexed { c,s -> Text(s,Modifier.width(if(c==0) 150.dp else 105.dp).fillMaxHeight()
                    .border(0.5.dp,Color(0xFFDEE0E3)).padding(9.dp),fontSize=13.sp,color=Ink) }
            }
        }
    }
    if(rows.none { it.firstOrNull()=="合计" }) {
        val sum=rows.drop(1).flatten().mapNotNull { it.toDoubleOrNull() }.sum()
        Sub("合计 "+(rows.size-1).coerceAtLeast(0)+" 行 · 数值合计 "+java.text.NumberFormat.getInstance().format(sum))
    }
}

@Composable fun Manager(a: MainActivity,lib: Library,ui: ScreenState) {
    var index by remember { mutableIntStateOf(0) }
    Tabs(listOf("往来","账本","抽屉"),index) { index=it }
    when(index) {
        0 -> {
            for((direction,title) in listOf("waiting_on" to "我在等对方","i_owe" to "我答应别人")) {
                Section(title)
                SurfaceList {
                    lib.commitments.filter { it.string("direction")==direction }.forEach { c ->
                        val t=lib.tasks.find { it.task_uid==c.string("reminderId") }
                        Row(verticalAlignment=Alignment.CenterVertically) {
                            if(t!=null) Tick(a,t)
                            Line(c.optString("title"),c.optString("personName")+" · "+(t?.event_time_ms?.let { stamp(it,"M月d日 HH:mm") } ?: c.optString("dueLabel"))) {
                                ui.sheet=Panel("往来",c.getString("id"))
                            }
                        }
                    }
                }
            }
            Next(a,ui)
            Section("联系人")
            SurfaceList { lib.people.forEach { p -> Line(p.optString("name"),p.optString("contactInfo"),Icons.Outlined.Person) {
                ui.sheet=Panel("名片",p.getString("id"))
            } } }
        }
        1 -> {
            val entries=lib.crm.list("ledgerEntries")
            val sum=entries.filter { it.optString("dateStr")==java.time.LocalDate.now().toString() && it.optString("type")=="expense" }.sumOf { it.getDouble("amount") }
            Column(whole.background(Mint,Rounded).padding(16.dp)) { Sub("今日支出");Title(money(sum),24) }
            lib.pair?.let { p -> Line("疑似同笔 · "+p.optString("merchant")+" "+money(p.getDouble("amount"))) { ui.sheet=Panel("合并账单") } }
            Section("流水")
            SurfaceList { entries.sortedByDescending { it.optString("dateStr")+it.optString("time") }.forEach { b ->
                Line(b.optString("merchant")+"  "+money(b.getDouble("amount")),b.optString("time")+" · "+b.optString("channel")) { ui.sheet=Panel("账单",b.getString("id")) }
            } }
        }
        else -> {
            var q by remember { mutableStateOf("") }
            OutlinedTextField(q,{ q=it },whole,placeholder={ Text("找东西放哪了…") },singleLine=true)
            SurfaceList { lib.crm.list("inventory").filter { it.toString().contains(q,true) }.forEach { i ->
                Line(i.optString("name"),i.optString("location"),Icons.Outlined.LocationOn) { ui.sheet=Panel("物品",i.getString("id")) }
            } }
        }
    }
}
