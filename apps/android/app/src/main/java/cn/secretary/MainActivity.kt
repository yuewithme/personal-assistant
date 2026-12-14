package cn.secretary

import android.Manifest.permission.*
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts.*
import androidx.activity.result.PickVisualMediaRequest
import androidx.compose.runtime.*
import androidx.compose.material3.*
import androidx.compose.foundation.layout.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.mapLatest
import org.json.JSONObject
import java.io.File

open class InputActivity: ComponentActivity() {
    var voice by mutableStateOf<Voice?>(null)
    var voiceSaved: (String)->Unit = {}
    var picked: (Uri)->Unit = {}
    private val picker=registerForActivityResult(PickVisualMedia()) { it?.let(picked) }
    private val mic=registerForActivityResult(RequestPermission()) { allowed -> if(allowed) startVoice() else message("请允许录音") }
    fun pick() = picker.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly))
    fun message(text: String)=Toast.makeText(this,text,Toast.LENGTH_SHORT).show()
    fun runIO(success: String?=null, block: suspend ()->Unit) {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { block() }
                success?.let(::message)
            } catch(e: CancellationException) { throw e }
            catch(_: Exception) { message("未能完成，请检查内容或连接后重试") }
        }
    }
    private fun startVoice() {
        val recorder=Voice(this)
        try { recorder.start(); voice=recorder }
        catch(_: Exception) { recorder.release();message("暂时无法使用麦克风") }
    }
    fun speak() {
        val recorder=voice
        if(recorder==null) mic.launch(RECORD_AUDIO)
        else {
            voice=null
            lifecycleScope.launch {
                try { voiceSaved(withContext(Dispatchers.IO) { recorder.stop() }) }
                catch(_: Exception) { message("录音太短，请再说一次") }
            }
        }
    }
    override fun onStop() {
        voice?.release()
        voice=null
        super.onStop()
    }
}

open class MainActivity: InputActivity() {
    val ui=ScreenState()
    private val notice=registerForActivityResult(RequestPermission()) { runIO { repo.restore(true); repo.write {} } }
    private val tree=registerForActivityResult(OpenDocumentTree()) { tree ->
        if(tree!=null) runIO("已导入本地资料") { repo.importDirectory(tree) }
    }
    private val cameraFile get()=File(cacheDir,"scan/code.jpg").apply { parentFile!!.mkdirs() }
    private val camera=registerForActivityResult(TakePicture()) { ok ->
        if(ok) connect { try { scan(this,Uri.fromFile(cameraFile)) } finally { cameraFile.delete() } }
    }
    fun connect(invite: (()->JSONObject)?=null) {
        lifecycleScope.launch {
            ui.sheet=null
            ui.busy=true
            try { message(withContext(Dispatchers.IO) { repo.synchronize(invite?.invoke()) }) }
            catch(_: Exception) { message(if(invite==null) "电脑暂不可达，内容保留在手机" else "配对未完成，请确认在同一网络并刷新二维码") }
            finally { ui.busy=false }
        }
    }
    private val installPermission=registerForActivityResult(StartActivityForResult()) {
        if(packageManager.canRequestPackageInstalls()) repo.updates.available.value?.let { install(it) }
        else message("授权后可继续安装")
    }
    fun install(update: Update) {
        if(!packageManager.canRequestPackageInstalls()) {
            runCatching {
                installPermission.launch(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:$packageName")))
            }.onFailure { message("请在系统设置中允许个人秘书安装应用") }
            return
        }
        lifecycleScope.launch {
            try { startActivity(repo.updates.download(update)) }
            catch(e: CancellationException) { throw e }
            catch(_: Exception) { message("无法获取或验证安装包，请检查连接后重试") }
        }
    }
    fun pair() {
        runCatching { camera.launch(FileProvider.getUriForFile(this,"cn.secretary.camera",cameraFile)) }
            .onFailure { message("无法打开相机，请选择二维码图片") }
    }
    fun pickCode() { picked={ uri -> connect { scan(this,uri) } }; pick() }
    fun folder()=tree.launch(null)
    fun permission(key: String) {
        if(key=="notifications" && checkSelfPermission(POST_NOTIFICATIONS)!=0) { notice.launch(POST_NOTIFICATIONS);return }
        val i=when(key) {
            "exactAlarm" -> Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:$packageName"))
            "batteryUnrestricted" -> Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            "notificationListener" -> Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
            else -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,packageName)
        }
        runCatching { startActivity(i) }.onFailure { message("请在系统设置中检查权限") }
    }
    @OptIn(ExperimentalCoroutinesApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        voiceSaved={ path -> runIO("原音已存入收集流") { repo.images(emptyList(),"",false,path) } }
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) { repo.updates.watch() }
        }
        val stream=repo.store.changes().mapLatest { withContext(Dispatchers.IO) { repo.library() } }
        setContent {
            Paper {
                val library by stream.collectAsState(initial=null)
                library?.let { Workspace(this,it,ui) }
            }
        }
    }
    override fun onResume() {
        super.onResume()
        runIO { repo.restore(); repo.write {} }
    }
}

