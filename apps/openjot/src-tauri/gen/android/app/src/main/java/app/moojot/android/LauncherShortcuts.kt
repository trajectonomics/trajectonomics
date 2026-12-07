package app.moojot.android

import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.os.Build
import androidx.annotation.RequiresApi
import org.json.JSONObject

/**
 * The launcher's long-press shortcuts, Add and Scan (#1339). They are dynamic, not static: a static
 * shortcut names its package in the manifest's XML, which breaks between build variants. The app
 * publishes them each time it writes the widget snapshot, so their names follow the in-app
 * Language. Each one starts the same intent as the widget button of the same name (MooWidget.kt).
 */
object LauncherShortcuts {
    private const val ID_ADD = "openjot_add"
    private const val ID_SCAN = "openjot_scan"

    fun publish(context: Context, snapshotJson: String) {
        // ShortcutManager is API 25; minSdk is 24, where there are no launcher shortcuts.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return
        val manager = context.getSystemService(ShortcutManager::class.java) ?: return
        val labels = try {
            JSONObject(snapshotJson).optJSONObject("labels")
        } catch (_: Throwable) {
            null
        }
        val shortcuts = listOf(
            shortcut(context, labels, ID_ADD, MooWidget.ACTION_ADD, "add", R.string.widget_add, R.drawable.ic_shortcut_add),
            shortcut(context, labels, ID_SCAN, MooWidget.ACTION_SCAN, "scan", R.string.widget_scan, R.drawable.ic_shortcut_scan)
        )
        try {
            manager.setDynamicShortcuts(shortcuts)
        } catch (_: Throwable) {
            // A launcher that refuses the shortcuts must not fail the snapshot the widget needs.
        }
    }

    @RequiresApi(Build.VERSION_CODES.N_MR1)
    private fun shortcut(
        context: Context,
        labels: JSONObject?,
        id: String,
        action: String,
        key: String,
        fallbackRes: Int,
        iconRes: Int
    ): ShortcutInfo {
        val name = labels?.optString(key, "").orEmpty().ifEmpty { context.getString(fallbackRes) }
        val intent = Intent(context, MainActivity::class.java)
            .setAction(action)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return ShortcutInfo.Builder(context, id)
            .setShortLabel(name)
            .setLongLabel(name)
            .setIcon(Icon.createWithResource(context, iconRes))
            .setIntent(intent)
            .build()
    }
}
