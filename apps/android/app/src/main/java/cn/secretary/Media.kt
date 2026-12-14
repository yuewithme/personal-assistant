// https://github.com/googlesamples/mlkit · Apache-2.0. Use bundled Chinese OCR and QR recognition,
// release clients after each explicit request, defer passive images, never log recognized content.
package cn.secretary

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaRecorder
import android.net.Uri
import android.provider.MediaStore
import androidx.work.*
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

fun thumbnail(file: File, size: Int): Bitmap? {
    val opts=BitmapFactory.Options().apply { inJustDecodeBounds=true }
    BitmapFactory.decodeFile(file.path,opts)
    while(maxOf(opts.outWidth,opts.outHeight)/opts.inSampleSize.coerceAtLeast(1)>size*2) opts.inSampleSize=opts.inSampleSize.coerceAtLeast(1)*2
    opts.inJustDecodeBounds=false
    return BitmapFactory.decodeFile(file.path,opts)
}
fun scan(context: Context, uri: Uri): JSONObject {
    val scanner=BarcodeScanning.getClient()
    try {
        val results=Tasks.await(scanner.process(InputImage.fromFilePath(context,uri)),20,TimeUnit.SECONDS)
        return JSONObject(results.firstNotNullOf { it.rawValue })
    } finally { scanner.close() }
}
fun latestCapture(ctx: Context): Uri? {
    val collection=MediaStore.Images.Media.EXTERNAL_CONTENT_URI
    ctx.contentResolver.query(collection,arrayOf("_id","_display_name","relative_path"),
        "date_added >= ?",arrayOf((now()/1000-60).toString()),"date_added DESC")?.use { c ->
        while(c.moveToNext()) if(Regex("screenshot|截屏|截图",RegexOption.IGNORE_CASE).containsMatchIn(c.getString(1)+c.getString(2)))
            return android.content.ContentUris.withAppendedId(collection,c.getLong(0))
    }
    return null
}
fun Repository.images(uris: List<Uri>, note: String, explicit: Boolean, audio: String?=null) {
    val started=now()
    val images=uris.map { uri ->
        require(uri.scheme=="content")
        val type=context.contentResolver.getType(uri).orEmpty()
        require(type.startsWith("image/"))
        files.asset(context.contentResolver.openInputStream(uri)!!, when(type) {
            "image/png" -> "png"; "image/webp" -> "webp"; "image/heic" -> "heic"; else -> "jpg"
        })
    }
    val saved=write {
        if(images.isEmpty()) listOf(record(note,if(audio!=null) "VOICE" else "SHARE",audio=audio))
        else images.mapIndexed { i,path ->
            record(if(i==0) note else "","SCREENSHOT",path,if(i==0) audio else null,started+i)
        }
    }
    if(images.isNotEmpty()) {
        if(explicit) saved.forEach { ocr(it) } else queueOcr(context)
    }
}
fun Repository.ocr(record: Entry) {
    val path=record.asset_rel_path ?: return
    val result=runCatching {
        val client=TextRecognition.getClient(ChineseTextRecognizerOptions.Builder().build())
        try {
            val image=InputImage.fromFilePath(context,Uri.fromFile(files.safe(path)))
            Tasks.await(client.process(image),45,TimeUnit.SECONDS).text
        } finally { client.close() }
    }
    write {
        val current=store.entry(record.record_uid) ?: return@write
        if(current.asset_rel_path==path) save(current.copy(ocr_state=if(result.isSuccess) "DONE" else "FAILED",ocr_text=result.getOrDefault("")))
    }
}
fun queueOcr(ctx: Context) {
    val constraints=Constraints.Builder().setRequiresCharging(true).setRequiresDeviceIdle(true).build()
    WorkManager.getInstance(ctx).enqueueUniqueWork("ocr",ExistingWorkPolicy.KEEP,
        OneTimeWorkRequestBuilder<OcrWorker>().setConstraints(constraints).build())
}
class OcrWorker(ctx: Context,params: WorkerParameters): CoroutineWorker(ctx,params) {
    override suspend fun doWork()=withContext(Dispatchers.IO) {
        val repo=applicationContext.repo
        for(row in repo.store.records()) {
            if(isStopped || repo.paused()) return@withContext Result.retry()
            if(row.origin_device_id==repo.device && row.ocr_state=="PENDING_IDLE" && row.record_uid !in repo.hidden()) repo.ocr(row)
        }
        Result.success()
    }
}

class Voice(private val context: Context) {
    private val tmp=File(context.cacheDir,id()+".opus")
    private val recorder=MediaRecorder(context)
    fun start() {
        recorder.setAudioSource(MediaRecorder.AudioSource.MIC)
        recorder.setOutputFormat(MediaRecorder.OutputFormat.OGG)
        recorder.setAudioEncoder(MediaRecorder.AudioEncoder.OPUS)
        recorder.setOutputFile(tmp)
        recorder.prepare()
        recorder.start()
    }
    fun stop(): String {
        try {
            recorder.stop()
            return context.repo.files.asset(tmp.inputStream(),"opus")
        } finally { release() }
    }
    fun release() { recorder.release(); tmp.delete() }
}
