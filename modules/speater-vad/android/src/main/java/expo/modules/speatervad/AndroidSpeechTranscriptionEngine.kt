package expo.modules.speatervad

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.speech.RecognitionListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/**
 * Android Speech Transcription Engine.
 *
 * Implements audio file transcription using Android's native on-device SpeechRecognizer
 * via EXTRA_AUDIO_SOURCE on Android 13+ (API 33+).
 *
 * For pre-Android 13 devices or devices lacking on-device speech services, fails cleanly with
 * clear, actionable errors explaining device/OS requirements.
 * NEVER produces dummy fake text ("구간 1", "구간 2").
 */
object AndroidSpeechTranscriptionEngine {

  /** Pluggable chunk recognizer interface for dependency injection and JVM testing. */
  fun interface ChunkRecognizer {
    fun recognize(
      context: Context,
      pcmBytes: ByteArray,
      localeIdentifier: String,
      isCancelled: () -> Boolean
    ): String?
  }

  /** Default recognizer for Android 13+ using EXTRA_AUDIO_SOURCE pipe stream. */
  internal val defaultChunkRecognizer: ChunkRecognizer = ChunkRecognizer { context, pcmBytes, localeIdentifier, isCancelled ->
    recognizePcmViaAudioSource(context, pcmBytes, localeIdentifier, isCancelled)
  }

  private val activeLock = Any()
  private var activeLatch: CountDownLatch? = null
  private var activeRecognizer: SpeechRecognizer? = null

  private val supportExecutor = Executors.newSingleThreadExecutor { r ->
    Thread(r, "SpeaterVad-SttSupport").apply { isDaemon = true }
  }

  fun cancelActiveChunk() {
    val (latch, recognizer) = synchronized(activeLock) {
      val l = activeLatch
      val r = activeRecognizer
      activeLatch = null
      activeRecognizer = null
      l to r
    }
    latch?.countDown()
    if (recognizer != null) {
      Handler(Looper.getMainLooper()).post {
        runCatching { recognizer.cancel() }
        runCatching { recognizer.destroy() }
      }
    }
  }

  /**
   * Evaluates the device's speech recognition capabilities.
   */
  fun checkCapability(context: Context): SpeechEngineCapability {
    val isRecognitionAvailable = runCatching {
      SpeechRecognizer.isRecognitionAvailable(context)
    }.getOrDefault(false)

    val isOnDeviceAvailable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      runCatching {
        SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
      }.getOrDefault(false)
    } else {
      false
    }

    val isFileAudioSourceSupported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU

