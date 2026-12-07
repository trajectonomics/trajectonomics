package app.moojot.android

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

/**
 * The home-screen widget (#81): one full-bleed picture of the robot for the person's state, with
 * the open streak and one short line in the picture's empty top-left corner. One tap opens the app.
 *
 * The web app writes a snapshot when it opens ([MooWidget.save], via MainActivity's bridge); the
 * widget only draws it, so it works with the app closed. Android re-renders it at least every 30
 * minutes (moo_widget_info.xml), so after midnight "See you tomorrow!" becomes "keep it up"
 * without the app opening.
 */
object MooWidget {
    private const val PREFS = "moojot_widget"
    private const val KEY_SNAPSHOT = "snapshot"

    // The Add and Scan buttons (#1339) and the launcher shortcuts (LauncherShortcuts.kt) start the
    // app on these actions, and MainActivity handles them on a cold start and a warm one. Rule 6
    // keeps the names.
    const val ACTION_ADD = "app.moojot.android.WIDGET_ADD"
    const val ACTION_SCAN = "app.moojot.android.WIDGET_SCAN"
    private const val SCAN_MIN_HEIGHT_DP = 130

    /** Stores the app's snapshot (JSON from $lib/widget.ts), redraws every widget and the shortcuts. */
    fun save(context: Context, snapshotJson: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(KEY_SNAPSHOT, snapshotJson)
            .apply()
        LauncherShortcuts.publish(context, snapshotJson)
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
        val today = DailyReminder.todayKey(Calendar.getInstance())

        val labels = snap?.optJSONObject("labels")
        val date = snap?.optString("date") ?: ""
        // A snapshot from the widget before the open streak (its labels lack "streakUnit", which
        // this widget no longer draws but still uses as the marker of a snapshot that counts
        // opens, and its streakDays counted jots), or one written before any open (no date), says
        // nothing about the open streak yet: draw the "tap to start" state until the app writes a
        // new one.
        val started = snap != null && labels?.has("streakUnit") == true && date.isNotEmpty()
        val streak = if (started) snap!!.optInt("streakDays", 0).coerceAtLeast(0) else 0
        val state = widgetState(started, streak, date, today)
        val streakText = "🔥 ${state.streak}"
        // A broken streak greys the number out.
        // setTextColor, not setAlpha: View.setAlpha is remotable only from Android 12, and minSdk is 24.
        val streakColor = if (state.dimmed) 0x80FFFFFF.toInt() else 0xFFFFFFFF.toInt()
        val status = when (state.label) {
            WidgetState.Label.TAP_TO_START -> context.getString(R.string.widget_tap_to_start)
            WidgetState.Label.DONE_TODAY -> label(labels, "doneToday", "See you tomorrow!")
            WidgetState.Label.KEEP_IT_UP -> label(labels, "keepItUp", "Open today to keep it!")
            WidgetState.Label.COME_BACK -> label(
                labels,
                "comeBack",
                context.getString(R.string.widget_come_back, state.daysAway)
            ).replace("{n}", state.daysAway.toString())
        }
        val tap = openApp(context, null, 0)
        val addTap = openApp(context, ACTION_ADD, 1)
        val scanTap = openApp(context, ACTION_SCAN, 2)
        val addLabel = label(labels, "add", context.getString(R.string.widget_add))
        val scanLabel = label(labels, "scan", context.getString(R.string.widget_scan))

        for (id in ids) {
            // A wide widget gets the wide picture, so centerCrop never trims the picture down to
            // the robot's head. Before the launcher's first layout the options are missing or 0,
            // which draws the square tile.
            val options = manager.getAppWidgetOptions(id)
            val widthDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0)
            val heightDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0)
            val tile = tileFor(state.art, widthDp, heightDp)
            val views = RemoteViews(context.packageName, R.layout.moo_widget)
            // One picture for the state, the same whatever the Mascot setting is: the widget no
            // longer follows the launcher icon, and the theme no longer changes it either.
            views.setImageViewResource(R.id.widget_art, TILES[tile] ?: TILES.getValue(state.art))
            views.setTextViewText(R.id.widget_streak, streakText)
            views.setTextColor(R.id.widget_streak, streakColor)
            views.setTextViewText(R.id.widget_status, status)
            views.setOnClickPendingIntent(R.id.widget_root, tap)
            views.setOnClickPendingIntent(R.id.widget_add, addTap)
            views.setContentDescription(R.id.widget_add, addLabel)
            views.setOnClickPendingIntent(R.id.widget_scan, scanTap)
            views.setContentDescription(R.id.widget_scan, scanLabel)
            // Two stacked buttons need about 130dp; on a shorter widget Scan would run into the
            // streak text, so only Add stays (0 means the launcher has not measured it yet).
            views.setViewVisibility(
                R.id.widget_scan,
                if (heightDp in 1 until SCAN_MIN_HEIGHT_DP) View.GONE else View.VISIBLE
            )
            manager.updateAppWidget(id, views)
        }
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

