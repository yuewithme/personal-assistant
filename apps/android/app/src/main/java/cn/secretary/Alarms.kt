// https://github.com/super-productivity/super-productivity (MIT), ReminderNotificationHelper,
// BootReceiver and ExactAlarmPermissionReceiver. Rewritten for Room, causal intents and actual ACKs.
package cn.secretary

import android.app.*
import android.content.*
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import kotlinx.coroutines.launch
import java.time.*
import org.json.JSONArray

class Alarms(private val repo: Repository) {
    private val ctx=repo.context
    private val manager=ctx.getSystemService(AlarmManager::class.java)
    private val notices=ctx.getSystemService(NotificationManager::class.java)
    private val db=repo.store
    companion object {
        const val channelId="deadlines"
        fun channel(c: Context) {
            c.getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(channelId,"到期提醒",NotificationManager.IMPORTANCE_HIGH)
                    .apply { lockscreenVisibility=Notification.VISIBILITY_PRIVATE })
        }
    }
    private fun notifications()=notices.areNotificationsEnabled() &&
        notices.getNotificationChannel(channelId)?.importance!=NotificationManager.IMPORTANCE_NONE
    fun health()=obj("notifications" to notifications(),"exactAlarm" to manager.canScheduleExactAlarms(),
        "notificationListener" to androidx.core.app.NotificationManagerCompat.getEnabledListenerPackages(ctx).contains(ctx.packageName),
        "batteryUnrestricted" to ctx.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(ctx.packageName))
    private fun intent(t: Reminder, action: String): PendingIntent {
        val i=Intent(ctx,AlarmReceiver::class.java).setAction(action)
            .setData(Uri.Builder().scheme("secretary").authority("alarm").appendPath(t.task_uid)
                .apply { if(action!="FIRE") appendPath(t.latest_op_id) }.build())
            .putExtra("op",t.latest_op_id)
        return PendingIntent.getBroadcast(ctx,0,i,PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    fun restore(force: Boolean)=batch(db.tasks().map { it.task_uid },force)
    fun batch(ids: Collection<String>,force: Boolean) {
        if(ids.isEmpty()) return
        synchronized(repo) {
            val mode=mode(notifications(),manager.canScheduleExactAlarms())
            val hidden=repo.hidden()
            val receipts=mutableListOf<Triple<Reminder,Long?,String>>()
            for(uid in ids) {
                val task=db.reminder(uid) ?: continue
                val t=if(task.conflict_fork_json!=null) {
                    // Keep the phone's effective branch until the user explicitly resolves the fork.
                    if(!force || task.ack_device_id!=repo.device) continue
                    val op=task.scheduled_op_id?.let(db::op) ?: continue
                    Reminder.read(org.json.JSONObject(op.payload_json))
                } else task
                val alarm=intent(t,"FIRE")
                val target=t.snooze_until_ms ?: t.notify_time_ms
                if(uid in hidden || target==null || t.status !in listOf("OPEN","SNOOZED")) {
                    manager.cancel(alarm)
                    notices.cancel(uid,1)
                    continue
                }
                val at=if(t.time_anchor_mode=="FLOATING_WALL_TIME" && t.snooze_until_ms==null)
                    Instant.ofEpochMilli(target).atZone(ZoneId.of(t.time_zone_id)).withZoneSameLocal(ZoneId.systemDefault()).toInstant().toEpochMilli()
                    else target
                if(!force && t.ack_device_id==repo.device && t.scheduled_op_id==t.latest_op_id &&
                    t.schedule_mode==mode && (t.actual_notify_time_ms==at || mode=="PERMISSION_BLOCKED")) continue
                manager.cancel(alarm)
                notices.cancel(uid,1)
                if(at<=now()) continue
                val outcome=try {
                    when(mode) {
                        "EXACT" -> manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,alarm)
                        "INEXACT_FALLBACK" -> manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,alarm)
                    }
                    mode
                } catch(_: RuntimeException) {
                    if(mode=="EXACT" && notifications()) runCatching {
                        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,alarm)
                        "INEXACT_FALLBACK"
                    }.getOrDefault("PERMISSION_BLOCKED") else "PERMISSION_BLOCKED"
                }
                receipts.add(Triple(t,if(outcome=="PERMISSION_BLOCKED") null else at,outcome))
            }
            if(receipts.isNotEmpty()) repo.receipts(receipts)
        }
    }
    fun schedule(uid: String) = batch(listOf(uid),true)
    fun fire(t: Reminder) {
        if(!notifications() || t.closed || t.status=="DISMISSED_UNRESOLVED") return
        val edit=PendingIntent.getActivity(ctx,0,Intent(ctx,ShortcutActivity::class.java)
            .setData(Uri.Builder().scheme("secretary").authority("edit").appendPath(t.task_uid).appendPath(t.latest_op_id).build())
            .setAction("EDIT").putExtra("uid",t.task_uid).putExtra("op",t.latest_op_id),PendingIntent.FLAG_IMMUTABLE)
        fun base()=Notification.Builder(ctx,channelId).setSmallIcon(R.drawable.leaf)
        val public=base().setContentTitle(notificationText(t,false)).setVisibility(Notification.VISIBILITY_PUBLIC).build()
        fun action(label: String, pi: PendingIntent)=Notification.Action.Builder(null,label,pi).setAuthenticationRequired(true).build()
        val full=base().setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(public)
            .setContentTitle(notificationText(t,true)).setContentText(t.detail_note).setContentIntent(edit)
            .setDeleteIntent(intent(t,"DISMISS")).setOnlyAlertOnce(true)
            .addAction(action("完成",intent(t,"COMPLETE"))).addAction(action("10 分钟后",intent(t,"SNOOZE")))
            .addAction(action("改时间",edit))
        t.source_record_uid?.let(db::entry)?.asset_rel_path?.let { path ->
            runCatching { thumbnail(repo.files.safe(path),720) }.getOrNull()?.let {
                full.setStyle(Notification.BigPictureStyle().bigPicture(it))
            }
        }
        notices.notify(t.task_uid,1,full.build())
    }
}

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val uid=intent.data?.pathSegments?.firstOrNull() ?: return
        val op=intent.getStringExtra("op") ?: return
        val pending=goAsync()
        context.app.scope.launch {
            try {
                val repo=context.repo
                val t=repo.store.reminder(uid) ?: return@launch
                if(uid in repo.hidden() || t.closed) return@launch
                if(t.conflict_fork_json!=null) {
                    if(intent.action=="FIRE" && t.scheduled_op_id==op) repo.alarms.fire(t)
                    return@launch
                }
                if(t.latest_op_id!=op) return@launch
                when(intent.action) {
                    "FIRE" -> repo.alarms.fire(t)
                    "DISMISS","COMPLETE" -> repo.change(uid,op,intent.action!!)
                    "SNOOZE" -> repo.change(uid,op,"SNOOZE",now()+600000)
                }
            } finally { pending.finish() }
        }
    }
}
class RestoreReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending=goAsync()
        context.app.scope.launch {
            try { context.repo.restore(true) } finally { pending.finish() }
        }
    }
}
