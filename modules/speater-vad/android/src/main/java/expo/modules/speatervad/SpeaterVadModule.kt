package expo.modules.speatervad

import android.content.Context
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors
import kotlin.math.max

/** Thread-safe generation / per-key cancellation (1:1 with Swift `AnalysisCancellationState`). */
private class AnalysisCancellationState {
  private val lock = Any()
  private var activeGeneration = 0
  private val cancelledKeys = HashSet<String>()
  private var sttGeneration = 0L

  fun beginNewAnalysis(mediaKey: String): Int = synchronized(lock) {
    activeGeneration += 1
    cancelledKeys.remove(mediaKey)
    activeGeneration
  }

  fun cancel(mediaKey: String?) = synchronized(lock) {
    if (!mediaKey.isNullOrEmpty()) {
      cancelledKeys.add(mediaKey)
    } else {
      activeGeneration += 1
    }
  }

  fun isCancelled(generation: Int, mediaKey: String): Boolean = synchronized(lock) {
    generation != activeGeneration || cancelledKeys.contains(mediaKey)
  }

  fun beginNewSTT(): Long = synchronized(lock) {
    sttGeneration += 1L
    sttGeneration
  }

  fun cancelSTT() = synchronized(lock) {
    sttGeneration += 1L
  }

  fun isSTTActive(generation: Long): Boolean = synchronized(lock) {
    sttGeneration == generation
  }
}

class SpeaterVadModule : Module() {
  private val cancellation = AnalysisCancellationState()

