package expo.modules.speatervad

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.util.LruCache
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Executors

/** 1:1 port of ios/WaveformCacheManager.swift (Android stores waveforms as binary `.wf`, spec §4). */
object WaveformCacheManager {
  private const val TAG = "SpeaterVad-Cache"
  // Both live under the "VoiceCast" root (see ensureInitialized) — do not prefix them with it.
  private const val CACHE_DIR = "WaveformCache_v5"
  private const val LEGACY_CACHE_DIR = "WaveformCache_v4"

  private val lock = Any()
  // NSCache countLimit = 8
  private val memoryCache = LruCache<String, WaveformData>(8)
  // Insertion-ordered so "first key" eviction is deterministic
  private val segmentCache = LinkedHashMap<String, List<SentenceSegment>>()
  private val ioExecutor = Executors.newSingleThreadExecutor { r ->
    Thread(r, "SpeaterVad-CacheIO").apply {
      isDaemon = true
      priority = Thread.MIN_PRIORITY
    }
  }

  @Volatile
  private var diskDirectory: File? = null

  fun ensureInitialized(context: Context) {
    if (diskDirectory != null) return
    synchronized(this) {
      if (diskDirectory != null) return
      val base = context.applicationContext.cacheDir ?: File(System.getProperty("java.io.tmpdir") ?: "/tmp")
      val root = File(base, "VoiceCast")
      val dir = File(root, CACHE_DIR)
      dir.mkdirs()
      diskDirectory = dir
      // v4 held JSON `.wave` files. No migration: deleting is cheaper than keeping
      // a second parser, and the data is derived (re-analysis regenerates it).
      // Runs on the IO thread so the very first view creation never deletes on UI.
      val legacy = File(root, LEGACY_CACHE_DIR)
      if (legacy.exists()) {
        ioExecutor.execute { runCatching { legacy.deleteRecursively() } }
      }
    }
  }

  private fun dir(): File? = diskDirectory

  private fun legacyDir(): File? = dir()?.parentFile?.let { File(it, LEGACY_CACHE_DIR) }

  private val hexChars = "0123456789abcdef".toCharArray()

  fun sha256Hex(key: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(key.toByteArray(Charsets.UTF_8))
    val chars = CharArray(digest.size * 2)
    for (i in digest.indices) {
      val v = digest[i].toInt() and 0xff
      chars[i * 2] = hexChars[v ushr 4]
      chars[i * 2 + 1] = hexChars[v and 0x0f]
    }
    return String(chars)
  }

  private fun waveformFile(mediaKey: String): File? =
    dir()?.let { File(it, "${sha256Hex(mediaKey)}.wf") }

  private fun segmentsFile(mediaKey: String, configKey: String): File? =
    dir()?.let { File(it, "${sha256Hex(mediaKey)}_${sha256Hex(configKey)}.segs") }

  private fun configKey(sensitivity: SoundDetectionSensitivity, targetDuration: Double): String =
    "${sensitivity.rawValue}_${swiftRounded(targetDuration * 10.0).toInt()}"

  fun hasWaveform(mediaKey: String): Boolean {
    if (mediaKey.isEmpty()) return false
    if (memoryCache.get(mediaKey) != null) return true
    return waveformFile(mediaKey)?.exists() == true
  }

  fun save(waveform: WaveformData, mediaKey: String) {
    if (mediaKey.isEmpty()) return
    memoryCache.put(mediaKey, waveform)
    val file = waveformFile(mediaKey)
    if (file == null) {
      Log.w(TAG, "save skipped: cache dir not initialized")
      return
    }
    // Encode on the caller (analysis worker) so the IO thread only writes bytes.
    val bytes = try {
      WaveformCodec.encode(waveform)
    } catch (t: Throwable) {
      Log.w(TAG, "save encode failed", t)
      return
    }
    ioExecutor.execute {
      try {
        writeAtomicBytes(file, bytes)
        Log.d(TAG, "save ok ${bytes.size}B")
      } catch (t: Throwable) {
        Log.w(TAG, "save write failed ${file.absolutePath}", t)
      }
    }
  }

  fun loadWaveform(mediaKey: String): WaveformData? {
    if (mediaKey.isEmpty()) return null
    memoryCache.get(mediaKey)?.let { return it }
    val decoded = loadWaveformFromDisk(mediaKey) ?: return null
    memoryCache.put(mediaKey, decoded)
    return decoded
  }

