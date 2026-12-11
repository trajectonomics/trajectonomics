package app.moojot.android

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import androidx.browser.customtabs.CustomTabsIntent
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.Executors
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * The optional Trajectonomics account, as the platform's OAuth 2 client `openjot`.
 *
 * Signing in opens the platform in a Custom Tab, never the app's WebView: Google blocks its
 * sign-in pages inside WebViews. The redirect (`com.trajectonomics.openjot:/oauth/callback`)
 * comes back to MainActivity, which hands it to [handleRedirect].
 *
 * Nothing about the ledger is sent. The account gives the app a name and a picture to show, an
 * in-app path to "Your data" and "Delete account" on the platform, and nothing else.
 *
 * The refresh token is the only thing kept: encrypted with an AES/GCM key in the Android
 * Keystore, with only its ciphertext and IV in SharedPreferences. The access token stays in
 * memory, and the profile (`sub`, `name`, `picture`, `updatedAt`) is plain preferences, because
 * it is what the app draws.
 */
object PlatformAuth {
    /** The window event the web page listens for; it re-reads [stateJson] when it fires. */
    const val EVENT = "openjot:platform-auth"

    private const val BASE = "https://platform.trajectonomics.com"
    private const val CLIENT_ID = "openjot"
    private const val REDIRECT_SCHEME = "com.trajectonomics.openjot"
    private const val REDIRECT_PATH = "/oauth/callback"
    private const val REDIRECT_URI = "$REDIRECT_SCHEME:$REDIRECT_PATH"
    private const val SCOPE = "openid profile offline_access"
    // The OAuth resource identifier the auth server checks; it is not a host, so it stays exactly this.
    private const val RESOURCE = "https://platform.trajectonomics.com/account"

    private const val PREFS = "openjot_platform_auth"
    private const val KEY_PENDING_STATE = "pending_state"
    private const val KEY_PENDING_VERIFIER = "pending_verifier"
    private const val KEY_PENDING_STARTED = "pending_started"
    private const val KEY_REFRESH_CIPHER = "refresh_cipher"
    private const val KEY_REFRESH_IV = "refresh_iv"
    private const val KEY_PROFILE = "profile"
    private const val KEY_SIGN_INS = "sign_ins"
    private const val KEY_EXPIRED = "expired"

    private const val KEYSTORE = "AndroidKeyStore"
    private const val KEY_ALIAS = "openjot_platform_auth"
    private const val GCM_IV_BYTES = 12

    private const val TIMEOUT_MS = 15_000
    private const val PROFILE_MAX_AGE_MS = 24L * 60L * 60L * 1000L
    /** The platform's authorize flow lasts ten minutes; a pending sign-in older than that is spent. */
    private const val PENDING_MAX_AGE_MS = 10L * 60L * 1000L
    private const val NAME_MAX_LENGTH = 60
    private const val TAG = "PlatformAuth"

    private val io = Executors.newSingleThreadExecutor()

    /**
     * The phone count's own thread: a stalled count must never hold a sign-out's revoke or the
     * next sign-in's exchange, which queue on [io].
     */
    private val countIo = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private val random = SecureRandom()

    /** MainActivity's dispatcher, set with the WebView and cleared with it. */
    @Volatile private var listener: (() -> Unit)? = null

    /** The access token lives only here: a process death signs the network half out. */
    @Volatile private var accessToken: String? = null

    /** The last failure, read once by the web page from [stateJson]; null when there was none. */
    @Volatile private var lastError: String? = null

    @Volatile private var exchanging = false
    @Volatile private var refreshing = false

    /**
     * True once [handleRedirect] has seen this attempt's callback. Android delivers the redirect
     * through `onNewIntent` before the activity resumes, so a resume with a pending state and no
     * redirect seen is a return from the browser that never finished the sign-in.
     */
    @Volatile private var redirectSeen = false

    /**
     * The token writes and a sign-out's clear take this lock, with the generation check
     * inside it: a refresh that finishes while the person signs out either stores first (and
     * the clear removes it) or sees the new generation and stores nothing.
     */
    private val tokenLock = Any()

