package app.moojot.android

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

/**
 * The home-screen widget (#81): one full-bleed picture of the robot for the person's state, with
 * the open streak and one short line over its bottom edge. One tap opens the app.
 *
 * The web app writes a snapshot when it opens ([MooWidget.save], via MainActivity's bridge); the
 * widget only draws it, so it works with the app closed. Android re-renders it at least every 30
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
        val state = widgetState(started, streak, date, today)

        // One picture for the state, the same whatever the Mascot setting is: the widget no
        // longer follows the launcher icon, and the theme no longer changes it either.
        views.setImageViewResource(R.id.widget_art, state.art)
        views.setTextViewText(R.id.widget_streak, "🔥 ${state.streak}")
        // A broken streak greys the number out.
        // setTextColor, not setAlpha: View.setAlpha is remotable only from Android 12, and minSdk is 24.
        views.setTextColor(R.id.widget_streak, if (state.dimmed) 0x80FFFFFF.toInt() else 0xFFFFFFFF.toInt())
        views.setTextViewText(
            R.id.widget_unit,
            label(labels, "streakUnit", context.getString(R.string.widget_streak_unit))
        )
        val status = when (state.label) {
            WidgetState.Label.TAP_TO_START -> context.getString(R.string.widget_tap_to_start)
            WidgetState.Label.DONE_TODAY -> label(labels, "doneToday", "See you tomorrow!")
            WidgetState.Label.KEEP_IT_UP -> label(labels, "keepItUp", "Open OpenJot today to keep your streak")
            WidgetState.Label.COME_BACK -> label(
                labels,
                "comeBack",
                context.getString(R.string.widget_come_back, state.daysAway)
            ).replace("{n}", state.daysAway.toString())
        }
        views.setTextViewText(R.id.widget_status, status)

        views.setOnClickPendingIntent(R.id.widget_root, openApp(context, null, 0))
        manager.updateAppWidget(ids, views)
    }

    private fun label(labels: JSONObject?, key: String, fallback: String): String {
        val value = labels?.optString(key, "") ?: ""
        return if (value.isEmpty()) fallback else value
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

/** What the widget draws for one snapshot: one robot picture, the number and one line. */
data class WidgetState(
    /** R.drawable.widget_streak_N or R.drawable.widget_away_D. */
    val art: Int,
    /** The number after the flame. */
    val streak: Int,
    /** A broken streak dims the number. */
    val dimmed: Boolean,
    /** Which line the bottom of the widget shows. */
    val label: Label,
    /** Whole days since the last counted open, for the comeBack line; 0 in the other states. */
    val daysAway: Int
) {
    enum class Label { TAP_TO_START, DONE_TODAY, KEEP_IT_UP, COME_BACK }
}

private val STREAK_ART = intArrayOf(
    R.drawable.widget_streak_0,
    R.drawable.widget_streak_1,
    R.drawable.widget_streak_2,
    R.drawable.widget_streak_3,
    R.drawable.widget_streak_4,
    R.drawable.widget_streak_5
)

private val AWAY_ART = intArrayOf(
    R.drawable.widget_away_1,
    R.drawable.widget_away_2,
    R.drawable.widget_away_3,
    R.drawable.widget_away_4,
    R.drawable.widget_away_5
)

private const val MILLIS_PER_DAY = 86_400_000L

/**
 * The widget's only decision, pure so it can be reasoned about without a Context or a clock:
 * which picture, which number and which line, from whether the person has started, the streak,
 * the snapshot's last open day (yyyy-MM-dd) and the local today.
 *
 * - Not started: streak_0, "🔥 0", the "tap to start" line.
 * - Opened today: streak_N (N capped at 5) and the real streak.
 * - One day away, or a clock that went backwards: away_1, the streak is still alive.
 * - Two or more days away: away_D (D capped at 5), "🔥 0" dimmed, and how many days away.
 */
fun widgetState(started: Boolean, streak: Int, lastDate: String, today: String): WidgetState {
    val days = if (started) daysBetween(lastDate, today) else 0
    return when {
        !started || streak < 1 ->
            WidgetState(STREAK_ART[0], 0, false, WidgetState.Label.TAP_TO_START, 0)
        days == 0 -> WidgetState(STREAK_ART[streak.coerceIn(0, 5)], streak, false, WidgetState.Label.DONE_TODAY, 0)
        // A clock that went backwards (days < 0) says the last open was not today, but it is no
        // reason to break the streak: d = 1.
        days <= 1 -> WidgetState(AWAY_ART[0], streak, false, WidgetState.Label.KEEP_IT_UP, 1)
        else -> WidgetState(AWAY_ART[(days - 1).coerceIn(0, 4)], 0, true, WidgetState.Label.COME_BACK, days)
    }
}

/** Whole local days from one yyyy-MM-dd day to another, read in UTC so DST never splits one. */
private fun daysBetween(from: String, to: String): Int {
    val start = dayMillis(from) ?: return 0
    val end = dayMillis(to) ?: return 0
    return ((end - start) / MILLIS_PER_DAY).toInt()
}

private fun dayMillis(day: String): Long? {
    val format = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
        timeZone = TimeZone.getTimeZone("UTC")
        isLenient = false
    }
    return try {
        format.parse(day)?.time
    } catch (_: Throwable) {
        null
    }
}

class MooWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        MooWidget.render(context, manager, ids)
    }
}