  /** View-only fast path: memory lookup with no disk access (safe to call from `onDraw`). */
  fun peekMemory(mediaKey: String): WaveformData? =
    if (mediaKey.isEmpty()) null else memoryCache.get(mediaKey)

  /**
   * Loads a waveform off the main thread and delivers the result on the main thread.
   * Callers (the timeline view) are responsible for discarding stale callbacks.
   */
  fun loadWaveformAsync(mediaKey: String, onLoaded: (WaveformData?) -> Unit) {
    val handler = Handler(Looper.getMainLooper())

    fun deliver(result: WaveformData?) {
      handler.post { onLoaded(result) }
    }

    if (mediaKey.isEmpty()) {
      deliver(null)
      return
    }
    memoryCache.get(mediaKey)?.let { cached ->
      deliver(cached)
      return
    }
    ioExecutor.execute {
      val startedNs = System.nanoTime()
      val result = try {
        // Re-check on the worker: an analysis may have populated the cache meanwhile.
        memoryCache.get(mediaKey) ?: loadWaveformFromDisk(mediaKey)?.also { memoryCache.put(mediaKey, it) }
      } catch (_: Throwable) {
        null
      }
      // Only log hits: misses are expected while an analysis is still running and would spam.
      if (result != null) {
        Log.d(TAG, "load hit ${(System.nanoTime() - startedNs) / 1_000_000}ms")
      }
      deliver(result)
    }
  }

  private fun loadWaveformFromDisk(mediaKey: String): WaveformData? {
    val file = waveformFile(mediaKey) ?: return null
    if (!file.exists()) return null
    return try {
      // Corrupt/short/wrong-magic files decode to null: silently ignored, re-analysed later.
      WaveformCodec.decode(file.readBytes())
    } catch (t: Throwable) {
      Log.w(TAG, "load decode failed ${file.absolutePath}", t)
      null
    }
  }

  fun saveSegments(
    segments: List<SentenceSegment>,
    mediaKey: String,
    sensitivity: SoundDetectionSensitivity,
    targetDuration: Double
  ) {
    if (mediaKey.isEmpty()) return
    val key = configKey(sensitivity, targetDuration)
    synchronized(lock) {
      segmentCache[mediaKey] = segments
      if (segmentCache.size > 12) {
        val firstKey = segmentCache.keys.firstOrNull()
        if (firstKey != null && firstKey != mediaKey) {
          segmentCache.remove(firstKey)
        }
      }
    }
    val file = segmentsFile(mediaKey, key) ?: return
    val snapshot = segments.toList()
    ioExecutor.execute {
      try {
        writeAtomic(file, SentenceSegment.listToJson(snapshot))
      } catch (_: Throwable) {
      }
    }
  }

  fun loadLatestMemorySegments(mediaKey: String): List<SentenceSegment>? =
    synchronized(lock) { segmentCache[mediaKey] }

  fun loadSegments(
    mediaKey: String,
    sensitivity: SoundDetectionSensitivity,
    targetDuration: Double
  ): List<SentenceSegment>? {
    if (mediaKey.isEmpty()) return null
    val file = segmentsFile(mediaKey, configKey(sensitivity, targetDuration)) ?: return null
    if (!file.exists()) return null
    val decoded = try {
      SentenceSegment.listFromJson(file.readText(Charsets.UTF_8))
    } catch (_: Throwable) {
      return null
    }
    synchronized(lock) { segmentCache[mediaKey] = decoded }
    return decoded
  }

  fun clearAll() {
    memoryCache.evictAll()
    synchronized(lock) { segmentCache.clear() }
    val current = dir() ?: return
    val legacy = legacyDir()
    val cleanup = Runnable {
      listOfNotNull(current, legacy).forEach { target ->
        target.listFiles()?.forEach { runCatching { it.delete() } }
      }
      legacy?.let { if (it.exists()) runCatching { it.deleteRecursively() } }
    }
    runCatching {
      ioExecutor.submit(cleanup).get()
    }.onFailure {
      cleanup.run()
    }
  }

  private fun writeAtomic(target: File, content: String) {
    writeAtomicBytes(target, content.toByteArray(Charsets.UTF_8))
  }

  private fun writeAtomicBytes(target: File, bytes: ByteArray) {
    val parent = target.parentFile
    parent?.mkdirs()
    val tmp = File(parent, "${target.name}.tmp")
    tmp.writeBytes(bytes)
    if (!tmp.renameTo(target)) {
      target.delete()
      tmp.renameTo(target)
    }
  }
}
