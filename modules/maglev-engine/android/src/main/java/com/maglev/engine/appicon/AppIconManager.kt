package com.maglev.engine.appicon

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.drawable.Icon
import android.os.Build
import java.io.File

/**
 * Launcher icon choice.
 *
 * plugins/withAppIcons.js writes one `<activity-alias>` per icon into the manifest, each with the MAIN/LAUNCHER
 * filter and `targetActivity=".MainActivity"`. Exactly one alias is enabled. Choosing an icon enables its alias
 * and disables the others with [PackageManager.setComponentEnabledSetting] and `DONT_KILL_APP`.
 *
 * Some launchers close the app, or flash the icon, when the switch happens in the foreground. So [request] only
 * records the choice, and [applyPending] makes the switch when the app leaves the foreground
 * (MaglevEngineModule: OnActivityEntersBackground and OnDestroy). The target is enabled before the others are
 * disabled, so the app never has zero launcher entries.
 *
 * Pure parts ([isValid], [aliasClass], [stateFor]) have no Android dependency beyond the constants.
 */
object AppIconManager {
    const val DEFAULT = "1d-red"

    /** Same ids, same order as plugins/withAppIcons.js ICON_IDS and constants/appIcons.ts. */
    val IDS: List<String> = listOf(
        "1d-red", "1d-yellow", "1d-orange", "1d-green", "1d-teal", "1d-cyan",
        "1d-blue", "1d-purple", "1d-pink", "1d-black", "1d-white", "1d-gray",
        "play-purple", "play-1-purple", "letter-a", "letter-b", "letter-c", "letter-d",
        "letter-e", "letter-f", "letter-g", "letter-h", "letter-i", "letter-j",
        "letter-k", "letter-l", "letter-m", "letter-n", "letter-o", "letter-p",
        "letter-q", "letter-r", "letter-s", "letter-t", "letter-u", "letter-v",
        "letter-w", "letter-x", "letter-y", "letter-z", "number-0", "number-1",
        "number-2", "number-3", "number-4", "number-5", "number-6", "number-7",
        "number-8", "number-9", "ordinal-1st", "ordinal-2nd", "ordinal-3rd", "ordinal-4th",
        "ordinal-5th", "ordinal-6th", "ordinal-7th", "ordinal-8th", "ordinal-9th", "ordinal-10th",
    )

    private const val PACKAGE = "com.onedownloader"

    /** The icon chosen in this session but not applied yet. */
    @Volatile
    private var pending: String? = null

    fun isValid(id: String): Boolean = id in IDS

    /** Fully qualified alias class, as written by the plugin: `com.onedownloader.OneDownloaderIcon_all_dark`. */
    fun aliasClass(id: String): String = "$PACKAGE.OneDownloaderIcon_" + id.replace('-', '_')

    private fun component(context: Context, id: String) = ComponentName(context.packageName, aliasClass(id))

    /** Whether the alias for [id] is enabled, given the raw PackageManager state. DEFAULT means the manifest value. */
    fun isEnabledState(id: String, state: Int): Boolean =
        state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED ||
            (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && id == DEFAULT)

    /** The icon the launcher shows now (the enabled alias), or [DEFAULT] when none can be read. */
    fun applied(context: Context): String {
        val pm = context.packageManager
        return IDS.firstOrNull { id ->
            try {
                isEnabledState(id, pm.getComponentEnabledSetting(component(context, id)))
            } catch (e: IllegalArgumentException) {
                false // alias missing from this build
            }
        } ?: DEFAULT
    }

    /** What the picker should show: the pending choice if there is one, else what is applied. */
    fun current(context: Context): String = pending ?: applied(context)

    /** Remembers [id] to apply when the app leaves the foreground. Returns an error message, or null. */
    fun request(id: String): String? {
        if (!isValid(id)) return "Unknown app icon \"$id\"."
        pending = id
        return null
    }

    /** Applies the pending choice, if any. Safe to call often. Returns true when it changed something. */
    fun applyPending(context: Context): Boolean {
        val id = pending ?: return false
        pending = null
        return try {
            apply(context, id)
        } catch (e: Throwable) {
            false // icon switching is cosmetic: never crash the app over it
        }
    }

    /**
     * Pins a home-screen shortcut carrying the user's own picture as its icon. A launcher icon can
     * only come from resources compiled into the APK, so a picked picture cannot replace it; a
     * pinned shortcut is the closest Android allows, and it opens the app like the icon does.
     * Returns an error message, or null when the launcher was asked to pin it.
     */
    fun pinCustomShortcut(context: Context, path: String): String? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return "Custom logo shortcuts need Android 8 or newer."
        val file = File(path)
        if (!file.isFile) return "That picture could not be found."
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return "That picture could not be read."
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= 512 && bounds.outHeight / (sample * 2) >= 512) sample *= 2
        val src = BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })
            ?: return "That picture could not be read."
        val side = minOf(src.width, src.height)
        val square = Bitmap.createBitmap(512, 512, Bitmap.Config.ARGB_8888)
        Canvas(square).drawBitmap(
            src,
            Rect((src.width - side) / 2, (src.height - side) / 2, (src.width + side) / 2, (src.height + side) / 2),
            Rect(0, 0, 512, 512),
            Paint(Paint.FILTER_BITMAP_FLAG),
        )
        val manager = context.getSystemService(ShortcutManager::class.java)
            ?: return "This launcher does not support pinned shortcuts."
        if (!manager.isRequestPinShortcutSupported) return "This launcher does not support pinned shortcuts."
        val intent = Intent(Intent.ACTION_MAIN).apply {
            component = ComponentName(context.packageName, "$PACKAGE.MainActivity")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
        }
        val shortcut = ShortcutInfo.Builder(context, "custom-logo")
            .setShortLabel("One Downloader")
            .setLongLabel("One Downloader")
            .setIcon(Icon.createWithBitmap(square))
            .setIntent(intent)
            .build()
        return if (manager.requestPinShortcut(shortcut, null)) null
        else "The launcher refused the shortcut."
    }

    /** Enables [id], then disables every other alias. Skips calls that would not change anything. */
    fun apply(context: Context, id: String): Boolean {
        require(isValid(id)) { "Unknown app icon \"$id\"." }
        val pm = context.packageManager
        var changed = false
        val target = component(context, id)
        if (!isEnabledState(id, pm.getComponentEnabledSetting(target))) {
            pm.setComponentEnabledSetting(target, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
            changed = true
        }
        for (other in IDS) {
            if (other == id) continue
            val c = component(context, other)
            if (pm.getComponentEnabledSetting(c) != PackageManager.COMPONENT_ENABLED_STATE_DISABLED) {
                pm.setComponentEnabledSetting(c, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP)
                changed = true
            }
        }
        return changed
    }
}