/** What the widget draws for one snapshot: one robot picture, the number and one status line. */
data class WidgetState(
    /** The square tile's name, e.g. "widget_streak_3"; [tileFor] adds "_wide" for a wide widget. */
    val art: String,
    /** The number after the flame. */
    val streak: Int,
    /** A broken streak dims the number. */
    val dimmed: Boolean,
    /** Which status line under the streak the widget shows. */
    val label: Label,
    /** Whole days since the last counted open, for the comeBack line; 0 in the other states. */
    val daysAway: Int
) {
    enum class Label { TAP_TO_START, DONE_TODAY, KEEP_IT_UP, COME_BACK }
}

private val STREAK_TILES = arrayOf(
    "widget_streak_0",
    "widget_streak_1",
    "widget_streak_2",
    "widget_streak_3",
    "widget_streak_4",
    "widget_streak_5"
)

private val AWAY_TILES = arrayOf(
    "widget_away_1",
    "widget_away_2",
    "widget_away_3",
    "widget_away_4",
    "widget_away_5"
)

/**
 * Every square and wide tile by name. A lookup, not `getIdentifier`, because resource shrinking
 * can strip a name that has no `R` reference.
 */
private val TILES = mapOf(
    "widget_streak_0" to R.drawable.widget_streak_0,
    "widget_streak_1" to R.drawable.widget_streak_1,
    "widget_streak_2" to R.drawable.widget_streak_2,
    "widget_streak_3" to R.drawable.widget_streak_3,
    "widget_streak_4" to R.drawable.widget_streak_4,
    "widget_streak_5" to R.drawable.widget_streak_5,
    "widget_away_1" to R.drawable.widget_away_1,
    "widget_away_2" to R.drawable.widget_away_2,
    "widget_away_3" to R.drawable.widget_away_3,
    "widget_away_4" to R.drawable.widget_away_4,
    "widget_away_5" to R.drawable.widget_away_5,
    "widget_streak_0_wide" to R.drawable.widget_streak_0_wide,
    "widget_streak_1_wide" to R.drawable.widget_streak_1_wide,
    "widget_streak_2_wide" to R.drawable.widget_streak_2_wide,
    "widget_streak_3_wide" to R.drawable.widget_streak_3_wide,
    "widget_streak_4_wide" to R.drawable.widget_streak_4_wide,
    "widget_streak_5_wide" to R.drawable.widget_streak_5_wide,
    "widget_away_1_wide" to R.drawable.widget_away_1_wide,
    "widget_away_2_wide" to R.drawable.widget_away_2_wide,
    "widget_away_3_wide" to R.drawable.widget_away_3_wide,
    "widget_away_4_wide" to R.drawable.widget_away_4_wide,
    "widget_away_5_wide" to R.drawable.widget_away_5_wide
)

/**
 * The picture a widget of this size draws: the wide tile from 1.5:1, the square one otherwise.
 * A launcher that has not laid the widget out yet reports 0 for both, which is the square tile.
 */
fun tileFor(state: String, widthDp: Int, heightDp: Int): String =
    if (widthDp > 0 && heightDp > 0 && widthDp >= heightDp * 1.5) "${state}_wide" else state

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
            WidgetState(STREAK_TILES[0], 0, false, WidgetState.Label.TAP_TO_START, 0)
        days == 0 -> WidgetState(STREAK_TILES[streak.coerceIn(0, 5)], streak, false, WidgetState.Label.DONE_TODAY, 0)
        // A clock that went backwards (days < 0) says the last open was not today, but it is no
        // reason to break the streak: d = 1.
        days <= 1 -> WidgetState(AWAY_TILES[0], streak, false, WidgetState.Label.KEEP_IT_UP, 1)
        else -> WidgetState(AWAY_TILES[(days - 1).coerceIn(0, 4)], 0, true, WidgetState.Label.COME_BACK, days)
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

    /** A resize can flip between the square and the wide picture, so redraw that one widget. */
    override fun onAppWidgetOptionsChanged(
        context: Context,
        manager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle
    ) {
        MooWidget.render(context, manager, intArrayOf(appWidgetId))
    }
}