    /**
     * Bumped by every sign-in and sign-out, so a network answer that lands after the person
     * signed out (or started another attempt) cannot put the old session back.
     */
    @Volatile private var generation = 0

    fun setListener(next: (() -> Unit)?) {
        listener = next
    }

    /** `{ "status", "phase"?, "name"?, "picture"?, "signIns"?, "error"? }`, the one shape the web page parses. */
    fun stateJson(context: Context): String {
        val status = status(context)
        val json = JSONObject().put("status", status)
        if (status == "signing-in") {
            // The page says "still in the browser" or "finishing" from this, never from a guess.
            json.put("phase", if (exchanging) "exchanging" else "browser")
        }
        lastError?.let { json.put("error", it) }
        if (status == "signed-in") {
            val profile = profile(context)
            val name = profile?.optString("name").orEmpty()
            if (name.isNotBlank()) json.put("name", name)
            val picture = profile?.optString("picture").orEmpty()
            if (picture.isNotBlank()) json.put("picture", picture)
            val signIns = prefs(context).getInt(KEY_SIGN_INS, 0)
            if (signIns >= 1) json.put("signIns", signIns)
        }
        return json.toString()
    }

    // --------------------------------------------------------------- sign in ---

    /** Saves the PKCE verifier and state, then opens the platform's authorize page. */
    fun signIn(activity: Activity) {
        lastError = null
        exchanging = false
        redirectSeen = false
        generation += 1
        val verifier = base64Url(randomBytes(32))
        val state = base64Url(randomBytes(16))
        // commit(), not apply(): a redirect can arrive at any moment, and a process death
        // before the write lands would lose the state the redirect is checked against.
        prefs(activity).edit()
            .putString(KEY_PENDING_STATE, state)
            .putString(KEY_PENDING_VERIFIER, verifier)
            .putLong(KEY_PENDING_STARTED, System.currentTimeMillis())
            .putBoolean(KEY_EXPIRED, false)
            .commit()
        notifyChanged()
        val url = Uri.parse("$BASE/api/auth/oauth2/authorize").buildUpon()
            .appendQueryParameter("client_id", CLIENT_ID)
            .appendQueryParameter("response_type", "code")
            .appendQueryParameter("redirect_uri", REDIRECT_URI)
            .appendQueryParameter("scope", SCOPE)
            .appendQueryParameter("resource", RESOURCE)
            .appendQueryParameter("code_challenge", codeChallenge(verifier))
            .appendQueryParameter("code_challenge_method", "S256")
            .appendQueryParameter("state", state)
            .build()
        openInBrowser(activity, url)
    }

    /**
     * Signs out: clears the session, and the pending state too, so the Cancel button during
     * signing-in lands back on signed-out. The revoke call is best effort and happens after
     * the local state is already gone, so it works the same with no network.
     */
    fun signOut(context: Context) {
        val app = context.applicationContext
        lastError = null
        exchanging = false
        generation += 1
        val token = synchronized(tokenLock) {
            val stored = storedRefreshToken(app)
            prefs(app).edit()
                .remove(KEY_PENDING_STATE)
                .remove(KEY_PENDING_VERIFIER)
                .remove(KEY_PENDING_STARTED)
                .commit()
            clearSession(app, expired = false)
            stored
        }
        notifyChanged()
        if (token != null) {
            io.execute { revoke(token) }
        }
    }

    /** Opens `{base}{path}` in a Custom Tab; only a path from the platform root is allowed. */
    fun openAccountPage(activity: Activity, path: String) {
        if (!path.startsWith("/")) return
        openInBrowser(activity, Uri.parse(BASE + path))
    }

    // ------------------------------------------------------------- redirect ---

