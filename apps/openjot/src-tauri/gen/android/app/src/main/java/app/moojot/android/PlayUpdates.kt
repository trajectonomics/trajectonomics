package app.moojot.android

import android.app.Activity
import android.content.Context
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallState
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability
import org.json.JSONObject

/**
 * Google Play's in-app update, flexible flow only (never the full-screen immediate one).
 *
 * Play says whether a newer OpenJot exists for this install. Nothing here talks to an OpenJot
 * server. An install that did not come from Play (the GitHub APK, a browser) reports `none`,
 * and so does any failure: no Play Store, no network, a refused check.
 *
 * The web page shows its Update card from [stateJson]. [start] opens Play's consent dialog;
 * once it is accepted Play downloads in the background, [InstallStateUpdatedListener] reports
 * progress, and the card offers Restart when the download is done. Only [complete] installs:
 * nothing restarts by itself, because that could end a sign-in or a photo pick in progress.
 */
object PlayUpdates {
    /** The window event the web page listens for; it re-reads [stateJson] when it fires. */
    const val EVENT = "moojot:update-state"

    @Volatile private var listener: ((String) -> Unit)? = null
    private var manager: AppUpdateManager? = null
    private var appContext: Context? = null

    @Volatile private var state = "none"
    @Volatile private var versionCode = 0
    @Volatile private var progress: Double? = null
    private var lastJson = ""

    private val installListener = InstallStateUpdatedListener { install -> onInstallState(install) }

    fun setListener(next: ((String) -> Unit)?) {
        listener = next
    }

    /** `{ "state", "versionCode"?, "progress"? }`, the one shape the web page parses. */
    fun stateJson(): String {
        val json = JSONObject().put("state", state)
        if (state != "none") json.put("versionCode", versionCode)
        if (state == "downloading") progress?.let { json.put("progress", it) }
        return json.toString()
    }

    /** Asks Play what this install has. Safe on every resume; any failure reads as `none`. */
    fun check(context: Context) {
        val updates = manager(context)
        if (updates == null) {
            publish("none")
            return
        }
        try {
            updates.appUpdateInfo
                .addOnSuccessListener { info -> apply(info) }
                .addOnFailureListener { publish("none") }
        } catch (_: Throwable) {
            publish("none")
        }
    }

    /** Opens Play's consent dialog for the update Play has. Its answer comes back to [launcher]. */
    fun start(activity: Activity, launcher: ActivityResultLauncher<IntentSenderRequest>) {
        val updates = manager(activity) ?: return
        try {
            updates.appUpdateInfo.addOnSuccessListener { info ->
                if (!flexibleAvailable(info)) return@addOnSuccessListener
                try {
                    updates.startUpdateFlowForResult(
                        info,
                        launcher,
                        AppUpdateOptions.newBuilder(AppUpdateType.FLEXIBLE).build(),
                    )
                } catch (_: Throwable) {
                    // Play refused the flow: the card keeps offering Update.
                }
            }
        } catch (_: Throwable) {
            // No Play services here: nothing to start.
        }
    }

    /** Installs the downloaded update and restarts the app. Only the Restart card calls this. */
    fun complete() {
        if (state != "downloaded") return
        try {
            manager?.completeUpdate()
        } catch (_: Throwable) {
            // Play could not start the install: the card stays, and the next resume checks again.
        }
    }

    /** Drops the install listener when the activity is destroyed; the next check registers it again. */
    @Synchronized
    fun release() {
        listener = null
        try {
            manager?.unregisterListener(installListener)
        } catch (_: Throwable) {
            // Already gone: nothing left to unregister.
        }
        manager = null
    }

    private fun apply(info: AppUpdateInfo) {
        val code = info.availableVersionCode()
        if (code > 0) versionCode = code
        val install = info.installStatus()
        when {
            install == InstallStatus.DOWNLOADED -> publish("downloaded")
            install == InstallStatus.DOWNLOADING || install == InstallStatus.PENDING -> publish("downloading")
            flexibleAvailable(info) -> publish("available")
            else -> publish("none")
        }
    }

    private fun flexibleAvailable(info: AppUpdateInfo): Boolean =
        info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE &&
            info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE)

    private fun onInstallState(install: InstallState) {
        when (install.installStatus()) {
            InstallStatus.DOWNLOADING -> {
                val total = install.totalBytesToDownload()
                val fraction = if (total > 0) install.bytesDownloaded().toDouble() / total.toDouble() else null
                publish("downloading", fraction?.coerceIn(0.0, 1.0))
            }
            InstallStatus.DOWNLOADED -> publish("downloaded")
            // A download that failed or was cancelled: ask Play where things stand now.
            InstallStatus.FAILED, InstallStatus.CANCELED -> appContext?.let { check(it) }
            else -> Unit
        }
    }

    private fun publish(next: String, nextProgress: Double? = null) {
        state = next
        progress = if (next == "downloading") nextProgress else null
        val json = stateJson()
        if (json == lastJson) return
        lastJson = json
        listener?.invoke(json)
    }

    @Synchronized
    private fun manager(context: Context): AppUpdateManager? {
        manager?.let { return it }
        return try {
            val created = AppUpdateManagerFactory.create(context.applicationContext)
            created.registerListener(installListener)
            appContext = context.applicationContext
            manager = created
            created
        } catch (_: Throwable) {
            null
        }
    }
}
