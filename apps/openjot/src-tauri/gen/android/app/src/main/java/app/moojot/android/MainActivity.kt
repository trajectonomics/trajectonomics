package app.moojot.android

import android.Manifest
import android.appwidget.AppWidgetManager
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.ContactsContract
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.Executors

class MainActivity : TauriActivity() {

    private var bridgeWebView: WebView? = null
    private val ioExecutor = Executors.newSingleThreadExecutor()
    private var pendingShareIntent: Intent? = null
    /** "add" or "scan" from a widget button (#81), until the web app takes it. */
    @Volatile private var pendingWidgetAction: String? = null
    private var lastBackPressMs: Long = 0L

    /** Play's update consent dialog. Declining it tells the page, so the card hides for that version. */
    private val updateLauncher = registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { result ->
        if (result.resultCode == RESULT_CANCELED) {
            val declined = JSONObject(PlayUpdates.stateJson()).put("declined", true)
            emitEvent(PlayUpdates.EVENT, declined.toString())
        } else {
            PlayUpdates.check(this)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
        )
        super.onCreate(savedInstanceState)
        handleIncomingShareIntent(intent)
        handleWidgetIntent(intent)
        // Android may kill the app while the sign-in browser is open, so the redirect can be
        // the intent that starts it. onNewIntent handles the same URI when it is still alive.
        handlePlatformRedirect(intent)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val wv = bridgeWebView
                if (wv == null) {
                    finish()
                    return
                }
                // Back with the soft keyboard up closes the keyboard, not the page behind it.
                // The field is blurred too: some WebViews keep it focused after the IME hides,
                // and the JS handler also blurs before it would navigate (a lagging inset
                // check falls through to it).
                if (ViewCompat.getRootWindowInsets(window.decorView)
                        ?.isVisible(WindowInsetsCompat.Type.ime()) == true
                ) {
                    WindowInsetsControllerCompat(window, window.decorView)
                        .hide(WindowInsetsCompat.Type.ime())
                    wv.evaluateJavascript(
                        "(function(){ var el = document.activeElement; if (el && el.blur) { el.blur(); return 'blurred'; } return 'none'; })()",
                        null
                    )
                    return
                }
                wv.evaluateJavascript(
                    "(function(){ return window.__moojotHandleBack ? window.__moojotHandleBack() : 'root:en'; })()"
                ) { raw ->
                    val cleaned = raw?.trim()?.trim('"') ?: "root:en"
                    if (cleaned == "handled" || cleaned == "true") {
                        return@evaluateJavascript
                    }
                    val now = System.currentTimeMillis()
                    if (now - lastBackPressMs < 2000L) {
                        moveTaskToBack(true)
                    } else {
                        lastBackPressMs = now
                        val msg = if (cleaned == "root:th") {
                            "กดย้อนกลับอีกครั้งเพื่อออกจากแอป"
                        } else {
                            "Press back again to exit"
                        }
                        Toast.makeText(this@MainActivity, msg, Toast.LENGTH_SHORT).show()
                    }
                }
            }
        })
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingShareIntent(intent)
        handleWidgetIntent(intent)
        handlePlatformRedirect(intent)
    }

    override fun onResume() {
        super.onResume()
        // A sign-in the person left in the browser settles to signed-out here, with its "wasn't
        // finished" line, before the state below reaches the page.
        PlatformAuth.onResumed(this)
        // Returning from the browser (or to the app after a while): a profile older than a day
        // refreshes itself, and the page re-reads whatever the state now is.
        PlatformAuth.refreshIfStale(this)
        emitPlatformState()
        PlayUpdates.check(this)
    }

    override fun onDestroy() {
        PlatformAuth.setListener(null)
        PlayUpdates.setListener(null)
        PlayUpdates.release()
        super.onDestroy()
    }

    /** The optional Trajectonomics sign-in redirect, `com.trajectonomics.openjot:/oauth/callback`. */
    private fun handlePlatformRedirect(intent: Intent?) {
        if (intent != null && PlatformAuth.handleRedirect(this, intent.data)) {
            // Handled once: a recreated activity (rotation, theme) must not replay the same
            // redirect, whose state is already spent and would show a false error.
            intent.data = null
        }
    }

    override fun onStop() {
        super.onStop()
        // The launcher icon follows the Mascot setting. Switching the enabled alias while the
        // app is in the foreground can close the task on some Android versions, so it happens
        // once the person has left the app (see MascotIcon.kt).
        MascotIcon.applyLauncherIcon(this)
    }

    /**
     * A widget button opened the app (#81). The web app asks for the action when it starts
     * (takeWidgetAction) and, when it is already running, hears moojot:widget-action.
     */
    private fun handleWidgetIntent(intent: Intent?) {
        val action = when (intent?.action) {
            MooWidget.ACTION_ADD -> "add"
            MooWidget.ACTION_SCAN -> "scan"
            else -> return
        }
        // Handled once: an activity recreated later (after the system reclaims it) gets the same
        // intent back, and must not open the sheet or start the scan a second time.
        intent?.action = null
        pendingWidgetAction = action
        emitEvent("moojot:widget-action", JSONObject().put("action", action).toString())
    }

    override fun onWebViewCreate(webView: WebView) {
        super.onWebViewCreate(webView)
        bridgeWebView = webView
        webView.addJavascriptInterface(MooJotJsBridge(), "MooJotAndroid")
        // The page reads the account state on mount; the event tells it when something changed.
        PlatformAuth.setListener { emitPlatformState() }
        emitPlatformState()
        PlayUpdates.setListener { json -> emitEvent(PlayUpdates.EVENT, json) }
        pendingShareIntent?.let {
            pendingShareIntent = null
            dispatchShareIntentToWeb(it)
        }
    }

    /** Sends the current account state, so the page re-reads it after every change. */
    private fun emitPlatformState() {
        emitEvent(PlatformAuth.EVENT, PlatformAuth.stateJson(this))
    }

    private fun handleIncomingShareIntent(intent: Intent?) {
        if (intent?.action != Intent.ACTION_SEND) return
        if (bridgeWebView == null) {
            pendingShareIntent = intent
        } else {
            dispatchShareIntentToWeb(intent)
        }
    }

    private fun dispatchShareIntentToWeb(intent: Intent) {
        val type = intent.type ?: return
        val uri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra(Intent.EXTRA_STREAM)
        }
        if (uri == null) return

        if (type.startsWith("image/")) {
            ioExecutor.execute {
                val item = MooJotScanner.inspectSingleImage(
                    context = this,
                    uri = uri,
                    mediaStoreId = "share_${System.currentTimeMillis()}",
                    albumName = "Shared",
                    dateAddedSec = System.currentTimeMillis() / 1000L,
                    mimeType = type,
                    requireSlipQr = false
                )
                if (item != null) {
                    val arr = JSONArray().apply { put(item) }
                    emitEvent("moojot:shared-slips", arr.toString())
                }
            }
        } else if (type == "application/pdf") {
            ioExecutor.execute {
                val pdfBase64 = readUriBase64(uri) ?: return@execute
                val payload = JSONObject().apply {
                    put("mimeType", type)
                    put("pdfBase64", pdfBase64)
                }
                emitEvent("moojot:shared-pdf", payload.toString())
            }
        }
    }

    private fun readUriBase64(uri: Uri): String? {
        return try {
            contentResolver.openInputStream(uri)?.use { input ->
                val bytes = input.readBytes()
                if (bytes.size > 8 * 1024 * 1024) return null
                Base64.encodeToString(bytes, Base64.NO_WRAP)
            }
        } catch (_: Throwable) {
            null
        }
    }

    // ---- Photo files (ADR 0015) ----
    /** The engine's rule for a stored photo: `photos/` then 1-64 safe characters and `.jpg`. */
    private val photoPathPattern = Regex("^photos/[A-Za-z0-9_-]{1,64}\\.jpg$")

    /**
     * Copies one picked image into the app's private `photos/` folder and returns its
     * relative path, or null when it cannot be read. A person's photo is centre-cropped to
     * 256×256 (a contact thumbnail is small); a debt's keeps its shape with a longest side
     * of at most 1280. The decode is sampled to at most twice that, so a phone camera's
     * 12-megapixel file does not become a heap-sized bitmap on the way.
     */
    private fun savePhoto(source: Uri, purpose: String): String? {
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            contentResolver.openInputStream(source)?.use { BitmapFactory.decodeStream(it, null, bounds) }
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
            val decodedMax = if (purpose == "person") 512 else 2560
            var sample = 1
            while (maxOf(bounds.outWidth, bounds.outHeight) / sample > decodedMax) sample *= 2
            val options = BitmapFactory.Options().apply { inSampleSize = sample }
            val decoded = contentResolver.openInputStream(source)?.use {
                BitmapFactory.decodeStream(it, null, options)
            } ?: return null
            val upright = applyExifRotation(source, decoded)
            val result = if (purpose == "person") {
                val side = minOf(upright.width, upright.height)
                if (side <= 0) return null
                val square = Bitmap.createBitmap(
                    upright,
                    (upright.width - side) / 2,
                    (upright.height - side) / 2,
                    side,
                    side
                )
                Bitmap.createScaledBitmap(square, 256, 256, true)
            } else {
                val longest = maxOf(upright.width, upright.height)
                if (longest > 1280) {
                    val scale = 1280f / longest
                    Bitmap.createScaledBitmap(
                        upright,
                        maxOf(1, Math.round(upright.width * scale)),
                        maxOf(1, Math.round(upright.height * scale)),
                        true
                    )
                } else {
                    upright
                }
            }
            val dir = File(filesDir, "photos").apply { mkdirs() }
            val name = UUID.randomUUID().toString().replace("-", "") + ".jpg"
            val file = File(dir, name)
            try {
                FileOutputStream(file).use { out ->
                    result.compress(Bitmap.CompressFormat.JPEG, 85, out)
                }
            } catch (_: Throwable) {
                file.delete()
                return null
            }
            "photos/$name"
        } catch (_: Throwable) {
            null
        }
    }

    /** Turns a camera's EXIF orientation into pixels, so an upright photo stays upright. */
    private fun applyExifRotation(source: Uri, bitmap: Bitmap): Bitmap {
        val orientation = try {
            contentResolver.openInputStream(source)?.use { input ->
                ExifInterface(input).getAttributeInt(
                    ExifInterface.TAG_ORIENTATION,
                    ExifInterface.ORIENTATION_NORMAL
                )
            } ?: ExifInterface.ORIENTATION_NORMAL
        } catch (_: Throwable) {
            ExifInterface.ORIENTATION_NORMAL
        }
        val matrix = Matrix()
        when (orientation) {
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.setScale(-1f, 1f)
            ExifInterface.ORIENTATION_ROTATE_180 -> matrix.setRotate(180f)
            ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.setScale(1f, -1f)
            ExifInterface.ORIENTATION_TRANSPOSE -> {
                matrix.setRotate(90f)
                matrix.postScale(-1f, 1f)
            }
            ExifInterface.ORIENTATION_ROTATE_90 -> matrix.setRotate(90f)
            ExifInterface.ORIENTATION_TRANSVERSE -> {
                matrix.setRotate(-90f)
                matrix.postScale(-1f, 1f)
            }
            ExifInterface.ORIENTATION_ROTATE_270 -> matrix.setRotate(-90f)
            else -> return bitmap
        }
        return try {
            Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
        } catch (_: Throwable) {
            bitmap
        }
    }

    private fun emitEvent(eventName: String, jsonPayload: String) {
        val wv = bridgeWebView ?: return
        val escaped = JSONObject.quote(jsonPayload)
        runOnUiThread {
            wv.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('$eventName', { detail: JSON.parse($escaped) }));",
                null
            )
        }
    }

    private fun hasGalleryAccess(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_IMAGES) == PackageManager.PERMISSION_GRANTED ||
                ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) == PackageManager.PERMISSION_GRANTED
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_IMAGES) == PackageManager.PERMISSION_GRANTED
        } else {
            ContextCompat.checkSelfPermission(this, Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
        }
    }

    inner class MooJotJsBridge {
        @JavascriptInterface
        fun isAndroidNative(): Boolean = true

        @JavascriptInterface
        fun setStatusBarLight(light: Boolean) {
            runOnUiThread {
                val controller = WindowCompat.getInsetsController(window, window.decorView)
                controller.isAppearanceLightStatusBars = light
                controller.isAppearanceLightNavigationBars = light
            }
        }

        /**
         * App lock (#79): keep the ledger out of the Recents thumbnail while the lock is on.
         * Android 13+ only; screenshots keep working (unlike FLAG_SECURE).
         */
        @JavascriptInterface
        fun setRecentsHidden(hidden: Boolean) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
            runOnUiThread { setRecentsScreenshotEnabled(!hidden) }
        }

        // ---- Home-screen widget (#81), see MooWidget.kt ----
        @JavascriptInterface
        fun updateWidget(snapshotJson: String) {
            MooWidget.save(this@MainActivity, snapshotJson)
        }

        /** The widget button that opened the app, once: "add", "scan" or "". */
        @JavascriptInterface
        fun takeWidgetAction(): String {
            val action = pendingWidgetAction ?: ""
            pendingWidgetAction = null
            return action
        }

        /** Asks the launcher to pin the widget. False below Android 8 or when the launcher cannot pin. */
        @JavascriptInterface
        fun requestPinWidget(): Boolean {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
            val manager = AppWidgetManager.getInstance(this@MainActivity)
            if (!manager.isRequestPinAppWidgetSupported) return false
            val provider = ComponentName(this@MainActivity, MooWidgetProvider::class.java)
            runOnUiThread { manager.requestPinAppWidget(provider, null, null) }
            return true
        }

        /** How many of this app's widgets are on the home screen. */
        @JavascriptInterface
        fun widgetCount(): Int {
            val manager = AppWidgetManager.getInstance(this@MainActivity)
            return manager.getAppWidgetIds(ComponentName(this@MainActivity, MooWidgetProvider::class.java)).size
        }

        // ---- Mascot setting, see MascotIcon.kt ----
        /**
         * Stores the mascot and redraws the widget with its image. The launcher icon is not
         * switched here: onStop does that, because changing the enabled alias of the running
         * task can close the app on some Android versions.
         */
        @JavascriptInterface
        fun setMascot(mascot: String) {
            MascotIcon.save(this@MainActivity, mascot)
            MooWidget.refresh(this@MainActivity)
        }

        // ---- Launch theme, see res/values-v31/themes.xml ----
        /**
         * Android 12+: give the next cold start's system splash the saved theme's hero
         * colour, so it hands over to app.html's static paint without a jump.
         * Activity.getSplashScreen() and SplashScreen.setSplashScreenTheme() are API 31,
         * so older versions keep the launcher theme.
         */
        @JavascriptInterface
        fun setLaunchTheme(theme: String) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
            val style = if (theme == "pink-white") R.style.Theme_moojot_Pink else R.style.Theme_moojot
            runOnUiThread { splashScreen?.setSplashScreenTheme(style) }
        }

        // ---- Optional Trajectonomics account, see PlatformAuth.kt ----
        @JavascriptInterface
        fun platformSignIn() {
            runOnUiThread { PlatformAuth.signIn(this@MainActivity) }
        }

        @JavascriptInterface
        fun platformSignOut() {
            runOnUiThread { PlatformAuth.signOut(this@MainActivity) }
        }

        /** `{ status, name?, picture?, error? }`; state lives here so a cold start is right. */
        @JavascriptInterface
        fun platformState(): String = PlatformAuth.stateJson(this@MainActivity)

        /** Opens `{base}{path}` in a Custom Tab. Only a path from the platform root is allowed. */
        @JavascriptInterface
        fun platformOpen(path: String) {
            runOnUiThread { PlatformAuth.openAccountPage(this@MainActivity, path) }
        }

        // ---- Google Play in-app update (flexible flow), see PlayUpdates.kt ----
        /** `{ state, versionCode?, progress? }`; "none" for any install that did not come from Play. */
        @JavascriptInterface
        fun updateState(): String = PlayUpdates.stateJson()

        /** Opens Play's consent dialog for the available update. The answer comes back to updateLauncher. */
        @JavascriptInterface
        fun startUpdate() {
            runOnUiThread { PlayUpdates.start(this@MainActivity, updateLauncher) }
        }

        /** Installs a downloaded update. Only the Restart card calls this. */
        @JavascriptInterface
        fun completeUpdate() {
            runOnUiThread { PlayUpdates.complete() }
        }

        // ---- Sync's keys in the Android Keystore, see SyncKeystore.kt. None of them throws. ----
        /** Seals the keystore blob and the recovery key ("" for none). True when both are kept. */
        @JavascriptInterface
        fun syncSaveKeys(blob: String, recoveryKey: String): Boolean = try {
            SyncKeystore.save(this@MainActivity, blob, recoveryKey)
        } catch (_: Throwable) {
            false
        }

        /** One JSON object: `{state}` for none, unreadable or error, or ok with blob and an optional recoveryKey. */
        @JavascriptInterface
        fun syncLoadKeys(): String = try {
            SyncKeystore.load(this@MainActivity)
        } catch (_: Throwable) {
            """{"state":"error"}"""
        }

        /** Removes the recovery key only. True when it is gone. */
        @JavascriptInterface
        fun syncForgetRecoveryKey(): Boolean = try {
            SyncKeystore.forgetRecovery(this@MainActivity)
        } catch (_: Throwable) {
            false
        }

        /** Removes both values and the alias. True when they are gone. */
        @JavascriptInterface
        fun syncClearKeys(): Boolean = try {
            SyncKeystore.clear(this@MainActivity)
        } catch (_: Throwable) {
            false
        }

        // ---- Daily reminder (#80), see DailyReminder.kt ----
        @JavascriptInterface
        fun hasNotificationPermission(): Boolean = DailyReminder.hasNotificationPermission(this@MainActivity)

        /** Android 13+ asks; older versions allow notifications already. Answers with moojot:notification-permission. */
        @JavascriptInterface
        fun requestNotificationPermission() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || DailyReminder.hasNotificationPermission(this@MainActivity)) {
                emitEvent("moojot:notification-permission", JSONObject().put("granted", true).toString())
                return
            }
            runOnUiThread {
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS)) { _ ->
                    val payload = JSONObject().put("granted", DailyReminder.hasNotificationPermission(this@MainActivity))
                    emitEvent("moojot:notification-permission", payload.toString())
                }
            }
        }

        @JavascriptInterface
        fun configureReminder(enabled: Boolean, hour: Int, minute: Int, title: String, body: String) {
            DailyReminder.configure(this@MainActivity, enabled, hour, minute, title, body)
        }

        @JavascriptInterface
        fun markJotted(localDate: String) {
            DailyReminder.markJotted(this@MainActivity, localDate)
        }

        /** The first text on the clipboard, or "" when there is none or it cannot be read (#1341). */
        @JavascriptInterface
        fun readClipboardText(): String {
            return try {
                val clip = getSystemService(ClipboardManager::class.java)?.primaryClip ?: return ""
                if (clip.itemCount == 0) return ""
                // Plain text only: coerceToText would open another app's content provider for a URI clip.
                clip.getItemAt(0).text?.toString() ?: ""
            } catch (e: Exception) {
                ""
            }
        }

        @JavascriptInterface
        fun hasGalleryPermission(): Boolean = hasGalleryAccess()

        @JavascriptInterface
        fun requestGalleryPermission() {
            val perms = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                arrayOf(
                    Manifest.permission.READ_MEDIA_IMAGES,
                    Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
                )
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                arrayOf(Manifest.permission.READ_MEDIA_IMAGES)
            } else {
                arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
            }
            runOnUiThread {
                requestPermissions(perms) { granted ->
                    val payload = JSONObject().apply {
                        put("granted", granted == true || hasGalleryAccess())
                    }
                    emitEvent("moojot:permission", payload.toString())
                }
            }
        }

        @JavascriptInterface
        fun scanBankSlips(keywordsJson: String, includeShared: Boolean, sinceSec: Long, skipIdsJson: String) {
            if (!hasGalleryAccess()) {
                val payload = JSONObject().apply { put("error", "PERMISSION_REQUIRED") }
                emitEvent("moojot:scan-error", payload.toString())
                return
            }
            val keywords = mutableListOf<String>()
            try {
                val arr = JSONArray(keywordsJson)
                for (i in 0 until arr.length()) {
                    keywords.add(arr.getString(i))
                }
            } catch (_: Throwable) {}
            val skipIds = mutableSetOf<String>()
            try {
                val arr = JSONArray(skipIdsJson)
                for (i in 0 until arr.length()) {
                    skipIds.add(arr.getString(i))
                }
            } catch (_: Throwable) {}

            ioExecutor.execute {
                // The scan also runs by itself on entry: a failure must not crash the app.
                try {
                    MooJotScanner.scanBankAlbums(
                        context = this@MainActivity,
                        albumKeywords = keywords,
                        includeSharedAlbum = includeShared,
                        skipIds = skipIds,
                        sinceSec = sinceSec,
                        batchSize = 8
                    ) { candidates, seenIds, done ->
                        val payload = JSONObject().apply {
                            put("candidates", candidates)
                            put("seenIds", seenIds)
                            put("done", done)
                        }
                        emitEvent("moojot:scan-batch", payload.toString())
                    }
                } catch (error: Throwable) {
                    val payload = JSONObject().apply { put("error", error.message ?: "SCAN_FAILED") }
                    emitEvent("moojot:scan-error", payload.toString())
                }
            }
        }

        @JavascriptInterface
        fun pickStatementPdf() {
            runOnUiThread {
                val pickIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    type = "application/pdf"
                    addCategory(Intent.CATEGORY_OPENABLE)
                }
                launchActivityForResult(pickIntent) { result ->
                    val uri = result?.data?.data ?: return@launchActivityForResult
                    ioExecutor.execute {
                        val pdfBase64 = readUriBase64(uri) ?: return@execute
                        val payload = JSONObject().apply {
                            put("mimeType", "application/pdf")
                            put("pdfBase64", pdfBase64)
                        }
                        emitEvent("moojot:shared-pdf", payload.toString())
                    }
                }
            }
        }

        @JavascriptInterface
        fun pickSlipPhoto(_unused: Boolean) {
            runOnUiThread {
                val pickIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    type = "image/*"
                    addCategory(Intent.CATEGORY_OPENABLE)
                }
                launchActivityForResult(pickIntent) { result ->
                    // The result contract calls back on cancel too (RESULT_CANCELED,
                    // usually no data), so tell the web side the picker is closed.
                    val uri = result?.data?.data
                    if (uri == null) {
                        emitEvent("moojot:pick-ended", JSONObject().toString())
                        return@launchActivityForResult
                    }
                    ioExecutor.execute {
                        val item = MooJotScanner.inspectSingleImage(
                            context = this@MainActivity,
                            uri = uri,
                            mediaStoreId = "pick_${System.currentTimeMillis()}",
                            albumName = "Picked",
                            dateAddedSec = System.currentTimeMillis() / 1000L,
                            mimeType = contentResolver.getType(uri) ?: "image/jpeg",
                            requireSlipQr = false
                        )
                        if (item != null) {
                            val arr = JSONArray().apply { put(item) }
                            emitEvent("moojot:scan-candidates", arr.toString())
                        } else {
                            emitEvent("moojot:pick-ended", JSONObject().toString())
                        }
                    }
                }
            }
        }

        @JavascriptInterface
        fun pickContact() {
            runOnUiThread {
                // ACTION_PICK gives a one-time read of the one contact chosen, so the app
                // needs no READ_CONTACTS permission (ADR 0013, ADR 0015). Phone.CONTENT_URI
                // also hands back the number and the contact's photo thumbnail.
                val pickIntent = Intent(
                    Intent.ACTION_PICK,
                    ContactsContract.CommonDataKinds.Phone.CONTENT_URI
                )
                // A phone without a contacts app has nothing to answer ACTION_PICK: close the
                // picker on the web side instead of letting the launch throw.
                try {
                    launchActivityForResult(pickIntent) { result ->
                        val uri = result?.data?.data
                        if (uri == null) {
                            emitEvent("moojot:contact-pick-ended", JSONObject().toString())
                            return@launchActivityForResult
                        }
                        try {
                            contentResolver.query(
                                uri,
                                arrayOf(
                                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME_PRIMARY,
                                    ContactsContract.CommonDataKinds.Phone.LOOKUP_KEY,
                                    ContactsContract.CommonDataKinds.Phone.NUMBER,
                                    ContactsContract.CommonDataKinds.Phone.PHOTO_THUMBNAIL_URI
                                ),
                                null,
                                null,
                                null
                            )?.use { cursor ->
                                if (!cursor.moveToFirst()) {
                                    emitEvent("moojot:contact-pick-ended", JSONObject().toString())
                                    return@use
                                }
                                val name = cursor.getString(0)?.trim().orEmpty()
                                if (name.isEmpty()) {
                                    emitEvent("moojot:contact-pick-ended", JSONObject().toString())
                                    return@use
                                }
                                val lookupKey = cursor.getString(1)?.trim().orEmpty()
                                val phone = cursor.getString(2)?.trim().orEmpty()
                                val thumbnail = cursor.getString(3)?.trim().orEmpty()
                                val emit = { photoPath: String ->
                                    val payload = JSONObject().apply {
                                        put("name", name)
                                        put("lookupKey", lookupKey)
                                        put("phone", phone)
                                        put("photoPath", photoPath)
                                    }
                                    emitEvent("moojot:contact-picked", payload.toString())
                                }
                                // The thumbnail may not be readable under the one-time
                                // grant: the Person then simply has no photo (ADR 0015).
                                if (thumbnail.isEmpty()) {
                                    emit("")
                                } else {
                                    ioExecutor.execute {
                                        val photoPath = try {
                                            savePhoto(Uri.parse(thumbnail), "person")
                                        } catch (_: Throwable) {
                                            null
                                        } ?: ""
                                        emit(photoPath)
                                    }
                                }
                            } ?: emitEvent("moojot:contact-pick-ended", JSONObject().toString())
                        } catch (_: Exception) {
                            emitEvent("moojot:contact-pick-ended", JSONObject().toString())
                        }
                    }
                } catch (_: Exception) {
                    emitEvent("moojot:contact-pick-ended", JSONObject().toString())
                }
            }
        }

        /** Picks one image for a Person's avatar or a debt's bill (ADR 0015). */
        @JavascriptInterface
        fun pickPhoto(purpose: String) {
            if (purpose != "person" && purpose != "debt") {
                emitEvent("moojot:photo-pick-ended", JSONObject().put("purpose", purpose).toString())
                return
            }
            runOnUiThread {
                val pickIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    type = "image/*"
                    addCategory(Intent.CATEGORY_OPENABLE)
                }
                try {
                    launchActivityForResult(pickIntent) { result ->
                        val uri = result?.data?.data
                        if (uri == null) {
                            emitEvent(
                                "moojot:photo-pick-ended",
                                JSONObject().put("purpose", purpose).toString()
                            )
                            return@launchActivityForResult
                        }
                        ioExecutor.execute {
                            val path = try {
                                savePhoto(uri, purpose)
                            } catch (_: Throwable) {
                                null
                            }
                            if (path == null) {
                                emitEvent(
                                    "moojot:photo-pick-ended",
                                    JSONObject().put("purpose", purpose).toString()
                                )
                            } else {
                                val payload = JSONObject().apply {
                                    put("purpose", purpose)
                                    put("path", path)
                                }
                                emitEvent("moojot:photo-picked", payload.toString())
                            }
                        }
                    }
                } catch (_: Exception) {
                    emitEvent(
                        "moojot:photo-pick-ended",
                        JSONObject().put("purpose", purpose).toString()
                    )
                }
            }
        }

        /** One stored photo as a JPEG data URL, or "" when the path is not one of ours. */
        @JavascriptInterface
        fun readPhotoDataUrl(path: String): String {
            if (!photoPathPattern.matches(path)) return ""
            return try {
                val file = File(filesDir, path)
                if (!file.isFile) return ""
                "data:image/jpeg;base64," + Base64.encodeToString(file.readBytes(), Base64.NO_WRAP)
            } catch (_: Throwable) {
                ""
            }
        }

        /**
         * Deletes photo files the database no longer points at, except a file from the last
         * day: a picked photo the person has not saved yet must survive (ADR 0015).
         */
        @JavascriptInterface
        fun prunePhotos(keepJson: String) {
            ioExecutor.execute {
                try {
                    val keep = mutableSetOf<String>()
                    val arr = JSONArray(keepJson)
                    for (i in 0 until arr.length()) {
                        val path = arr.optString(i, "")
                        if (path.isNotEmpty()) keep.add(path)
                    }
                    val dir = File(filesDir, "photos")
                    if (!dir.isDirectory) return@execute
                    val cutoff = System.currentTimeMillis() - 24L * 60L * 60L * 1000L
                    dir.listFiles()?.forEach { file ->
                        if (!file.isFile) return@forEach
                        if (file.lastModified() >= cutoff) return@forEach
                        if (keep.contains("photos/" + file.name)) return@forEach
                        file.delete()
                    }
                } catch (_: Throwable) {
                    // Pruning is housekeeping: a failure never reaches the web app.
                }
            }
        }

        @JavascriptInterface
        fun backfillExistingSlips(itemsJson: String) {
            if (!hasGalleryAccess()) return
            ioExecutor.execute {
                val out = JSONArray()
                try {
                    val arr = JSONArray(itemsJson)
                    for (i in 0 until arr.length()) {
                        val obj = arr.getJSONObject(i)
                        val mediaId = obj.optString("mediaStoreId", "")
                        val sha = obj.optString("contentSha256", "")
                        val needsThai = obj.optBoolean("needsThaiOcr", false)
                        if (mediaId.isNotBlank() && sha.isNotBlank()) {
                            val res = MooJotScanner.backfillSlipFromMediaId(
                                context = this@MainActivity,
                                mediaStoreId = mediaId,
                                sha256 = sha,
                                runLocalThaiOcr = needsThai
                            )
                            if (res != null) out.put(res)
                        }
                    }
                } catch (_: Throwable) {}
                emitEvent("moojot:backfill-done", out.toString())
            }
        }

        @JavascriptInterface
        fun readSlipImageDataUrl(relativePath: String): String? {
            if (relativePath.isBlank() || relativePath.contains("..")) return null
            return try {
                val file = File(filesDir, relativePath)
                if (!file.exists()) return null
                val bytes = file.readBytes()
                "data:image/jpeg;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
            } catch (_: Throwable) {
                null
            }
        }

        @JavascriptInterface
        fun shareTextFile(filename: String, mimeType: String, content: String): Boolean {
            return try {
                val exportDir = File(cacheDir, "exports").apply { mkdirs() }
                val file = File(exportDir, filename)
                file.writeText(content, Charsets.UTF_8)
                val uri = FileProvider.getUriForFile(
                    this@MainActivity,
                    "${applicationContext.packageName}.fileprovider",
                    file
                )
                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                    type = mimeType
                    putExtra(Intent.EXTRA_STREAM, uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                runOnUiThread {
                    startActivity(Intent.createChooser(shareIntent, "Export $filename"))
                }
                true
            } catch (_: Throwable) {
                false
            }
        }
    }
}
