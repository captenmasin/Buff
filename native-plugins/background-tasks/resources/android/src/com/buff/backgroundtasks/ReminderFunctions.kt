package com.buff.backgroundtasks

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.work.*
import com.nativephp.mobile.R
import com.nativephp.mobile.bridge.BridgeFunction
import com.nativephp.mobile.bridge.BridgeResponse
import com.nativephp.mobile.bridge.BridgeError
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.UUID

private const val REMINDER_PREFS = "buff-reminders-v2"
private const val REMINDER_CHANNEL = "meal-reminders"
private const val REMINDER_ALARM = "com.buff.REMINDER_ALARM_V2"
private const val REMINDER_ACTION = "com.buff.REMINDER_ACTION_V2"
private val reminderIds = listOf("breakfast", "lunch", "dinner", "supplements")
private fun reminderPrefs(context: Context) = context.getSharedPreferences(REMINDER_PREFS, Context.MODE_PRIVATE)
private fun reminderId(id: String) = 5100 + reminderIds.indexOf(id)
private fun reminderChannel(context: Context) {
    context.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(REMINDER_CHANNEL, "Reminders", NotificationManager.IMPORTANCE_DEFAULT))
}
private fun reminderStatus(context: Context): String {
    val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    if (!granted) return if (reminderPrefs(context).getBoolean("requested", false)) "notifications_disabled" else "not_determined"
    val channel = context.getSystemService(NotificationManager::class.java).getNotificationChannel(REMINDER_CHANNEL)
    return if (NotificationManagerCompat.from(context).areNotificationsEnabled() && channel?.importance != NotificationManager.IMPORTANCE_NONE) "enabled" else "notifications_disabled"
}
private fun requestReminderPermission(activity: FragmentActivity): String {
    val status = reminderStatus(activity)
    if (status == "not_determined") {
        reminderPrefs(activity).edit().putBoolean("requested", true).apply()
        activity.runOnUiThread { ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1002) }
        return "permission_requested"
    }
    return status
}
internal fun parseReminderConfig(parameters: Map<String, Any>): JSONObject {
    val config = parameters["reminders"] as? JSONObject ?: throw BridgeError.InvalidParameters("reminders required")
    if (config.length() != 4 || reminderIds.any { !config.has(it) }) throw BridgeError.InvalidParameters("All four reminders are required")
    reminderIds.forEach { id ->
        val row = config.getJSONObject(id)
        if (row.opt("enabled") !is Boolean || !Regex("^(?:[01]\\d|2[0-3]):[0-5]\\d$").matches(row.optString("time"))) throw BridgeError.InvalidParameters("Invalid reminder")
        val days = row.optJSONArray("days") ?: throw BridgeError.InvalidParameters("Repeat days are required")
        val values = (0 until days.length()).map { days.opt(it) }
        if (values.isEmpty() || values.size > 7 || values.any { it !is Int || it !in 1..7 } || values.distinct().size != values.size) throw BridgeError.InvalidParameters("Invalid repeat days")
        if (id == "supplements" && (row.optString("name").length > 80 || (row.getBoolean("enabled") && row.optString("name").isBlank()))) throw BridgeError.InvalidParameters("Enter a supplement name")
    }
    return config
}
object ReminderFunctions {
    class Configure(private val activity: FragmentActivity) : BridgeFunction {
        override fun execute(parameters: Map<String, Any>): Map<String, Any> {
            val config = parseReminderConfig(parameters)
            val prefs = reminderPrefs(activity)
            val snapshot = prefs.all
            val previous = prefs.getString("config", null)
            val editor = prefs.edit().putString("config", config.toString())
            if (previous != config.toString()) reminderIds.forEach { editor.remove("skip.$it").remove("snooze.$it").remove("snoozeDate.$it") }
            editor.apply()
            try {
            disableLegacyMealReminders(activity)
            reminderChannel(activity)
            restoreReminders(activity)
            val loggedMeals = parameters["logged_meals"] as? org.json.JSONArray
            for (index in 0 until (loggedMeals?.length() ?: 0)) {
                val meal = loggedMeals?.optJSONObject(index) ?: continue
                val id = meal.optString("meal")
                if (id in reminderIds && meal.optString("date") == LocalDate.now().toString()) NotificationManagerCompat.from(activity).cancel(reminderId(id))
            }
            val enabled = reminderIds.count { config.getJSONObject(it).getBoolean("enabled") }
            val status = if (enabled == 0) "disabled" else if (parameters["request_permission"] != false) requestReminderPermission(activity) else reminderStatus(activity)
            return BridgeResponse.success(mapOf("status" to status, "scheduled" to enabled))
            } catch (error: Exception) {
                val rollback = prefs.edit().clear()
                snapshot.forEach { (key, value) -> when (value) {
                    is String -> rollback.putString(key, value)
                    is Boolean -> rollback.putBoolean(key, value)
                    is Long -> rollback.putLong(key, value)
                } }
                rollback.commit()
                try { restoreReminders(activity) } catch (_: Exception) { }
                throw error
            }
        }
    }
    class Status(private val activity: FragmentActivity) : BridgeFunction {
        override fun execute(parameters: Map<String, Any>) = BridgeResponse.success(mapOf("status" to reminderStatus(activity)))
    }
    class OpenSettings(private val activity: FragmentActivity) : BridgeFunction {
        override fun execute(parameters: Map<String, Any>): Map<String, Any> {
            activity.runOnUiThread { activity.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)) }
            return BridgeResponse.success(mapOf("status" to "opened"))
        }
    }
    class Test(private val activity: FragmentActivity) : BridgeFunction {
        override fun execute(parameters: Map<String, Any>): Map<String, Any> {
            reminderChannel(activity)
            val status = requestReminderPermission(activity)
            if (status != "enabled") return BridgeResponse.success(mapOf("status" to status))
            val notification = NotificationCompat.Builder(activity, REMINDER_CHANNEL).setSmallIcon(R.drawable.buff_notification)
                .setContentTitle("Buff reminders").setContentText("Your reminder notifications are working.").setAutoCancel(true).build()
            NotificationManagerCompat.from(activity).notify(5199, notification)
            return BridgeResponse.success(mapOf("status" to "sent"))
        }
    }
    class Action(private val activity: FragmentActivity) : BridgeFunction {
        override fun execute(parameters: Map<String, Any>): Map<String, Any> {
            val id = parameters["reminder"] as? String ?: ""
            val action = parameters["action"] as? String ?: ""
            if (id !in reminderIds || action !in listOf("skip", "snooze")) throw BridgeError.InvalidParameters("Invalid reminder action")
            actOnReminder(activity, id, action, LocalDate.now().toString())
            return BridgeResponse.success(mapOf("status" to if (action == "skip") "skipped" else "snoozed"))
        }
    }
}
private fun config(context: Context): JSONObject = JSONObject(reminderPrefs(context).getString("config", "{}") ?: "{}")
private fun alarmIntent(context: Context, id: String, snooze: Boolean, scheduledAt: Long = 0): PendingIntent {
    val intent = Intent(context, ReminderReceiver::class.java).setAction(REMINDER_ALARM).putExtra("reminder", id).putExtra("snooze", snooze)
        .putExtra("scheduledAt", scheduledAt).putExtra("revision", config(context).toString())
    return PendingIntent.getBroadcast(context, reminderId(id) + if (snooze) 100 else 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
}
private fun scheduleReminder(context: Context, id: String) {
    val row = config(context).optJSONObject(id)
    val alarms = context.getSystemService(AlarmManager::class.java)
    alarms.cancel(alarmIntent(context, id, false))
    if (row == null || !row.optBoolean("enabled")) {
        alarms.cancel(alarmIntent(context, id, true))
        NotificationManagerCompat.from(context).cancel(reminderId(id))
        WorkManager.getInstance(context).cancelUniqueWork("buff-reminder-v2-$id")
        return
    }
    val days = row.getJSONArray("days")
    val selected = (0 until days.length()).map { days.getInt(it) }
    val now = ZonedDateTime.now()
    val (hour, minute) = row.getString("time").split(':').map(String::toInt)
    var next = now.withHour(hour).withMinute(minute).withSecond(0).withNano(0)
    while (!next.isAfter(now) || next.dayOfWeek.value !in selected) next = next.plusDays(1).withHour(hour).withMinute(minute)
    alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.toInstant().toEpochMilli(), alarmIntent(context, id, false, next.toInstant().toEpochMilli()))
}
internal fun restoreConfiguredReminders(context: Context): Boolean {
    if (!reminderPrefs(context).contains("config")) return false
    disableLegacyMealReminders(context)
    restoreReminders(context)
    return true
}
private fun restoreReminders(context: Context) {
    reminderIds.forEach { id ->
        scheduleReminder(context, id)
        val snooze = reminderPrefs(context).getLong("snooze.$id", 0)
        if (snooze > System.currentTimeMillis()) context.getSystemService(AlarmManager::class.java).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, snooze, alarmIntent(context, id, true, snooze))
    }
}
private fun actOnReminder(context: Context, id: String, action: String, date: String) {
    if (date != LocalDate.now().toString()) return
    val row = config(context).optJSONObject(id) ?: return
    if (!row.optBoolean("enabled")) return
    val editor = reminderPrefs(context).edit().putString("skip.$id", date).remove("snooze.$id").remove("snoozeDate.$id")
    context.getSystemService(AlarmManager::class.java).cancel(alarmIntent(context, id, true))
    if (action == "snooze") {
        val next = ZonedDateTime.now().plusMinutes(30)
        editor.putLong("snooze.$id", next.toInstant().toEpochMilli()).putString("snoozeDate.$id", date)
        context.getSystemService(AlarmManager::class.java).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.toInstant().toEpochMilli(), alarmIntent(context, id, true, next.toInstant().toEpochMilli()))
    }
    editor.apply()
    NotificationManagerCompat.from(context).cancel(reminderId(id))
}
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action in listOf(Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED)) {
            restoreReminders(context)
            return
        }
        val id = intent.getStringExtra("reminder") ?: return
        if (id !in reminderIds) return
        if (intent.action == REMINDER_ACTION) {
            val action = intent.getStringExtra("reminderAction") ?: return
            if (action in listOf("skip", "snooze")) actOnReminder(context, id, action, intent.getStringExtra("date") ?: "")
            return
        }
        if (intent.action != REMINDER_ALARM) return
        val snooze = intent.getBooleanExtra("snooze", false)
        val scheduledAt = intent.getLongExtra("scheduledAt", 0)
        val revision = intent.getStringExtra("revision")
        scheduleReminder(context, id)
        if (!isReminderFresh(scheduledAt) || revision != config(context).toString()) return
        val date = Instant.ofEpochMilli(scheduledAt).atZone(ZoneId.systemDefault()).toLocalDate().toString()
        val request = OneTimeWorkRequestBuilder<ReminderWorker>().setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
            .setInputData(workDataOf("reminder" to id, "date" to (if (snooze) reminderPrefs(context).getString("snoozeDate.$id", "") else date), "snooze" to snooze, "revision" to revision, "scheduledAt" to scheduledAt)).build()
        WorkManager.getInstance(context).enqueueUniqueWork("buff-reminder-v2-$id", ExistingWorkPolicy.REPLACE, request)
    }
}
class ReminderWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val id = inputData.getString("reminder") ?: return@withContext Result.failure()
        val date = inputData.getString("date") ?: return@withContext Result.failure()
        val scheduledAt = inputData.getLong("scheduledAt", 0)
        if (!isReminderFresh(scheduledAt)) return@withContext Result.success()
        val currentConfig = config(applicationContext)
        if (inputData.getString("revision") != currentConfig.toString()) return@withContext Result.success()
        val row = currentConfig.optJSONObject(id) ?: return@withContext Result.success()
        val snooze = inputData.getBoolean("snooze", false)
        val prefs = reminderPrefs(applicationContext)
        if (!row.optBoolean("enabled") || (!snooze && date != LocalDate.now().toString()) || reminderStatus(applicationContext) != "enabled") return@withContext Result.success()
        if ((!snooze && prefs.getString("skip.$id", "") == date) || (snooze && prefs.getLong("snooze.$id", 0) == 0L)) return@withContext Result.success()
        val days = row.getJSONArray("days")
        if ((0 until days.length()).none { days.getInt(it) == LocalDate.parse(date).dayOfWeek.value }) return@withContext Result.success()
        if (id != "supplements") {
            val file = File(applicationContext.cacheDir, "buff-reminder-${UUID.randomUUID()}.result")
            try {
                runBackgroundArtisan(applicationContext, "meal-reminder:check --meal=$id --date=$date --result=${file.absolutePath}")
                if (!file.exists()) return@withContext Result.retry()
                when (file.readText()) {
                    "BUFF_MEAL_REMINDER_LOGGED:$id" -> return@withContext Result.success()
                    "BUFF_MEAL_REMINDER_DUE:$id" -> Unit
                    else -> return@withContext Result.retry()
                }
            } catch (_: Exception) { return@withContext Result.retry() } finally { file.delete() }
        }
        if (isStopped || !isReminderFresh(scheduledAt) || currentConfig.toString() != config(applicationContext).toString()) return@withContext Result.success()
        showReminder(applicationContext, id, row, date)
        if (snooze) prefs.edit().remove("snooze.$id").remove("snoozeDate.$id").apply()
        Result.success()
    }
}
private fun showReminder(context: Context, id: String, row: JSONObject, date: String) {
    reminderChannel(context)
    val title = if (id == "supplements") "Supplements" else id.replaceFirstChar { it.titlecase() }
    val body = if (id == "supplements") "Time to take ${row.getString("name")}." else "Time to log your $id in Buff."
    val url = if (id == "supplements") "/settings/reminders" else "/?add=food&meal=$id&date=$date"
    val builder = NotificationCompat.Builder(context, REMINDER_CHANNEL).setSmallIcon(R.drawable.buff_notification).setContentTitle(title).setContentText(body).setAutoCancel(true)
    context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { intent ->
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP).putExtra("notification_url", url)
        builder.setContentIntent(PendingIntent.getActivity(context, reminderId(id), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
    }
    listOf("snooze" to "Snooze 30 min", "skip" to "Skip today").forEachIndexed { index, (action, label) ->
        val intent = Intent(context, ReminderReceiver::class.java).setAction(REMINDER_ACTION).putExtra("reminder", id).putExtra("reminderAction", action).putExtra("date", date)
        val pending = PendingIntent.getBroadcast(context, reminderId(id) * 10 + index, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        builder.addAction(0, label, pending)
    }
    NotificationManagerCompat.from(context).notify(reminderId(id), builder.build())
}
