package com.katadacho.katadacho_mobile

import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.io.FileOutputStream

/**
 * Two things Flutter cannot do alone: put a received file in the Downloads folder, and read the files other
 * apps share with Katadacho.
 */
class MainActivity : FlutterActivity() {
    private lateinit var channel: MethodChannel
    private var pendingLocalNetwork: MethodChannel.Result? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "katadacho/platform")
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                "saveToDownloads" -> {
                    val path = call.argument<String>("path")
                    val name = call.argument<String>("name")
                    if (path == null || name == null) {
                        result.error("bad_args", "path and name are required", null)
                    } else {
                        try {
                            result.success(saveToDownloads(File(path), name))
                        } catch (e: Exception) {
                            result.error("save_failed", e.message, null)
                        }
                    }
                }
                "takeSharedFiles" -> result.success(readShared(intent))
                "requestLocalNetwork" -> requestLocalNetwork(result)
                else -> result.notImplemented()
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val shared = readShared(intent)
        if (shared.isNotEmpty()) channel.invokeMethod("sharedFiles", shared)
    }

    /**
     * Android 17 blocks connections to the local network until the user allows them. Answers true when the
     * app may reach the PC.
     */
    private fun requestLocalNetwork(result: MethodChannel.Result) {
        if (Build.VERSION.SDK_INT < 37 || checkSelfPermission(LOCAL_NETWORK) == PackageManager.PERMISSION_GRANTED) {
            result.success(true)
            return
        }
        pendingLocalNetwork?.success(false)
        pendingLocalNetwork = result
        requestPermissions(arrayOf(LOCAL_NETWORK), LOCAL_NETWORK_REQUEST)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != LOCAL_NETWORK_REQUEST) return
        pendingLocalNetwork?.success(grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED)
        pendingLocalNetwork = null
    }

    /** Copies [source] to Downloads/Katadacho and returns where it ended up. */
    private fun saveToDownloads(source: File, name: String): String {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, name)
                put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Katadacho")
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val resolver = contentResolver
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("Cannot create the file in Downloads")
            try {
                resolver.openOutputStream(uri)!!.use { out -> source.inputStream().use { it.copyTo(out) } }
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
            } catch (e: Exception) {
                resolver.delete(uri, null, null)
                throw e
            }
            return "Downloads/Katadacho/$name"
        }
        // Before Android 10 an app has no easy way into Downloads: keep the file in its own folder.
        val dir = File(getExternalFilesDir(null), "Katadacho").apply { mkdirs() }
        source.copyTo(File(dir, name), overwrite = true)
        return File(dir, name).path
    }

    /** Copies the files of a share intent into the cache and returns their paths. Empty for any other intent. */
    private fun readShared(intent: Intent?): List<String> {
        if (intent == null) return emptyList()
        val uris = when (intent.action) {
            Intent.ACTION_SEND -> listOfNotNull(streamOf(intent))
            Intent.ACTION_SEND_MULTIPLE -> streamsOf(intent)
            else -> return emptyList()
        }
        // The intent is consumed: a rotation or a resume must not send the same files again.
        intent.action = Intent.ACTION_MAIN
        val dir = File(cacheDir, "shared").apply { mkdirs() }
        return uris.mapNotNull { copyToCache(it, dir) }
    }

    @Suppress("DEPRECATION")
    private fun streamOf(intent: Intent): Uri? =
        if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        else intent.getParcelableExtra(Intent.EXTRA_STREAM)

    @Suppress("DEPRECATION")
    private fun streamsOf(intent: Intent): List<Uri> =
        (if (Build.VERSION.SDK_INT >= 33) intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
        else intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)) ?: emptyList()

    private fun copyToCache(uri: Uri, dir: File): String? {
        return try {
            val name = displayName(uri) ?: "shared-file"
            // A folder per file keeps the real name even when two shared files have the same one.
            val target = File(File(dir, System.nanoTime().toString()).apply { mkdirs() }, name.replace(Regex("[/\\\\]"), "_"))
            contentResolver.openInputStream(uri)?.use { input ->
                FileOutputStream(target).use { input.copyTo(it) }
            } ?: return null
            target.path
        } catch (e: Exception) {
            null
        }
    }

    private fun displayName(uri: Uri): String? {
        if (uri.scheme == "content") {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) return cursor.getString(0)
            }
        }
        return uri.lastPathSegment
    }

    private companion object {
        const val LOCAL_NETWORK = "android.permission.ACCESS_LOCAL_NETWORK"
        const val LOCAL_NETWORK_REQUEST = 4701
    }
}