    /**
     * Handles the OAuth redirect. Returns true when [uri] belongs to the sign-in, so the
     * activity knows it was consumed. Safe to call from onCreate and onNewIntent.
     */
    fun handleRedirect(activity: Activity, uri: Uri?): Boolean {
        if (uri == null) return false
        if (!REDIRECT_SCHEME.equals(uri.scheme, ignoreCase = true)) return false
        if (uri.path != REDIRECT_PATH) return false
        // The hand-back arrived: the resume that follows must not read it as a cancel, even
        // when the checks below refuse the state or the code.
        redirectSeen = true

        val preferences = prefs(activity)
        val expectedState = preferences.getString(KEY_PENDING_STATE, null)
        val verifier = preferences.getString(KEY_PENDING_VERIFIER, null)
        // Whatever happens next, this attempt cannot be replayed.
        preferences.edit()
            .remove(KEY_PENDING_STATE)
            .remove(KEY_PENDING_VERIFIER)
            .remove(KEY_PENDING_STARTED)
            .commit()

        val state = uri.getQueryParameter("state")
        if (expectedState == null || verifier == null || state == null || state != expectedState) {
            lastError = "state"
            notifyChanged()
            return true
        }

        val error = uri.getQueryParameter("error")
        if (error != null) {
            lastError = if (error == "access_denied") "cancelled" else "server"
            notifyChanged()
            return true
        }

        val code = uri.getQueryParameter("code")
        if (code.isNullOrBlank()) {
            lastError = "server"
            notifyChanged()
            return true
        }

        val app = activity.applicationContext
        val attempt = generation
        exchanging = true
        notifyChanged()
        io.execute {
            var outcome: TokenOutcome = TokenOutcome.Server
            try {
                outcome = exchangeCode(code, verifier)
            } catch (_: Throwable) {
                // An unexpected failure ends the attempt signed out with an error, never still signing in.
            } finally {
                main.post { finishSignIn(app, attempt, outcome) }
            }
        }
        return true
    }

    /**
     * Settles a sign-in the person left without finishing: coming back to the app with a pending
     * state, no exchange running and no redirect seen means the browser tab was closed or backed
     * out of. The attempt is dropped as "cancelled" (and its late redirect, if one ever arrives,
     * is rejected as "state"), so the page shows the quiet "wasn't finished" line at once instead
     * of waiting out [PENDING_MAX_AGE_MS] behind "finish in the browser".
     *
     * A real hand-back is never mistaken for a cancel: Android calls `onNewIntent` before
     * `onResume`, so [handleRedirect] sets [redirectSeen] first. A process that died in the
     * browser is started by the redirect intent in `onCreate`, which does the same before the
     * first resume.
     */
    fun onResumed(context: Context) {
        if (exchanging || redirectSeen) return
        val preferences = prefs(context)
        if (preferences.getString(KEY_PENDING_STATE, null) == null) return
        preferences.edit()
            .remove(KEY_PENDING_STATE)
            .remove(KEY_PENDING_VERIFIER)
            .remove(KEY_PENDING_STARTED)
            .commit()
        lastError = "cancelled"
        generation += 1
        notifyChanged()
    }

    /** Ends a token exchange on the main thread; [exchanging] resets here or in the sign-in that replaced it. */
    private fun finishSignIn(app: Context, attempt: Int, outcome: TokenOutcome) {
        if (generation != attempt) {
            // Signed out (or a new attempt started) while this one was in the air.
            notifyChanged()
            return
        }
        exchanging = false
        when (outcome) {
            is TokenOutcome.Success -> {
                val stored = storeSession(
                    app,
                    outcome.accessToken,
                    outcome.refreshToken,
                    outcome.profile,
                )
                // storeSession sets "server" when the token could not be kept. Clearing the
                // error regardless is what turned a Keystore failure into a silent signed-out
                // screen: the page had no error to show, so the sign-in simply looked lost.
                if (stored) lastError = null
                // The sign-in is finished here; the count follows on its own.
                if (stored) countSignIns(app, outcome.accessToken, attempt)
            }
            is TokenOutcome.Network -> lastError = "network"
            is TokenOutcome.Expired, is TokenOutcome.Server -> lastError = "server"
        }
        notifyChanged()
    }

