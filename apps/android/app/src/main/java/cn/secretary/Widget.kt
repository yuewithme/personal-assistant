// https://github.com/android/user-interface-samples · ListGlanceWidget.kt · Apache-2.0.
// Replaced preference checkboxes with Room actions guarded by the displayed operation ID.
package cn.secretary

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.service.quicksettings.TileService
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.*
import androidx.glance.action.*
import androidx.glance.appwidget.*
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.layout.*
import androidx.glance.text.*
import androidx.glance.unit.ColorProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private val taskKey=ActionParameters.Key<String>("taskUid")
private val opKey=ActionParameters.Key<String>("latestOpId")
class FinishAction: ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        withContext(Dispatchers.IO) {
            val uid=parameters[taskKey] ?: return@withContext
            val op=parameters[opKey] ?: return@withContext
            if(uid !in context.repo.hidden()) context.repo.change(uid,op,"COMPLETE")
            refreshWidget(context)
        }
    }
}
class PauseAction: ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        withContext(Dispatchers.IO) {
            val repo=context.repo
            repo.write {
                val paused=repo.paused()
                repo.store.put(Local("pauseUntil",if(paused) "0" else (now()+3600000).toString()))
            }
            if(!repo.paused()) queueOcr(context)
            refreshWidget(context)
        }
    }
}
fun Repository.paused()=(store.value("pauseUntil")?.toLong() ?: 0)>now()
class TodayWidget: GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val (rows,paused)=withContext(Dispatchers.IO) {
            val repo=context.repo
            val hidden=repo.hidden()
            repo.store.tasks().filter { !it.closed && it.conflict_fork_json==null && it.task_uid !in hidden }.take(3) to repo.paused()
        }
        val green=ColorProvider(Color(0xFF108473))
        val ink=ColorProvider(Color(0xFF203330))
        val style=TextStyle(color=green,fontSize=13.sp)
        provideContent {
            Column(GlanceModifier.fillMaxSize().background(Color(0xFFF6F8F7)).padding(14.dp)) {
                Text("今天",style=TextStyle(color=ink,fontWeight=FontWeight.Bold,fontSize=18.sp),
                    modifier=GlanceModifier.clickable(actionStartActivity<MainActivity>()))
                rows.forEach { t ->
                    Row(GlanceModifier.fillMaxWidth().padding(vertical=5.dp),verticalAlignment=Alignment.CenterVertically) {
                        Text("◯  "+t.title,modifier=GlanceModifier.defaultWeight().clickable(actionRunCallback<FinishAction>(
                            actionParametersOf(taskKey to t.task_uid,opKey to t.latest_op_id))),maxLines=1,style=TextStyle(color=ink))
                        Text(t.event_time_ms?.let { stamp(it) } ?: "待安排",style=style)
                    }
                }
                Spacer(GlanceModifier.defaultWeight())
                Row(GlanceModifier.fillMaxWidth()) {
                    for((label,action) in listOf("说一句" to "VOICE","速记" to "NOTE","粘进来" to "PASTE")) {
                        val launch=Intent(context,ShortcutActivity::class.java).setAction(action)
                        Text(label,GlanceModifier.defaultWeight().padding(vertical=6.dp).clickable(
                            androidx.glance.appwidget.action.actionStartActivity(launch)),style)
                    }
                    Text(if(paused) "恢复" else "闭眼 1 小时",GlanceModifier.padding(vertical=6.dp)
                        .clickable(actionRunCallback<PauseAction>()),style)
                }
            }
        }
    }
}
class WidgetReceiver: GlanceAppWidgetReceiver() { override val glanceAppWidget=TodayWidget() }
suspend fun refreshWidget(context: Context) { TodayWidget().updateAll(context) }

class QuickSettingsTileService: TileService() {
    @Suppress("DEPRECATION")
    override fun onClick() {
        super.onClick()
        val i=Intent(this,TileActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if(Build.VERSION.SDK_INT>=34) startActivityAndCollapse(PendingIntent.getActivity(this,1,i,PendingIntent.FLAG_IMMUTABLE))
        else startActivityAndCollapse(i)
    }
}