// Only an explicit, non-exported widget/notification intent may request a clipboard read.
class ShortcutActivity: MainActivity() {
    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if(!hasFocus) return
        val action=intent.action ?: return
        intent.action=null
        when(action) {
            "UPDATE" -> ui.sheet=Panel("版本更新")
            "PASTE" -> ui.text=getSystemService(ClipboardManager::class.java).primaryClip?.getItemAt(0)?.text?.toString().orEmpty()
            "NOTE" -> ui.text="速记 "
            "VOICE" -> speak()
            "EDIT" -> ui.sheet=Panel("改期",intent.getStringExtra("uid").orEmpty(),intent.getStringExtra("op").orEmpty())
        }
    }
}

class TileActivity: InputActivity() {
    private var selected by mutableStateOf<Uri?>(null)
    private var sound by mutableStateOf<String?>(null)
    private val permission=registerForActivityResult(RequestPermission()) { allowed ->
        if(allowed) runIO {
            val uri=latestCapture(this)
            withContext(Dispatchers.Main) { if(uri==null) message("最近一分钟没有找到截图") else selected=uri }
        } else pick()
    }
    @OptIn(ExperimentalMaterial3Api::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        picked={ selected=it }
        voiceSaved={ sound=it }
        setContent {
            Paper {
                var note by remember { mutableStateOf("") }
                var sending by remember { mutableStateOf(false) }
                ModalBottomSheet(onDismissRequest={ finish() },containerColor=White) {
                    Column(Modifier.padding(horizontal=20.dp).padding(bottom=28.dp).imePadding(),verticalArrangement=Arrangement.spacedBy(12.dp)) {
                        Title("截屏并交代")
                        Row(horizontalArrangement=Arrangement.spacedBy(12.dp)) {
                            TextButton({ permission.launch(READ_MEDIA_IMAGES) }) { Text("最近一分钟的截图") }
                            TextButton({ pick() }) { Text("从相册选") }
                        }
                        selected?.let { Text("已选一张图片",color=Green) }
                        OutlinedTextField(note,{ note=it },placeholder={ Text("想交代什么…") },modifier=Modifier.fillMaxWidth())
                        TextButton({ speak() }) { Text(if(voice!=null) "结束录音" else if(sound!=null) "已录好，重新录音" else "说一句") }
                        Button({
                            sending=true
                            runIO {
                                try {
                                    repo.images(listOfNotNull(selected),note,true,sound)
                                    withContext(Dispatchers.Main) { finish() }
                                } finally { withContext(Dispatchers.Main) { sending=false } }
                            }
                        },enabled=!sending && voice==null && (note.isNotBlank() || selected!=null || sound!=null),modifier=Modifier.fillMaxWidth()) {
                            Text("收进收集流")
                        }
                    }
                }
            }
        }
    }
}

class ShareActivity: InputActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val uris=when(intent.action) {
            Intent.ACTION_SEND -> listOfNotNull(intent.getParcelableExtra(Intent.EXTRA_STREAM,Uri::class.java))
            Intent.ACTION_SEND_MULTIPLE -> intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM,Uri::class.java).orEmpty()
            else -> { finish();return }
        }
        val text=intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty()
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    val images=mutableListOf<Uri>()
                    for(uri in uris) {
                        require(uri.scheme=="content" && uri.authority!="cn.secretary.camera")
                        if(contentResolver.getType(uri)?.startsWith("audio/")==true) {
                            val path=repo.files.asset(contentResolver.openInputStream(uri)!!,"opus")
                            repo.images(emptyList(),text,true,path)
                        } else images.add(uri)
                    }
                    if(images.isNotEmpty() || uris.isEmpty() && text.isNotBlank()) repo.images(images,text,true)
                }
                message("已存入收集流")
            } catch(_: Exception) { message("无法读取这次分享") }
            finally { finish() }
        }
    }
}