    // -------------------------------------------------------------- refresh ---

    /**
     * On coming to the foreground, refreshes a profile older than a day. An invalid_grant
     * (the platform's 90-day grant limit) ends the session as "expired"; a network failure
     * keeps the last profile and changes nothing. Safe to call on every resume.
     */
    fun refreshIfStale(context: Context) {
        val app = context.applicationContext
        if (refreshing || exchanging) return
        if (status(app) != "signed-in") return
        val profile = profile(app) ?: return
        val updatedAt = profile.optLong("updatedAt", 0L)
        if (System.currentTimeMillis() - updatedAt < PROFILE_MAX_AGE_MS) return
        val token = storedRefreshToken(app) ?: return
        refreshing = true
        val attempt = generation
        io.execute {
            val outcome = refreshSession(app, token, attempt)
            main.post {
                refreshing = false
                if (generation != attempt) {
                    notifyChanged()
                    return@post
                }
                when (outcome) {
                    is RefreshOutcome.Updated -> {
                        if (outcome.profile != null) {
                            writeProfile(app, outcome.profile)
                        }
                        lastError = null
                        outcome.accessToken?.let { countSignIns(app, it, attempt) }
                    }
                    is RefreshOutcome.Expired -> {
                        clearSession(app, expired = true)
                        lastError = null
                    }
                    // Network or a server hiccup: keep the last profile and change nothing.
                    is RefreshOutcome.Kept -> Unit
                }
                notifyChanged()
            }
        }
    }

    // --------------------------------------------------------------- status ---

    private fun status(context: Context): String {
        if (exchanging) return "signing-in"
        val preferences = prefs(context)
        if (preferences.getString(KEY_PENDING_STATE, null) != null) {
            val started = preferences.getLong(KEY_PENDING_STARTED, 0L)
            if (System.currentTimeMillis() - started < PENDING_MAX_AGE_MS) return "signing-in"
            // The browser never came back to the app: the attempt is spent, and the person starts again.
            preferences.edit()
                .remove(KEY_PENDING_STATE)
                .remove(KEY_PENDING_VERIFIER)
                .remove(KEY_PENDING_STARTED)
                .commit()
            lastError = "expired"
        }
        if (storedRefreshToken(context) != null) return "signed-in"
        if (preferences.getBoolean(KEY_EXPIRED, false)) return "expired"
        return "signed-out"
    }

    private fun notifyChanged() {
        val next = listener ?: return
        main.post { next() }
    }

    // -------------------------------------------------------------- browser ---

    private fun openInBrowser(activity: Activity, uri: Uri) {
        try {
            CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(activity, uri)
        } catch (_: Throwable) {
            // No Custom Tabs browser, or none that accepts the URI: try a plain browser tab.
            try {
                activity.startActivity(Intent(Intent.ACTION_VIEW, uri))
            } catch (_: Throwable) {
                // No browser at all: the page keeps its state and the person can try again.
            }
        }
    }

    // --------------------------------------------------------------- tokens ---

    private sealed class TokenOutcome {
        class Success(
            val accessToken: String,
            val refreshToken: String,
            val profile: JSONObject,
        ) : TokenOutcome()
        object Network : TokenOutcome()
        object Expired : TokenOutcome()
        object Server : TokenOutcome()
    }

    private sealed class RefreshOutcome {
        /**
         * The rotated token is already stored; a null profile means keep the last one. The access
         * token is null when the network failed, so the count is not tried on a dead network.
         */
        class Updated(val profile: JSONObject?, val accessToken: String?) : RefreshOutcome()
        object Expired : RefreshOutcome()
        object Kept : RefreshOutcome()
    }