    return SpeechEngineCapability(
      isRecognitionAvailable = isRecognitionAvailable,
      isOnDeviceAvailable = isOnDeviceAvailable,
      isFileAudioSourceSupported = isFileAudioSourceSupported
    )
  }

  /**
   * Checks per-locale on-device model installation/support on Android 13+.
   * Returns Pair(supportsOnDevice, isInstalled).
   */
  fun checkLocaleSupport(context: Context, localeIdentifier: String): Pair<Boolean, Boolean> {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return false to false
    val cap = checkCapability(context)
    if (!cap.canTranscribeAudioFile) return false to false

    val latch = CountDownLatch(1)
    val resultRef = AtomicReference<Pair<Boolean, Boolean>>(true to false)
    val mainHandler = Handler(Looper.getMainLooper())
    val targetBase = localeIdentifier.trim().lowercase().split('-', '_').firstOrNull().orEmpty()

    mainHandler.post {
      try {
        val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, localeIdentifier)
        }
        recognizer.checkRecognitionSupport(
          intent,
          supportExecutor,
          object : RecognitionSupportCallback {
            override fun onSupportResult(recognitionSupport: RecognitionSupport) {
              val installed = recognitionSupport.installedOnDeviceLanguages
              val supported = recognitionSupport.supportedOnDeviceLanguages
              val pending = recognitionSupport.pendingOnDeviceLanguages

              fun matchesLocale(list: List<String>): Boolean = list.any { lang ->
                val norm = lang.trim().lowercase()
                norm == localeIdentifier.lowercase() ||
                  norm.split('-', '_').firstOrNull() == targetBase
              }

              val isInstalled = matchesLocale(installed)
              val isSupported = isInstalled || matchesLocale(supported) || matchesLocale(pending)
              resultRef.set(isSupported to isInstalled)
              mainHandler.post { runCatching { recognizer.destroy() } }
              latch.countDown()
            }

            override fun onError(error: Int) {
              // On devices where checkRecognitionSupport fails transiently, keep general availability
              resultRef.set(true to false)
              mainHandler.post { runCatching { recognizer.destroy() } }
              latch.countDown()
            }
          }
        )
      } catch (_: Throwable) {
        resultRef.set(false to false)
        latch.countDown()
      }
    }

    latch.await(2000, TimeUnit.MILLISECONDS)
    return resultRef.get()
  }

  private fun triggerLocaleDownloadIfNeeded(context: Context, localeIdentifier: String) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
    val (_, isInstalled) = checkLocaleSupport(context, localeIdentifier)
    if (isInstalled) return

    val latch = CountDownLatch(1)
    Handler(Looper.getMainLooper()).post {
      try {
        val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, localeIdentifier)
        }
        recognizer.triggerModelDownload(intent)
        runCatching { recognizer.destroy() }
      } catch (_: Throwable) {
        // Non-fatal: let chunk recognition attempt proceed or surface standard error
      } finally {
        latch.countDown()
      }
    }
    latch.await(1500, TimeUnit.MILLISECONDS)
  }

  fun transcribe(
    context: Context,
    localUri: String,
    localeIdentifier: String,
    progressHandler: (Double, String) -> Unit,
    partialHandler: (List<AndroidSpeechSegment>) -> Unit,
    isCancelled: () -> Boolean,
    customRecognizer: ChunkRecognizer? = null
  ): AndroidTranscriptionResult {
    if (isCancelled()) throw VADAnalyzerError.Cancelled()

    progressHandler(0.01, "음성 인식 환경 확인 중...")

    // 1. Android version & framework support check (Android 13+ / API 33+)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
      throw SpeechTranscriptionException.UnsupportedDevice(
        "현재 안드로이드 버전(Android ${Build.VERSION.RELEASE}, API ${Build.VERSION.SDK_INT})에서는 파일 기반 온디바이스 받아쓰기를 지원하지 않습니다. (Android 13 이상 지원)"
      )
    }

    // 2. Runtime RECORD_AUDIO permission check
    if (customRecognizer == null) {
      val hasMicPerm = context.checkSelfPermission(
        Manifest.permission.RECORD_AUDIO
      ) == PackageManager.PERMISSION_GRANTED
      if (!hasMicPerm) {
        throw SpeechTranscriptionException.ServiceUnavailable(
          "음성 인식을 위해 마이크(오디오) 권한이 필요합니다. 앱 설정에서 권한을 허용해 주세요."
        )
      }
    }

    // 3. On-device speech service presence check
    val cap = checkCapability(context)
    if (!cap.isOnDeviceAvailable) {
      throw SpeechTranscriptionException.ServiceUnavailable(
        "이 기기에서는 온디바이스 음성 인식 서비스(Google 음성 서비스/Android System Intelligence)를 사용할 수 없습니다."
      )
    }

    if (customRecognizer == null) {
      val (localeSupported, isInstalled) = checkLocaleSupport(context, localeIdentifier)
      if (!localeSupported) {
        throw SpeechTranscriptionException.UnsupportedDevice(
          "'$localeIdentifier' 온디바이스 음성 인식 언어를 이 기기에서 지원하지 않습니다."
        )
      }
      if (!isInstalled) {
        progressHandler(0.03, "온디바이스 음성 모델 준비 중...")
        triggerLocaleDownloadIfNeeded(context, localeIdentifier)
      }
    }

    if (isCancelled()) throw VADAnalyzerError.Cancelled()
    progressHandler(0.05, "오디오 음성 구간 분석 중...")

    // 4. VAD segmentation with deterministic cache key (prevents disk cache leaks on retries)
    val cleanFileName = runCatching { File(localUri.removePrefix("file://")).nameWithoutExtension }
      .getOrNull()
      ?.replace(Regex("[^a-zA-Z0-9_-]"), "_")
      ?.take(48)
      ?: "audio"
    val mediaKey = "stt_${cleanFileName}_${localUri.hashCode().toUInt()}"
    val vadResult = NativeVADAnalyzer.analyze(
      context = context,
      localUri = localUri,
      mediaKey = mediaKey,
      sensitivity = SoundDetectionSensitivity.NORMAL,
      targetDuration = 6.0,
      onPartial = null,
      isCancelled = isCancelled
    )

    if (isCancelled()) throw VADAnalyzerError.Cancelled()
    val rawSegments = vadResult.segments
    if (rawSegments.isEmpty()) {
      throw SpeechTranscriptionException.NoSpeechDetected("오디오에서 음성 구간을 감지하지 못했습니다.")
    }

    // 5. Group adjacent short VAD intervals into speech chunks (max ~10s per chunk)
    val chunks = groupVadSegmentsIntoChunks(rawSegments, maxChunkDuration = 10.0)
    val totalChunks = chunks.size

    progressHandler(0.15, "온디바이스 음성 인식 시작 (0/$totalChunks 구간)")

    val recognizer = customRecognizer ?: defaultChunkRecognizer
    val rawTokens = mutableListOf<AndroidSpeechSegment>()
    var failureCount = 0
    var lastError: Throwable? = null

    for ((index, chunk) in chunks.withIndex()) {
      if (isCancelled()) throw VADAnalyzerError.Cancelled()

      val fraction = 0.15 + (0.80 * (index.toDouble() / totalChunks.toDouble()))
      progressHandler(
        fraction,
        "음성 인식 중 (${index + 1}/$totalChunks 구간)"
      )

      val pcmBytes = NativeVADAnalyzer.extractPcm16(
        context = context,
        localUri = localUri,
        startSec = chunk.start,
        endSec = chunk.end,
        targetRate = 16000,
        isCancelled = isCancelled
      )

      if (pcmBytes == null || pcmBytes.isEmpty()) {
        continue
      }

      val recognizedRaw = try {
        recognizer.recognize(context, pcmBytes, localeIdentifier, isCancelled)
      } catch (e: VADAnalyzerError.Cancelled) {
        throw e
      } catch (t: Throwable) {
        failureCount++
        lastError = t
        null
      }

      if (recognizedRaw != null) {
        val cleanText = SpeechTranscriptionFormatting.sanitizedRecognizedText(recognizedRaw)
        if (cleanText != null) {
          rawTokens.add(AndroidSpeechSegment(chunk.start, chunk.end, cleanText))
          val liveSentences = SpeechTranscriptionFormatting.mergeIntoSentences(rawTokens)
          partialHandler(liveSentences)
        }
      }
    }

    if (isCancelled()) throw VADAnalyzerError.Cancelled()

    // If every attempted speech chunk failed due to engine errors and nothing was recognized
    if (rawTokens.isEmpty() && failureCount > 0) {
      throw SpeechTranscriptionException.RecognitionFailed(
        lastError?.message ?: "기기 온디바이스 음성 인식 엔진에서 오디오 처리에 실패했습니다. (언어 모델 설치 상태를 확인해 주세요)"
      )
    }

    val sentences = SpeechTranscriptionFormatting.mergeIntoSentences(rawTokens)
    if (sentences.isEmpty()) {
      throw SpeechTranscriptionException.NoSpeechDetected(
        "오디오에서 인식된 음성 텍스트가 없습니다. 오디오 파일과 언어 설정을 확인해 주세요."
      )
    }

    progressHandler(0.98, "자막 생성 중...")

    val vtt = SpeechTranscriptionFormatting.buildWebVTT(sentences)
    val srt = SpeechTranscriptionFormatting.buildSRT(sentences)

    progressHandler(1.0, "받아쓰기 완료")
    return AndroidTranscriptionResult(sentences, vtt, srt, vadResult.waveform.duration)
  }

  internal data class SpeechChunk(val start: Double, val end: Double)

  internal fun groupVadSegmentsIntoChunks(
    segments: List<SentenceSegment>,
    maxChunkDuration: Double = 10.0
  ): List<SpeechChunk> {
    if (segments.isEmpty()) return emptyList()

    val chunks = mutableListOf<SpeechChunk>()
    var curStart = segments[0].start
    var curEnd = segments[0].end

    for (i in 1 until segments.size) {
      val seg = segments[i]
      val combinedDuration = seg.end - curStart
      val gap = seg.start - curEnd

      if (combinedDuration <= maxChunkDuration && gap <= 1.5) {
        curEnd = seg.end
      } else {
        chunks.add(SpeechChunk(curStart, curEnd))
        curStart = seg.start
        curEnd = seg.end
      }
    }
    chunks.add(SpeechChunk(curStart, curEnd))
    return chunks
  }

  /**
   * For native Whisper: returns VAD silence-aligned speech chunks (up to ~22s) and total duration.
   */
  internal fun prepareVadSpeechChunks(
    context: Context,
    localUri: String,
    isCancelled: () -> Boolean = { false }
  ): Pair<List<SpeechChunk>, Double> {
    val cleanFileName = runCatching { File(localUri.removePrefix("file://")).nameWithoutExtension }
      .getOrNull()
      ?.replace(Regex("[^a-zA-Z0-9_-]"), "_")
      ?.take(48)
      ?: "audio"
    val mediaKey = "stt_${cleanFileName}_${localUri.hashCode().toUInt()}"
    val vadResult = NativeVADAnalyzer.analyze(
      context = context,
      localUri = localUri,
      mediaKey = mediaKey,
      sensitivity = SoundDetectionSensitivity.NORMAL,
      targetDuration = 18.0,
      onPartial = null,
      isCancelled = isCancelled
    )
    val totalDuration = vadResult.waveform.duration
    val rawSegments = vadResult.segments
    if (rawSegments.isNotEmpty()) {
      val grouped = groupVadSegmentsIntoChunks(rawSegments, maxChunkDuration = 22.0)
      val chunkPad = 0.12
      val padded = mutableListOf<SpeechChunk>()
      for (i in grouped.indices) {
        val item = grouped[i]
        val prevEnd = if (i > 0) grouped[i - 1].end else 0.0
        val nextStart = if (i + 1 < grouped.size) grouped[i + 1].start else totalDuration
        val start = if (i == 0) kotlin.math.max(0.0, item.start - chunkPad)
          else kotlin.math.max((prevEnd + item.start) / 2.0, item.start - chunkPad)
        val end = if (i + 1 == grouped.size) kotlin.math.min(totalDuration, item.end + chunkPad)
          else kotlin.math.min((item.end + nextStart) / 2.0, item.end + chunkPad)
        if (end - start >= 0.25) {
          padded.add(SpeechChunk(start, end))
        }
      }
      if (padded.isNotEmpty()) {
        return padded to totalDuration
      }
    }

    val fallbackChunks = mutableListOf<SpeechChunk>()
    var t = 0.0
    while (t < totalDuration) {
      val nextT = kotlin.math.min(t + 25.0, totalDuration)
      if (nextT - t >= 0.25) {
        fallbackChunks.add(SpeechChunk(t, nextT))
      }
      t = nextT
    }
    return fallbackChunks to totalDuration
  }

  /**
   * Decodes [startSec, endSec] into 16kHz mono 16-bit PCM WAV file for whisper.rn.
   */
  fun exportChunkToWavFile(
    context: Context,
    localUri: String,
    startSec: Double,
    endSec: Double,
    isCancelled: () -> Boolean = { false }
  ): String {
    val pcmBytes = NativeVADAnalyzer.extractPcm16(
      context = context,
      localUri = localUri,
      startSec = startSec,
      endSec = endSec,
      targetRate = 16000,
      isCancelled = isCancelled
    ) ?: ByteArray(0)

    val wavFile = File(context.cacheDir, "whisper_chunk_${UUID.randomUUID()}.wav")
    val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN).apply {
      put("RIFF".toByteArray(Charsets.US_ASCII))
      putInt(36 + pcmBytes.size)
      put("WAVEfmt ".toByteArray(Charsets.US_ASCII))
      putInt(16)      // Subchunk1Size (PCM)
      putShort(1)     // AudioFormat (PCM = 1)
      putShort(1)     // NumChannels (Mono = 1)
      putInt(16000)   // SampleRate
      putInt(32000)   // ByteRate (16000 * 1 * 2)
      putShort(2)     // BlockAlign
      putShort(16)    // BitsPerSample
      put("data".toByteArray(Charsets.US_ASCII))
      putInt(pcmBytes.size)
    }.array()

    FileOutputStream(wavFile).use { fos ->
      fos.write(header)
      fos.write(pcmBytes)
    }
    return wavFile.absolutePath
  }

  /**
   * Executes on-device SpeechRecognizer on the main looper using an EXTRA_AUDIO_SOURCE pipe.
   */
  private fun recognizePcmViaAudioSource(
    context: Context,
    pcmBytes: ByteArray,
    localeIdentifier: String,
    isCancelled: () -> Boolean
  ): String? {
    if (isCancelled()) throw VADAnalyzerError.Cancelled()
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return null

    val pipe = ParcelFileDescriptor.createPipe()
    val readFd = pipe[0]
    val writeFd = pipe[1]

    val writerThread = Thread {
      try {
        ParcelFileDescriptor.AutoCloseOutputStream(writeFd).use { os ->
          os.write(pcmBytes)
          os.flush()
        }
      } catch (_: Throwable) {
        // Pipe closed by recognizer
      }
    }
    writerThread.isDaemon = true
    writerThread.start()

    val latch = CountDownLatch(1)
    val resultRef = AtomicReference<String?>(null)
    val errorRef = AtomicReference<Int?>(null)
    var recognizerRef: SpeechRecognizer? = null

    synchronized(activeLock) {
      activeLatch = latch
    }

    val mainHandler = Handler(Looper.getMainLooper())

    mainHandler.post {
      if (isCancelled()) {
        runCatching { readFd.close() }
        latch.countDown()
        return@post
      }
      try {
        val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
        recognizerRef = recognizer
        synchronized(activeLock) {
          activeRecognizer = recognizer
        }

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, localeIdentifier)
          putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
          putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
          putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
          putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING, "quality")
          putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, readFd)
          putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
          putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, 16000)
          putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
        }

        recognizer.setRecognitionListener(object : RecognitionListener {
          override fun onReadyForSpeech(params: Bundle?) {}
          override fun onBeginningOfSpeech() {}
          override fun onRmsChanged(rmsdB: Float) {}
          override fun onBufferReceived(buffer: ByteArray?) {}
          override fun onEndOfSpeech() {}
          override fun onError(error: Int) {
            errorRef.set(error)
            cleanup()
            latch.countDown()
          }
          override fun onResults(results: Bundle?) {
            val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
            resultRef.set(matches?.firstOrNull())
            cleanup()
            latch.countDown()
          }
          override fun onPartialResults(partialResults: Bundle?) {}
          override fun onEvent(eventType: Int, params: Bundle?) {}

          private fun cleanup() {
            synchronized(activeLock) {
              if (activeRecognizer === recognizer) activeRecognizer = null
              if (activeLatch === latch) activeLatch = null
            }
            runCatching { recognizer.destroy() }
            runCatching { readFd.close() }
          }
        })

        recognizer.startListening(intent)
      } catch (_: Throwable) {
        runCatching { readFd.close() }
        latch.countDown()
      }
    }

    // Wait up to (pcmDuration + 6.0s), max 18s
    val pcmDurationSec = pcmBytes.size.toDouble() / (16000.0 * 2.0)
    val timeoutMs = (maxOf(3.0, pcmDurationSec + 6.0) * 1000.0).toLong().coerceIn(3000L, 18000L)

    val completed = latch.await(timeoutMs, TimeUnit.MILLISECONDS)
    synchronized(activeLock) {
      if (activeLatch === latch) activeLatch = null
      if (activeRecognizer === recognizerRef) activeRecognizer = null
    }
    if (!completed || isCancelled()) {
      mainHandler.post {
        runCatching { recognizerRef?.cancel() }
        runCatching { recognizerRef?.destroy() }
        runCatching { readFd.close() }
      }
      if (isCancelled()) throw VADAnalyzerError.Cancelled()
    }

    val errorCode = errorRef.get()
    if (errorCode != null && errorCode != SpeechRecognizer.ERROR_NO_MATCH && errorCode != SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
      throw SpeechTranscriptionException.RecognitionFailed("음성 인식 오류 (코드: $errorCode)")
    }

    return resultRef.get()
  }
}
