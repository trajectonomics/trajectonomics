package app.moojot.android

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Sync's two secrets on this phone: the keystore blob and, until the person confirms it, the
 * recovery key. Each is sealed with an AES/GCM key that lives in the Android Keystore and cannot
 * leave it. SharedPreferences keeps only `base64(iv):base64(ciphertext)` for each, so a copied
 * preferences file holds nothing readable. The key needs no user authentication, because the
 * background sync timers must read it. See docs/sync-screens.md, section 9.
 *
 * Nothing here logs a value. A failure is logged by its exception's class.
 */
object SyncKeystore {
    private const val KEYSTORE = "AndroidKeyStore"
    private const val KEY_ALIAS = "openjot_sync"
    private const val PREFS = "openjot_sync"
    /** The sealed keystore blob. */
    private const val KEY_BLOB = "blob"
    /** The sealed recovery key, kept until the person confirms it. */
    private const val KEY_RECOVERY = "recovery"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val TAG_BITS = 128
    private const val GCM_IV_BYTES = 12
    private const val SEPARATOR = ":"
    private const val TAG = "SyncKeystore"

    /** Both values sealed, the recovery one only when there is one. */
    private class SealedKeys(val blob: String, val recovery: String?)

    /**
     * Seals [blob] and [recoveryKey] ("" for none) and keeps them only when each reads back as the
     * text it came from. Both are written in one commit, or neither is. True when the commit lands.
     *
     * Its retry deletes the key, so it assumes no stored value is worth keeping: it runs only when
     * Sync is turned on or this phone is added, and a failed save turns Sync off. A caller that
     * saves while Sync is on must not reuse it as it is.
     */
    @Synchronized
    fun save(context: Context, blob: String, recoveryKey: String): Boolean {
        // parseSyncKeys reads an empty blob as an error, so an empty blob is never kept.
        if (blob.isEmpty()) return false
        var sealed = sealBoth(blob, recoveryKey)
        if (sealed == null) {
            // A damaged key looks like this (a restore, a system update): drop it, seal once more.
            Log.w(TAG, "sealing failed, retrying with a fresh key")
            deleteAlias()
            sealed = sealBoth(blob, recoveryKey)
        }
        if (sealed == null) {
            Log.w(TAG, "save refused: the values did not seal")
            return false
        }
        return try {
            val editor = prefs(context).edit().putString(KEY_BLOB, sealed.blob)
            val recovery = sealed.recovery
            if (recovery != null) {
                editor.putString(KEY_RECOVERY, recovery)
            } else {
                editor.remove(KEY_RECOVERY)
            }
            editor.commit()
        } catch (t: Throwable) {
            Log.w(TAG, "save failed: ${t.javaClass.name}")
            false
        }
    }

    /**
     * One JSON object, never making a key: `none` when no blob is stored, `unreadable` when the
     * blob cannot be opened, `error` for anything else, or `ok` with the blob and, when it opens,
     * the recovery key.
     */
    @Synchronized
    fun load(context: Context): String = try {
        readKeys(context)
    } catch (t: Throwable) {
        Log.w(TAG, "load failed: ${t.javaClass.name}")
        state("error")
    }

    /** Removes the recovery key only. True when it is gone. */
    @Synchronized
    fun forgetRecovery(context: Context): Boolean = try {
        prefs(context).edit().remove(KEY_RECOVERY).commit()
    } catch (t: Throwable) {
        Log.w(TAG, "forget recovery key failed: ${t.javaClass.name}")
        false
    }

    /** Removes both values, then the key. True when the values are gone. */
    @Synchronized
    fun clear(context: Context): Boolean = try {
        val removed = prefs(context).edit().remove(KEY_BLOB).remove(KEY_RECOVERY).commit()
        // The key goes only after the values are gone: if the commit fails, they stay readable.
        if (removed) deleteAlias()
        removed
    } catch (t: Throwable) {
        Log.w(TAG, "clear failed: ${t.javaClass.name}")
        false
    }