    private fun exchangeCode(code: String, verifier: String): TokenOutcome {
        val response = try {
            postForm(
                "$BASE/api/auth/oauth2/token",
                linkedMapOf(
                    "grant_type" to "authorization_code",
                    "code" to code,
                    "redirect_uri" to REDIRECT_URI,
                    "client_id" to CLIENT_ID,
                    "code_verifier" to verifier,
                    "resource" to RESOURCE,
                ),
            )
        } catch (_: IOException) {
            return TokenOutcome.Network
        }
        val json = parseJson(response.body)
        if (response.status !in 200..299) {
            return if (json?.optString("error") == "invalid_grant") {
                TokenOutcome.Expired
            } else {
                TokenOutcome.Server
            }
        }
        val access = json?.optString("access_token").orEmpty()
        val refresh = json?.optString("refresh_token").orEmpty()
        if (access.isBlank() || refresh.isBlank()) return TokenOutcome.Server
        val profile = try {
            fetchProfile(access)
        } catch (_: IOException) {
            return TokenOutcome.Network
        } ?: return TokenOutcome.Server
        return TokenOutcome.Success(access, refresh, profile)
    }

    private fun refreshSession(context: Context, refreshToken: String, attempt: Int): RefreshOutcome {
        val response = try {
            postForm(
                "$BASE/api/auth/oauth2/token",
                linkedMapOf(
                    "grant_type" to "refresh_token",
                    "refresh_token" to refreshToken,
                    "client_id" to CLIENT_ID,
                    "resource" to RESOURCE,
                ),
            )
        } catch (_: IOException) {
            return RefreshOutcome.Kept
        }
        val json = parseJson(response.body)
        if (response.status !in 200..299) {
            return if (json?.optString("error") == "invalid_grant") {
                RefreshOutcome.Expired
            } else {
                RefreshOutcome.Kept
            }
        }
        val access = json?.optString("access_token").orEmpty()
        val rotated = json?.optString("refresh_token").orEmpty()
        if (access.isBlank() || rotated.isBlank()) return RefreshOutcome.Kept
        // Store the rotated token before anything else: the old one is spent from here on.
        synchronized(tokenLock) {
            if (generation != attempt) return RefreshOutcome.Kept
            if (!writeRefreshToken(context, rotated)) return RefreshOutcome.Kept
            accessToken = access
        }
        val profile = try {
            fetchProfile(access)
        } catch (_: IOException) {
            return RefreshOutcome.Updated(null, null)
        }
        return RefreshOutcome.Updated(profile, access)
    }

    /** Reads the profile. Throws IOException when the network fails, null when the server refuses. */
    private fun fetchProfile(accessToken: String): JSONObject? {
        val connection = (URL("$BASE/api/auth/oauth2/userinfo").openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = TIMEOUT_MS
            readTimeout = TIMEOUT_MS
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Accept", "application/json")
        }
        try {
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val body = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            if (status !in 200..299) return null
            return parseJson(body)?.let { profileJson(it) }
        } finally {
            connection.disconnect()
        }
    }

    /**
     * How many phones the account is signed in on through OpenJot, for the Account page's
     * "other phones" banner. Fails quietly: no network, a token the platform refuses and an
     * answer the app cannot read all mean the count is unknown (null); the last stored count
     * stays, and a phone that never read one shows no banner.
     */
    private fun fetchSignIns(accessToken: String): Int? {
        return try {
            val connection = (URL("$BASE/api/auth/account/sign-ins").openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = TIMEOUT_MS
                readTimeout = TIMEOUT_MS
                setRequestProperty("Authorization", "Bearer $accessToken")
                setRequestProperty("Accept", "application/json")
            }
            try {
                val status = connection.responseCode
                val stream = if (status in 200..299) connection.inputStream else connection.errorStream
                val body = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
                val count = if (status in 200..299) parseJson(body)?.opt("liveSignIns") else null
                if (count is Int && count >= 0) count else null
            } finally {
                connection.disconnect()
            }
        } catch (_: Throwable) {
            null
        }
    }

