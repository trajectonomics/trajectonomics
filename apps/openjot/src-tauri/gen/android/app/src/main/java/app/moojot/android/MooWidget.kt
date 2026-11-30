package app.moojot.android

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import org.json.JSONObject
import java.util.Calendar

/**
 * The home-screen widget (#81): the mascot and the streak of days OpenJot was opened, and
 * nothing else. One tap opens the app.
 *
 * The web app writes a snapshot when it opens ([save], via MainActivity's bridge); the widget
 * only draws it, so it works with the app closed. Android re-renders it at least every 30
 * minutes (moo_widget_info.xml), so after midnight "See you tomorrow!" becomes "keep it up"
 * without the app opening.
 */
object MooWidget {
    private const val PREFS = "moojot_widget"
    private const val KEY_SNAPSHOT = "snapshot"

    // The buttons are gone, but the actions stay: an old widget layout can still deliver a
    // pending intent, and MainActivity handles both. Rule 6 keeps the names.
    const val ACTION_ADD = "app.moojot.android.WIDGET_ADD"
    const val ACTION_SCAN = "app.moojot.android.WIDGET_SCAN"

    /** Stores the app's snapshot (JSON from $lib/widget.ts) and redraws every widget. */
    fun save(context: Context, snapshotJson: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(KEY_SNAPSHOT, snapshotJson)
            .apply()
        refresh(context)
    }

    fun refresh(context: Context) {
        val manager = AppWidgetManager.getInstance(context)
        val ids = manager.getAppWidgetIds(ComponentName(context, MooWidgetProvider::class.java))
        if (ids.isNotEmpty()) render(context, manager, ids)
    }

    fun render(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_SNAPSHOT, null)
        val snap = try {
            raw?.let { JSONObject(it) }
        } catch (_: Throwable) {
            null
        }
        val views = RemoteViews(context.packageName, R.layout.moo_widget)
        val today = DailyReminder.todayKey(Calendar.getInstance())

        val labels = snap?.optJSONObject("labels")
        val date = snap?.optString("date") ?: ""
        // A snapshot from the widget before the open streak (its labels lack "streakUnit", and its
        // streakDays counted jots), or one written before any open (no date), says nothing about
        // the open streak yet: draw the "tap to start" state until the app writes a new one.
        val started = snap != null && labels?.has("streakUnit") == true && date.isNotEmpty()
        val streak = if (started) snap!!.optInt("streakDays", 0).coerceAtLeast(0) else 0
        val doneToday = started && streak > 0 && date == today
        val alive = started && streak > 0 && date == yesterday()
        // Older than yesterday, or a clock that went backwards: the streak broke.
        val broken = started && !doneToday && !alive

        // The mascot follows the Mascot setting, not the theme (MascotIcon.kt). Moo has no
        // moods, so every state keeps the same Moo; the robot has one pose per state.
        val robot = when {
            doneToday -> R.drawable.widget_mascot_robot_happy
            broken -> R.drawable.widget_mascot_robot_sad
            else -> R.drawable.widget_mascot_robot
        }
        views.setImageViewResource(
            R.id.widget_mascot,
            if (MascotIcon.current(context) == MascotIcon.ROBOT) robot else R.drawable.widget_mascot
        )

        val shown = if (broken) 0 else streak
        views.setTextViewText(R.id.widget_streak, "🔥 $shown")
        // A broken streak greys the number out; the sad mascot already says how it feels.
        // setTextColor, not setAlpha: View.setAlpha is remotable only from Android 12, and minSdk is 24.
        views.setTextColor(R.id.widget_streak, if (broken) 0x80FFFFFF.toInt() else 0xFFFFFFFF.toInt())
        views.setTextViewText(
            R.id.widget_unit,
            if (started) label(labels, "streakUnit", context.getString(R.string.widget_streak_unit))
            else context.getString(R.string.widget_streak_unit)
        )
        val status = when {
            !started -> context.getString(R.string.widget_tap_to_start)
            doneToday -> label(labels, "doneToday", "See you tomorrow!")
            alive -> label(labels, "keepItUp", "Open OpenJot today to keep it")
            else -> label(labels, "startNew", "Start a new streak today")
        }
        views.setTextViewText(R.id.widget_status, status)

        val background = when (snap?.optString("theme")) {
            "trajectonomics" -> R.drawable.widget_bg_traj
            "orange-black" -> R.drawable.widget_bg_dark
            else -> R.drawable.widget_bg_pink
        }
        views.setInt(R.id.widget_root, "setBackgroundResource", background)
        views.setOnClickPendingIntent(R.id.widget_root, openApp(context, null, 0))
        manager.updateAppWidget(ids, views)
    }

    private fun label(labels: JSONObject?, key: String, fallback: String): String {
        val value = labels?.optString(key, "") ?: ""
        return if (value.isEmpty()) fallback else value
    }

    private fun yesterday(): String {
        val c = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, -1) }
        return DailyReminder.todayKey(c)
    }

    private fun openApp(context: Context, action: String?, requestCode: Int): PendingIntent {
        val intent = Intent(context, MainActivity::class.java)
            .setAction(action ?: Intent.ACTION_MAIN)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return PendingIntent.getActivity(
            context,
            9100 + requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}

class MooWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        MooWidget.render(context, manager, ids)
    }
}