    private fun readKeys(context: Context): String {
        val preferences = prefs(context)
        val sealedBlob = preferences.getString(KEY_BLOB, null) ?: return state("none")
        val blob = openValue(sealedBlob) ?: return state("unreadable")
        val json = JSONObject().put("state", "ok").put("blob", blob)
        // The recovery key is left out when there is none, or when only it does not open.
        val sealedRecovery = preferences.getString(KEY_RECOVERY, null)
        if (sealedRecovery != null) {
            val recovery = try {
                openValue(sealedRecovery)
            } catch (t: Throwable) {
                Log.w(TAG, "recovery key did not open: ${t.javaClass.name}")
                null
            }
            if (recovery != null) json.put("recoveryKey", recovery)
        }
        return json.toString()
    }

    /** The blob and the recovery key, each sealed and read back. Null when either one fails. */
    private fun sealBoth(blob: String, recoveryKey: String): SealedKeys? {
        // One key for both values, so a key made between the two can never split them.
        val key = try {
            keyForSealing()
        } catch (t: Throwable) {
            Log.w(TAG, "no key to seal with: ${t.javaClass.name}")
            return null
        }
        val sealedBlob = seal(blob, key) ?: return null
        if (recoveryKey.isEmpty()) return SealedKeys(sealedBlob, null)
        val sealedRecovery = seal(recoveryKey, key) ?: return null
        return SealedKeys(sealedBlob, sealedRecovery)
    }

    /** `iv:cipher` for [text], kept only when it opens to [text] again. Null when it does not. */
    private fun seal(text: String, key: SecretKey): String? = try {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key)
        val iv = cipher.iv
        val encrypted = cipher.doFinal(text.toByteArray(Charsets.UTF_8))
        val sealed = encode(iv) + SEPARATOR + encode(encrypted)
        if (openValue(sealed) == text) sealed else null
    } catch (t: Throwable) {
        // The event only: never the text, which is one of the secrets.
        Log.w(TAG, "seal failed: ${t.javaClass.name}")
        null
    }

    /**
     * The plaintext of one stored `iv:cipher` value. Null when it is unreadable: it is not that
     * shape, its key is gone, or the Keystore rejects it for good. Any other failure throws.
     */
    private fun openValue(stored: String): String? {
        val parts = stored.split(SEPARATOR)
        if (parts.size != 2 || parts[0].isEmpty() || parts[1].isEmpty()) return null
        val iv = decode(parts[0]) ?: return null
        val encrypted = decode(parts[1]) ?: return null
        // GCM's IV is 12 bytes. Any other length is a damaged value, not a fault.
        if (iv.size != GCM_IV_BYTES) return null
        val key = existingKey() ?: return null
        return try {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
            String(cipher.doFinal(encrypted), Charsets.UTF_8)
        } catch (_: AEADBadTagException) {
            null
        } catch (_: KeyPermanentlyInvalidatedException) {
            null
        }
    }

    /**
     * The key the values are sealed with. Null when its alias is gone. It is never made here.
     *
     * `getKey`, not `getEntry`: from Android 12, `getEntry` answers null for any Keystore failure,
     * so a passing fault would read as a lost key and boot would drop the sync state. `getKey`
     * answers null only when the key is not found and throws otherwise, which `load` reports as
     * `error`. Before Android 12 a failed daemon call can still look like a missing key. `getKey`
     * also reports an invalidated key as `UnrecoverableKeyException` (so `error`, not `unreadable`);
     * this key needs no user authentication, so it is not invalidated in practice.
     */
    private fun existingKey(): SecretKey? {
        val store = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        return store.getKey(KEY_ALIAS, null) as? SecretKey
    }

    /** The key the values are sealed with, made when its alias is missing. */
    private fun keyForSealing(): SecretKey {
        existingKey()?.let { return it }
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
        return generator.generateKey()
    }

    /** Drops the key. The next seal makes a fresh one, and the values sealed with the old one read as unreadable. */
    private fun deleteAlias() {
        try {
            KeyStore.getInstance(KEYSTORE).apply { load(null) }.deleteEntry(KEY_ALIAS)
        } catch (t: Throwable) {
            Log.w(TAG, "keystore key delete failed: ${t.javaClass.name}")
        }
    }

    private fun prefs(context: Context): SharedPreferences =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun state(name: String): String = JSONObject().put("state", name).toString()

    private fun encode(bytes: ByteArray): String = Base64.encodeToString(bytes, Base64.NO_WRAP)

    /** The bytes of one base64 part, or null when it is not base64. */
    private fun decode(part: String): ByteArray? = try {
        Base64.decode(part, Base64.NO_WRAP)
    } catch (_: IllegalArgumentException) {
        null
    }
}