  // Task.detached(priority: .userInitiated) equivalent
  private val analysisExecutor = Executors.newCachedThreadPool { r ->
    Thread(r, "SpeaterVad-Analysis").apply {
      isDaemon = true
      priority = Thread.NORM_PRIORITY + 1
    }
  }

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }.applicationContext

  override fun definition() = ModuleDefinition {
    Name("SpeaterVad")

    Events(
      "onPartialSegments",
      "onAnalysisProgress",
      "onTranscriptionProgress",
      "onTranscriptionPartial",
      "onHardwareKeyDown"
    )

    OnCreate {
      appContext.reactContext?.let { WaveformCacheManager.ensureInitialized(it) }
    }

    OnStartObserving("onHardwareKeyDown") {
      val activity = appContext.currentActivity
      activity?.runOnUiThread {
        HardwareKeyListener.start(activity) { key, isRepeat ->
          sendEvent(
            "onHardwareKeyDown",
            mapOf("key" to key, "repeat" to isRepeat)
          )
        }
      }
    }

    OnStopObserving("onHardwareKeyDown") {
      val activity = appContext.currentActivity
      if (activity != null) {
        activity.runOnUiThread { HardwareKeyListener.stop() }
      } else {
        HardwareKeyListener.stop()
      }
    }

    OnActivityEntersForeground {
      val activity = appContext.currentActivity
      activity?.runOnUiThread {
        HardwareKeyListener.attach(activity)
      }
    }

    OnDestroy {
      cancellation.cancel(null)
      val activity = appContext.currentActivity
      if (activity != null) {
        activity.runOnUiThread { HardwareKeyListener.stop() }
      } else {
        HardwareKeyListener.stop()
      }
    }

    AsyncFunction("analyzeAudioAsync") { localUri: String, mediaKey: String, sensitivityRaw: String, targetDuration: Double, promise: Promise ->
      val ctx = context
      WaveformCacheManager.ensureInitialized(ctx)
      val sensitivity = SoundDetectionSensitivity.from(sensitivityRaw)
      val generation = cancellation.beginNewAnalysis(mediaKey)

      analysisExecutor.execute {
        try {
          val result = NativeVADAnalyzer.analyze(
            context = ctx,
            localUri = localUri,
            mediaKey = mediaKey,
            sensitivity = sensitivity,
            targetDuration = targetDuration,
            onPartial = { partialSegments, progress ->
              if (!cancellation.isCancelled(generation, mediaKey)) {
                sendEvent(
                  "onPartialSegments",
                  mapOf(
                    "mediaKey" to mediaKey,
                    "progress" to progress,
                    "segments" to partialSegments.map { it.toDictionary() }
                  )
                )
              }
            },
            onProgress = { progress ->
              if (!cancellation.isCancelled(generation, mediaKey)) {
                sendEvent(
                  "onAnalysisProgress",
                  mapOf(
                    "mediaKey" to mediaKey,
                    "progress" to progress
                  )
                )
              }
            },
            isCancelled = { cancellation.isCancelled(generation, mediaKey) }
          )
          promise.resolve(
            mapOf(
              "mediaKey" to mediaKey,
              "duration" to result.waveform.duration,
              "sampleRate" to result.waveform.samplesPerSecond.toDouble(),
              "noiseFloorDb" to result.waveform.averageNoiseFloorDB.toDouble(),
              "segments" to result.segments.map { it.toDictionary() }
            )
          )
        } catch (e: VADAnalyzerError.Cancelled) {
          promise.reject("E_VAD_CANCELLED", "Analysis cancelled", null)
        } catch (e: Throwable) {
          promise.reject("E_VAD_FAILED", e.message ?: e.toString(), e)
        }
      }
    }

    AsyncFunction("resegmentAsync") { mediaKey: String, sensitivityRaw: String, targetDuration: Double ->
      WaveformCacheManager.ensureInitialized(context)
      val waveform = WaveformCacheManager.loadWaveform(mediaKey) ?: return@AsyncFunction emptyList<Map<String, Any?>>()
      val sensitivity = SoundDetectionSensitivity.from(sensitivityRaw)
      val segments = NativeVADAnalyzer.segment(waveform, sensitivity, targetDuration)
      WaveformCacheManager.saveSegments(segments, mediaKey, sensitivity, targetDuration)
      segments.map { it.toDictionary() }
    }

    AsyncFunction("getCachedSegmentsAsync") { mediaKey: String, sensitivityRaw: String, targetDuration: Double ->
      WaveformCacheManager.ensureInitialized(context)
      val sensitivity = SoundDetectionSensitivity.from(sensitivityRaw)
      WaveformCacheManager.loadSegments(mediaKey, sensitivity, targetDuration)?.let { cached ->
        return@AsyncFunction cached.map { it.toDictionary() }
      }
      val waveform = WaveformCacheManager.loadWaveform(mediaKey) ?: return@AsyncFunction null
      val computed = NativeVADAnalyzer.segment(waveform, sensitivity, targetDuration)
      WaveformCacheManager.saveSegments(computed, mediaKey, sensitivity, targetDuration)
      computed.map { it.toDictionary() }
    }

    Function("setTimelineSegments") { version: Int, rawSegments: List<Map<String, Any?>> ->
      val parsed = ArrayList<SentenceSegment>(rawSegments.size)
      rawSegments.forEachIndexed { idx, dict ->
        val start = (dict["start"] as? Number)?.toDouble() ?: return@forEachIndexed
        val end = (dict["end"] as? Number)?.toDouble() ?: return@forEachIndexed
        val id = (dict["id"] as? String) ?: "seg_$idx"
        parsed.add(SentenceSegment(id, start, end))
      }
      SpeaterTimelineSegmentStore.set(version, parsed)
    }

    Function("hasCachedWaveform") { mediaKey: String ->
      WaveformCacheManager.ensureInitialized(context)
      WaveformCacheManager.hasWaveform(mediaKey)
    }

    Function("cancelAnalysis") { mediaKey: String? ->
      cancellation.cancel(mediaKey)
    }

    AsyncFunction("clearCacheAsync") {
      WaveformCacheManager.ensureInitialized(context)
      WaveformCacheManager.clearAll()
      WaveformTileCache.clear()
    }

    AsyncFunction("getDeviceCapabilityAsync") {
      val ctx = context
      val actManager = ctx.getSystemService(Context.ACTIVITY_SERVICE) as? android.app.ActivityManager
      val memInfo = android.app.ActivityManager.MemoryInfo()
      var totalMemBytes = 4L * 1024L * 1024L * 1024L
      if (actManager != null) {
        actManager.getMemoryInfo(memInfo)
        totalMemBytes = memInfo.totalMem
      }
      val physicalMemoryGB = totalMemBytes.toDouble() / (1024.0 * 1024.0 * 1024.0)
      val isUltraLow = physicalMemoryGB < 3.0
      val isLow = physicalMemoryGB < 5.5

      val cap = AndroidSpeechTranscriptionEngine.checkCapability(ctx)
      val localeDefs = listOf(
        "ko-KR" to "한국어 (대한민국)",
        "en-US" to "영어 (미국)",
        "ja-JP" to "일본어 (일본)"
      )
      val supportedLocales = localeDefs.map { (id, name) ->
        val supportsLocale = if (cap.canTranscribeAudioFile) {
          AndroidSpeechTranscriptionEngine.checkLocaleSupport(ctx, id).first
        } else {
          false
        }
        mapOf(
          "identifier" to id,
          "displayName" to name,
          "supportsOnDevice" to supportsLocale
        )
      }

      mapOf(
        "isUltraLowMemoryDevice" to isUltraLow,
        "isLowMemoryDevice" to isLow,
        "physicalMemoryGB" to physicalMemoryGB,
        "supportedLocales" to supportedLocales
      )
    }

    AsyncFunction("transcribeAudioAsync") { localUri: String, localeIdentifier: String, promise: Promise ->
      val ctx = context
      val sttGeneration = cancellation.beginNewSTT()

      analysisExecutor.execute {
        try {
          val result = AndroidSpeechTranscriptionEngine.transcribe(
            context = ctx,
            localUri = localUri,
            localeIdentifier = localeIdentifier,
            progressHandler = { progress, statusText ->
              if (cancellation.isSTTActive(sttGeneration)) {
                sendEvent(
                  "onTranscriptionProgress",
                  mapOf(
                    "progress" to progress,
                    "statusText" to statusText
                  )
                )
              }
            },
            partialHandler = { partialSentences ->
              if (cancellation.isSTTActive(sttGeneration)) {
                sendEvent(
                  "onTranscriptionPartial",
                  mapOf(
                    "sentences" to partialSentences.map { it.toDictionary() }
                  )
                )
              }
            },
            isCancelled = { !cancellation.isSTTActive(sttGeneration) }
          )

          promise.resolve(
            mapOf(
              "vttText" to result.vttText,
              "srtText" to result.srtText,
              "sentences" to result.sentences.map { it.toDictionary() },
              "audioDuration" to result.audioDuration
            )
          )
        } catch (e: VADAnalyzerError.Cancelled) {
          promise.reject("E_STT_CANCELLED", "Transcription cancelled", null)
        } catch (e: Throwable) {
          promise.reject("E_STT_FAILED", e.message ?: e.toString(), e)
        }
      }
    }

    Function("cancelTranscription") {
      cancellation.cancelSTT()
      AndroidSpeechTranscriptionEngine.cancelActiveChunk()
    }

    AsyncFunction("prepareTranscriptionChunksAsync") { localUri: String, promise: Promise ->
      val ctx = context
      analysisExecutor.execute {
        try {
          val (chunks, audioDuration) = AndroidSpeechTranscriptionEngine.prepareVadSpeechChunks(ctx, localUri)
          promise.resolve(
            mapOf(
              "chunks" to chunks.map { mapOf("start" to it.start, "end" to it.end) },
              "audioDuration" to audioDuration
            )
          )
        } catch (e: Throwable) {
          promise.reject("E_VAD_CHUNKS", e.message ?: e.toString(), e)
        }
      }
    }

    AsyncFunction("exportChunkToWavAsync") { localUri: String, startSec: Double, endSec: Double, promise: Promise ->
      val ctx = context
      analysisExecutor.execute {
        try {
          val wavPath = AndroidSpeechTranscriptionEngine.exportChunkToWavFile(ctx, localUri, startSec, endSec)
          promise.resolve(wavPath)
        } catch (e: Throwable) {
          promise.reject("E_WAV_EXPORT", e.message ?: e.toString(), e)
        }
      }
    }

    AsyncFunction("getTranslationStatusAsync") { sourceLang: String?, targetLang: String, sampleText: String?, promise: Promise ->
      analysisExecutor.execute {
        try {
          val status = AndroidOnDeviceTranslationService.getStatus(sourceLang, targetLang, sampleText)
          promise.resolve(status)
        } catch (_: Throwable) {
          promise.resolve("unsupported")
        }
      }
    }

    AsyncFunction("prepareTranslationPackAsync") { sourceLang: String, targetLang: String, promise: Promise ->
      analysisExecutor.execute {
        try {
          val status = AndroidOnDeviceTranslationService.prepareLanguagePack(sourceLang, targetLang)
          promise.resolve(status)
        } catch (e: AndroidTranslationException) {
          promise.reject(e.code, e.message, null)
        } catch (e: Throwable) {
          promise.reject("E_TRANSLATE_FAILED", e.message ?: e.toString(), e)
        }
      }
    }

    AsyncFunction("translateOnDeviceAsync") { texts: List<String>, sourceLang: String?, targetLang: String, allowDownloadPrompt: Boolean, promise: Promise ->
      analysisExecutor.execute {
        try {
          val translated = AndroidOnDeviceTranslationService.translateBatch(
            texts = texts,
            sourceLang = sourceLang,
            targetLang = targetLang,
            allowDownloadPrompt = allowDownloadPrompt
          )
          promise.resolve(translated)
        } catch (e: AndroidTranslationException) {
          promise.reject(e.code, e.message, null)
        } catch (e: Throwable) {
          promise.reject("E_TRANSLATE_FAILED", e.message ?: e.toString(), e)
        }
      }
    }

    View(SpeaterTimelineExpoView::class) {
      Name("SpeaterTimelineView")

      Events("onSelectTime", "onScrubTime", "onLongPressWaveform")

      Prop("mediaKey") { view: SpeaterTimelineExpoView, mediaKey: String ->
        view.model.mediaKey = mediaKey
      }

      Prop("segments") { view: SpeaterTimelineExpoView, rawSegments: List<Map<String, Any?>> ->
        val parsed = ArrayList<SentenceSegment>(rawSegments.size)
        rawSegments.forEachIndexed { idx, dict ->
          val start = (dict["start"] as? Number)?.toDouble() ?: return@forEachIndexed
          val end = (dict["end"] as? Number)?.toDouble() ?: return@forEachIndexed
          val id = (dict["id"] as? String) ?: "seg_$idx"
          parsed.add(SentenceSegment(id, start, end))
        }
        view.model.segments = parsed
      }

      Prop("segmentsVersion") { view: SpeaterTimelineExpoView, version: Int ->
        if (version >= 0) {
          view.model.applySegmentsVersion(version)
        }
      }

      Prop("currentTime") { view: SpeaterTimelineExpoView, value: Double ->
        view.model.syncEngineTime(value)
      }

      Prop("isPlaying") { view: SpeaterTimelineExpoView, playing: Boolean ->
        view.model.updatePlaying(playing)
      }

      Prop("playbackRate") { view: SpeaterTimelineExpoView, rate: Double ->
        view.model.updatePlaybackRate(rate)
      }

      Prop("duration") { view: SpeaterTimelineExpoView, duration: Double ->
        view.model.duration = duration
      }

      Prop("isLight") { view: SpeaterTimelineExpoView, isLight: Boolean ->
        view.model.isLight = isLight
      }

      Prop("segmentRepeatEnabled") { view: SpeaterTimelineExpoView, enabled: Boolean ->
        view.model.segmentRepeatEnabled = enabled
      }

      Prop("abLoopStart") { view: SpeaterTimelineExpoView, value: Double ->
        view.model.abLoopStart = value
      }

      Prop("abLoopEnd") { view: SpeaterTimelineExpoView, value: Double ->
        view.model.abLoopEnd = value
      }

      Prop("bookmarks") { view: SpeaterTimelineExpoView, values: List<Double> ->
        view.model.bookmarks = values
      }

      Prop("visibleDuration") { view: SpeaterTimelineExpoView, duration: Double ->
        view.model.visibleDuration = max(2.0, duration)
      }

      Prop("seekSnap") { view: SpeaterTimelineExpoView, value: Map<String, Any?>? ->
        if (value == null) return@Prop
        val time = (value["time"] as? Number)?.toDouble() ?: return@Prop
        val seq = (value["seq"] as? Number)?.toInt() ?: return@Prop
        view.model.applySeekSnap(time, seq)
      }
    }
  }
}
