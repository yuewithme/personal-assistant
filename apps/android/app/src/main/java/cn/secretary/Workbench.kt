package cn.secretary

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.*
import androidx.compose.ui.text.font.*
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.*
import org.json.JSONObject

val Green=Color(0xFF108473)
val Ink=Color(0xFF203330)
val Gray=Color(0xFF798783)
val PaperColor=Color(0xFFF6F8F7)
val Mint=Color(0xFFE6F6F0)
val White=Color.White
val Rounded=RoundedCornerShape(17.dp)
val whole=Modifier.fillMaxWidth()
data class Panel(val kind: String,val id: String="",val key: String="",val group: List<String> = emptyList())
class ScreenState {
    var tab by mutableIntStateOf(0)
    var path by mutableStateOf("")
    var project by mutableStateOf("")
    var sheet by mutableStateOf<Panel?>(null)
    var text by mutableStateOf("")
    var next by mutableStateOf("")
    var busy by mutableStateOf(false)
    var undo by mutableStateOf<List<String>>(emptyList())
    var light by mutableStateOf<List<String>>(emptyList())
    var search by mutableStateOf(false)
    fun select(index: Int) { tab=index;path="";project="";next="";search=false;sheet=null }
    fun back() { if(path!="") path="" else project="" }
}

@Composable fun Paper(content: @Composable ()->Unit) {
    MaterialTheme(colorScheme=lightColorScheme(primary=Green,background=PaperColor,surface=White,onSurface=Ink,
        onBackground=Ink,outline=Gray,secondaryContainer=Mint), content=content)
}
@Composable fun Title(text: String, size: Int=17) {
    Text(text,color=Ink,fontSize=size.sp,fontWeight=FontWeight.SemiBold,lineHeight=(size+7).sp)
}
@Composable fun Sub(text: String, color: Color=Gray) { Text(text,color=color,fontSize=12.sp,lineHeight=18.sp) }
@Composable fun Section(label: String) {
    Text(label,Modifier.padding(start=3.dp,top=10.dp),color=Ink,fontSize=14.sp,fontWeight=FontWeight.SemiBold)
}
@Composable fun SurfaceList(content: @Composable ColumnScope.()->Unit) {
    Column(whole.clip(Rounded).background(White),content=content)
}
@Composable fun Line(label: String, hint: String="", icon: ImageVector?=null, color: Color=Green, action: ()->Unit) {
    Row(whole.clickable(onClick=action).padding(14.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)) {
        if(icon!=null) Icon(icon,null,Modifier.size(20.dp),color)
        Column(Modifier.weight(1f)) {
            Text(label,fontSize=15.sp,color=Ink,lineHeight=21.sp,maxLines=3,overflow=TextOverflow.Ellipsis)
            if(hint.isNotBlank()) Sub(hint)
        }
        Icon(Icons.Outlined.ChevronRight,null,Modifier.size(16.dp),Gray)
    }
}
@Composable fun Tabs(names: List<String>,active: Int, choose: (Int)->Unit) {
    Row(whole.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(20.dp)) {
        names.forEachIndexed { i,name ->
            Column(Modifier.clickable { choose(i) }.padding(vertical=5.dp),horizontalAlignment=Alignment.CenterHorizontally) {
                Text(name,color=if(active==i) Green else Gray,fontWeight=if(active==i) FontWeight.SemiBold else FontWeight.Normal,fontSize=14.sp)
                Spacer(Modifier.padding(top=6.dp).size(18.dp,3.dp).background(if(active==i) Green else Color.Transparent,CircleShape))
            }
        }
    }
}
@Composable fun Choice(label: String,action: ()->Unit) {
    Box(Modifier.clip(CircleShape).background(Mint).clickable(onClick=action).padding(horizontal=12.dp,vertical=7.dp)) {
        Text(label,color=Green,fontSize=13.sp)
    }
}
@Composable fun Composer(a: MainActivity, ui: ScreenState, initial: String?=null, project: String?=null, source: String?=null, step: Boolean=false) {
    var local by remember { mutableStateOf(initial.orEmpty()) }
    val main=initial==null
    val value=if(main) ui.text else local
    val kind=if(main) classify(value.trim()) else Kind.TODO
    val input=remember(value) { runCatching { parseChineseTime(value,kind=kind) }.getOrNull() }
    fun send(time: String?=null) {
        if(value.isBlank()) return
        val c=runCatching { parseChineseTime(value,time,kind=kind) }.getOrNull()
        if(c==null || c.title.isBlank()) { a.message("请检查日期和内容");return }
        if(c.choices.isNotEmpty()) return
        a.runIO(when(c.kind) {
            Kind.NOTE -> "已收进收集流"; Kind.ITEM -> "已记下物品位置"; Kind.LEDGER -> "已入账"
            Kind.CONTACT -> "已记入往来"; Kind.TODO -> c.notify?.let { stamp(it,"M月d日 HH:mm")+" 提醒" } ?: "已放入待安排"
        }) {
            a.repo.capture(c,project,source,step)
            withContext(Dispatchers.Main) {
                if(main && ui.text==value) ui.text=""
                if(!main) { ui.next="";ui.sheet=null }
            }
        }
    }
    if(!input?.choices.isNullOrEmpty()) Row(whole.padding(bottom=9.dp),horizontalArrangement=Arrangement.SpaceEvenly,verticalAlignment=Alignment.CenterVertically) {
        Sub("几点提醒？")
        input!!.choices.forEach { t -> Choice(t) { send(t) } }
    }
    Row(whole.clip(RoundedCornerShape(24.dp)).background(Color(0xFFF2F5F4)).padding(horizontal=4.dp),verticalAlignment=Alignment.CenterVertically) {
        if(main) IconButton({ a.speak() }) {
            Icon(if(a.voice==null) Icons.Outlined.MicNone else Icons.Outlined.Stop,"说一句",tint=Green)
        }
        BasicTextField(value,{ if(main) ui.text=it else local=it },Modifier.weight(1f).padding(horizontal=4.dp),
            singleLine=true,textStyle=TextStyle(fontSize=14.sp,color=Ink),cursorBrush=SolidColor(Green),
            keyboardOptions=KeyboardOptions(imeAction=ImeAction.Send),keyboardActions=KeyboardActions(onSend={ send() }),
            decorationBox={ content ->
                if(value.isEmpty()) Text(if(main) "随手记件事、一笔账或东西放哪…" else "下一步要做什么…",fontSize=14.sp,color=Gray,maxLines=1)
                content()
            })
        if(main && value.isBlank()) IconButton({
            a.picked={ uri -> a.runIO("已收进收集流") { a.repo.images(listOf(uri),"",false) } }
            a.pick()
        }) { Icon(Icons.Outlined.PhotoCamera,"添加照片",tint=Ink) }
        else IconButton({ send() }) { Icon(Icons.Outlined.ArrowUpward,"发送",Modifier.background(Green,CircleShape).padding(5.dp),White) }
    }
}
@OptIn(ExperimentalMaterial3Api::class)
@Composable fun Workspace(a: MainActivity, lib: Library, ui: ScreenState) {
    val labels=listOf("今天","收集流","资料","管家")
    val icons=listOf(Icons.Outlined.CalendarToday,Icons.Outlined.Inbox,Icons.Outlined.FolderOpen,Icons.Outlined.AccountBalanceWallet)
    val doc=lib.docs.find { it.path==ui.path }
    val project=lib.project(ui.project)
    val detail=doc!=null || project!=null
    BackHandler(detail || ui.search || ui.light.isNotEmpty()) {
        when { ui.light.isNotEmpty() -> ui.light=emptyList(); ui.search -> ui.search=false; else -> ui.back() }
    }
    Box(Modifier.fillMaxSize().background(PaperColor).systemBarsPadding().imePadding()) {
        Column {
            Row(whole.height(48.dp).padding(start=if(detail) 0.dp else 20.dp,end=8.dp),verticalAlignment=Alignment.CenterVertically) {
                if(detail) IconButton({ ui.back() }) { Icon(Icons.Outlined.ChevronLeft,"返回") }
                Row(Modifier.weight(1f),verticalAlignment=Alignment.CenterVertically) {
                    Text(doc?.name ?: project?.name ?: labels[ui.tab],Modifier.weight(1f,false),color=Ink,fontSize=if(detail) 17.sp else 24.sp,
                        fontWeight=FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis)
                    if(ui.tab==0) { Spacer(Modifier.width(10.dp));Sub(stamp(now(),"M月d日E")) }
                }
                IconButton({ ui.search=true }) { Icon(Icons.Outlined.Search,"搜索",tint=Ink) }
                Box(Modifier.size(32.dp).semantics { contentDescription="连接与权限" }.clickable { ui.sheet=Panel("连接与权限") },contentAlignment=Alignment.Center) {
                    val healthy=lib.peer?.let { now()-it.last_seen_at_ms<900000 }==true && lib.health.optBoolean("notifications") && lib.health.optBoolean("exactAlarm")
                    Box(Modifier.size(9.dp).background(if(healthy) Color(0xFF2AB282) else if(ui.busy) Green else Gray,CircleShape))
                }
            }
            val offer by a.repo.updates.available.collectAsState()
            offer?.let { item ->
                if(ui.tab==0) Row(whole.padding(horizontal=16.dp).clip(Rounded).background(Mint)
                    .clickable { ui.sheet=Panel("版本更新") }.padding(12.dp),verticalAlignment=Alignment.CenterVertically) {
                    Text("个人秘书 "+item.name+" 可更新",Modifier.weight(1f),fontSize=14.sp,color=Green)
                    Sub("查看更新  ›",Green)
                }
            }
            key(ui.tab,ui.path,ui.project) {
                val scroll=rememberScrollState()
                Column(whole.weight(1f).verticalScroll(scroll).padding(16.dp,12.dp),verticalArrangement=Arrangement.spacedBy(11.dp)) {
                    when(ui.tab) {
                        0 -> Today(a,lib,ui)
                        1 -> Stream(lib,ui)
                        2 -> Documents(a,lib,ui,doc,project)
                        3 -> Manager(a,lib,ui)
                    }
                }
            }
            Column(whole.background(White).padding(15.dp,9.dp)) {
                if(doc?.path?.endsWith(".md")==true) TextButton({ ui.sheet=Panel("追加图文",doc.path) },whole.background(Mint,CircleShape)) {
                    Text("＋ 在文末补一句现场笔记 / 照片")
                } else Composer(a,ui)
                Row(whole.padding(top=6.dp)) {
                    labels.forEachIndexed { i,label ->
                        val color=if(ui.tab==i) Green else Gray
                        Column(Modifier.weight(1f).clickable { ui.select(i) }.padding(top=5.dp),horizontalAlignment=Alignment.CenterHorizontally) {
                            Icon(icons[i],label,Modifier.size(22.dp),color)
                            Text(label,fontSize=11.sp,color=color)
                        }
                    }
                }
            }
        }
        if(ui.search) Search(lib,ui)
        if(ui.undo.isNotEmpty()) Row(Modifier.align(Alignment.BottomCenter).padding(bottom=145.dp).background(Ink,CircleShape).padding(start=16.dp),
            verticalAlignment=Alignment.CenterVertically) {
            Text("已移入回收站",color=White,fontSize=13.sp)
            TextButton({
                val ids=ui.undo
                ui.undo=emptyList()
                a.runIO { a.repo.trash(ids,false) }
            }) { Text("撤销",color=Mint) }
        }
    }
    ui.sheet?.let { panel ->
        key(panel) {
            ModalBottomSheet(onDismissRequest={ ui.sheet=null },containerColor=White) {
                Column(whole.verticalScroll(rememberScrollState()).padding(horizontal=20.dp).padding(bottom=26.dp).imePadding(),
                    verticalArrangement=Arrangement.spacedBy(8.dp)) { Sheet(a,lib,ui,panel) }
            }
        }
    }
    if(ui.light.isNotEmpty()) Lightbox(ui,lib)
}
fun MainActivity.delete(ids: List<String>) {
    ui.sheet=null
    runIO {
        repo.trash(ids,true)
        withContext(Dispatchers.Main) { ui.undo=ids }
        delay(5000)
        withContext(Dispatchers.Main) { if(ui.undo===ids) ui.undo=emptyList() }
    }
}