    /**
     * `sub`, a trimmed name capped at 60 characters, an `https` picture, and the moment it was
     * read. A missing or malformed field is simply left out.
     */
    private fun profileJson(info: JSONObject): JSONObject {
        val name = capText(info.optString("name"), NAME_MAX_LENGTH)
        val rawPicture = info.optString("picture").trim()
        val picture = if (rawPicture.startsWith("https://", ignoreCase = true)) rawPicture else ""
        return JSONObject()
            .put("sub", info.optString("sub"))
            .put("name", name)
            .put("picture", picture)
            .put("updatedAt", System.currentTimeMillis())
    }

    private fun revoke(refreshToken: String) {
        try {
            postForm(
                "$BASE/api/auth/oauth2/revoke",
                linkedMapOf(
                    "token" to refreshToken,
                    "token_type_hint" to "refresh_token",
                    "client_id" to CLIENT_ID,
                ),
            )
        } catch (_: Throwable) {
            // Best effort: a token that could not be revoked still expires on its own.
        }
    }

    private class HttpResult(val status: Int, val body: String)

    private fun postForm(url: String, fields: Map<String, String>): HttpResult {
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = TIMEOUT_MS
            readTimeout = TIMEOUT_MS
            doOutput = true
            setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
            setRequestProperty("Accept", "application/json")
        }
        try {
            val body = fields.entries.joinToString("&") { (key, value) ->
                "${URLEncoder.encode(key, "UTF-8")}=${URLEncoder.encode(value, "UTF-8")}"
            }
            connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            return HttpResult(status, text)
        } finally {
            connection.disconnect()
        }
    }

    private fun parseJson(body: String?): JSONObject? {
        if (body.isNullOrBlank()) return null
        return try {
            JSONObject(body)
        } catch (_: Throwable) {
            null
        }
    }

    // -------------------------------------------------------------- storage ---

    private fun prefs(context: Context): SharedPreferences =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun profile(context: Context): JSONObject? =
        prefs(context).getString(KEY_PROFILE, null)?.let { parseJson(it) }

    /** Stores the token and profile; false (and signed out) when the token cannot be kept. */
    private fun storeSession(
        context: Context,
        access: String,
        refresh: String,
        profile: JSONObject,
    ): Boolean {
        if (!writeRefreshToken(context, refresh)) {
            // Without a stored token the session would not survive: keep the state signed out.
            clearSession(context, expired = false)
            lastError = "server"
            return false
        }
        accessToken = access
        writeProfile(context, profile)
        prefs(context).edit().putBoolean(KEY_EXPIRED, false).commit()
        return true
    }

    private fun writeProfile(context: Context, profile: JSONObject) {
        prefs(context).edit().putString(KEY_PROFILE, profile.toString()).commit()
    }

    /**
     * Reads the count after a sign-in or refresh has already been applied, so neither waits on it.
     * The answer is written only while the same attempt is still signed in; a null keeps the last
     * count. A 0 is stored as a real answer, and [stateJson] leaves it out like a missing one.
     */
    private fun countSignIns(context: Context, access: String, attempt: Int) {
        countIo.execute {
            val count = fetchSignIns(access) ?: return@execute
            main.post {
                if (generation != attempt || status(context) != "signed-in") return@post
                writeSignIns(context, count)
                notifyChanged()
            }
        }
    }

    private fun writeSignIns(context: Context, count: Int) {
        prefs(context).edit().putInt(KEY_SIGN_INS, count).commit()
    }

    /**
     * Encrypts and stores the refresh token, and only after the ciphertext reads back as the same
     * token. A Keystore key that has gone bad can encrypt into a ciphertext that never decrypts
     * again, which looks exactly like a person who is signed out: the key is dropped and the token
     * is sealed once more with a fresh one, and a second failure signs out with the "server" error
     * the page can show. The token is never stored unencrypted.
     */
    private fun writeRefreshToken(context: Context, refresh: String): Boolean {
        var sealed = sealRefreshToken(refresh)
        if (sealed == null) {
            Log.w(TAG, "refresh token seal failed, retrying with a fresh key")
            resetKey()
            sealed = sealRefreshToken(refresh)
        }
        if (sealed == null) return false
        prefs(context).edit()
            // sealed is (iv, ciphertext): the order is the one storedRefreshToken reads back.
            // Until this was fixed they were stored swapped, so the ciphertext was used as the
            // IV and no token ever decrypted: every sign-in ended signed out.
            .putString(KEY_REFRESH_CIPHER, sealed.second)
            .putString(KEY_REFRESH_IV, sealed.first)
            .commit()
        return true
    }

    /** Encrypts the token and decrypts the ciphertext straight back; null when either step fails. */
    private fun sealRefreshToken(refresh: String): Pair<String, String>? {
        val sealed = encrypt(refresh) ?: return null
        // decrypt throws on a passing Keystore fault (see existingKey): here that is only a
        // seal that did not round trip, so writeRefreshToken retries it with a fresh key.
        val opened = try {
            decrypt(sealed.second, sealed.first)
        } catch (_: Throwable) {
            null
        }
        if (opened != refresh) {
            Log.w(TAG, "refresh token round trip failed")
            return null
        }
        return sealed
    }

    private fun storedRefreshToken(context: Context): String? {
        val preferences = prefs(context)
        val cipherText = preferences.getString(KEY_REFRESH_CIPHER, null) ?: return null
        val iv = preferences.getString(KEY_REFRESH_IV, null) ?: return null
        val token = try {
            decrypt(cipherText, iv)
        } catch (t: Throwable) {
            // A passing Keystore fault, not a lost key: keep the ciphertext and the profile,
            // and answer signed-out for this read only. The next read, once the fault has
            // passed, finds the same session again, instead of the person having been
            // signed out for good over a fault that lasted a moment.
            Log.w(TAG, "stored refresh token kept: the Keystore faulted: ${t.javaClass.name}: ${t.message}")
            return null
        }
        if (token.isNullOrBlank()) {
            // A ciphertext from another phone (a restored backup) can never decrypt here:
            // it means signed out, so drop what is left of it.
            Log.w(TAG, "stored refresh token dropped: it does not decrypt with this key")
            clearSession(context, expired = false)
            return null
        }
        return token
    }

    private fun clearSession(context: Context, expired: Boolean) {
        prefs(context).edit()
            .remove(KEY_REFRESH_CIPHER)
            .remove(KEY_REFRESH_IV)
            .remove(KEY_PROFILE)
            .remove(KEY_SIGN_INS)
            .putBoolean(KEY_EXPIRED, expired)
            .commit()
        accessToken = null
    }

    // ------------------------------------------------------------ keystore ---

    /**
     * The key in the Keystore, or null when its alias is gone. It is never made here, so
     * reading a stored token back through it cannot mint a replacement key over that token.
     *
     * `getKey`, not `getEntry`: from Android 12, `getEntry` answers null for any Keystore failure,
     * so a passing fault would read as a lost key — minting a fresh key on the sealing path and
     * dropping the session on the reading path, because the old ciphertext cannot open under the
     * new key. `getKey` answers null only when the key is not found and throws otherwise, which
     * [storedRefreshToken] reports as a kept session and [encrypt] as a seal that did not land.
     * Before Android 12 a failed daemon call can still look like a missing key. `getKey` also
     * reports an invalidated key as `UnrecoverableKeyException`; this key needs no user
     * authentication, so that comes through as a fault here, and a fresh sign-in (which seals
     * through [secretKey], and [resetKey] when that fails) is the way back.
     */
    @Synchronized
    private fun existingKey(): SecretKey? {
        val store = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        return store.getKey(KEY_ALIAS, null) as? SecretKey
    }

    /** The key sealed tokens are written with: [existingKey] when its alias is there, made otherwise. */
    @Synchronized
    private fun secretKey(): SecretKey {
        existingKey()?.let { return it }
        return try {
            val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
            generator.init(
                KeyGenParameterSpec.Builder(
                    KEY_ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
                )
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build(),
            )
            generator.generateKey()
        } catch (t: Throwable) {
            // Logged here as well: encrypt only reports the failure it causes,
            // not that the key itself could not be made.
            Log.w(TAG, "keystore key generation failed: ${t.javaClass.name}: ${t.message}")
            throw t
        }
    }

    /**
     * Drops the Keystore key, so the next [secretKey] makes a fresh one. Used once when a token
     * cannot be sealed or read back, which is what a key damaged by a restore or a system update
     * looks like.
     */
    @Synchronized
    private fun resetKey() {
        try {
            KeyStore.getInstance(KEYSTORE).apply { load(null) }.deleteEntry(KEY_ALIAS)
            Log.w(TAG, "keystore key reset")
        } catch (t: Throwable) {
            Log.w(TAG, "keystore key reset failed: ${t.javaClass.name}: ${t.message}")
        }
    }

    /** `iv` to `ciphertext`, both base64. Null when the keystore cannot encrypt. */
    private fun encrypt(text: String): Pair<String, String>? {
        return try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, secretKey())
            val encrypted = cipher.doFinal(text.toByteArray(Charsets.UTF_8))
            Pair(base64(cipher.iv), base64(encrypted))
        } catch (t: Throwable) {
            // The event only: never the text, which is the refresh token itself.
            Log.w(TAG, "encrypt failed: ${t.javaClass.name}: ${t.message}")
            null
        }
    }

    /**
     * The plaintext of one stored token, opened with [existingKey] and never a made key: a
     * ciphertext whose key is gone cannot open under a fresh one either. Null when it can
     * never open under this key — the alias is gone, the stored value is not base64, or the
     * tag says it was sealed with another key. Any other failure throws, so
     * [storedRefreshToken] keeps the session through a passing fault.
     */
    private fun decrypt(cipherText: String, iv: String): String? {
        val ivBytes = try {
            Base64.decode(iv, Base64.NO_WRAP)
        } catch (_: IllegalArgumentException) {
            return null
        }
        // GCM's IV is 12 bytes. Any other length is a damaged value, not a fault.
        if (ivBytes.size != GCM_IV_BYTES) return null
        val key = existingKey() ?: return null
        return try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(
                Cipher.DECRYPT_MODE,
                key,
                GCMParameterSpec(128, ivBytes),
            )
            String(
                cipher.doFinal(Base64.decode(cipherText, Base64.NO_WRAP)),
                Charsets.UTF_8,
            )
        } catch (_: AEADBadTagException) {
            Log.w(TAG, "decrypt failed: the ciphertext does not open under this key")
            null
        } catch (_: KeyPermanentlyInvalidatedException) {
            Log.w(TAG, "decrypt failed: the key was permanently invalidated")
            null
        } catch (_: IllegalArgumentException) {
            // Not base64: a stored value that is damaged, not a fault.
            Log.w(TAG, "decrypt failed: the stored value is malformed")
            null
        }
    }

    // ----------------------------------------------------------------- pcke ---

    private fun randomBytes(size: Int): ByteArray {
        val bytes = ByteArray(size)
        random.nextBytes(bytes)
        return bytes
    }

    /** Base64url without padding, as PKCE and the state parameter require. */
    private fun base64Url(bytes: ByteArray): String =
        Base64.encodeToString(bytes, Base64.NO_WRAP or Base64.URL_SAFE or Base64.NO_PADDING)

    private fun base64(bytes: ByteArray): String =
        Base64.encodeToString(bytes, Base64.NO_WRAP)

    private fun codeChallenge(verifier: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
        return base64Url(digest.digest(verifier.toByteArray(Charsets.US_ASCII)))
    }

    /** Trimmed, inner whitespace collapsed, and capped without splitting an emoji in two. */
    private fun capText(raw: String, max: Int): String {
        val text = raw.trim().replace(Regex("\\s+"), " ")
        if (text.length <= max) return text
        var cut = text.substring(0, max)
        if (cut.isNotEmpty() && cut.last().isHighSurrogate()) cut = cut.dropLast(1)
        return cut.trim()
    }
}
