package expo.modules.speatervad

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaCodecList
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.util.Log
import java.io.File
import java.net.URLDecoder
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.ceil
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** Error cases & messages mirror Swift `VADAnalyzerError` exactly. */
sealed class VADAnalyzerError(message: String) : Exception(message) {
  class InvalidURL(raw: String) : VADAnalyzerError("Invalid audio URL: $raw")
  class FileNotFound(path: String) : VADAnalyzerError("Audio file not found: $path")
  class AssetNotReadable : VADAnalyzerError("Asset is not readable or DRM protected")
  class NoAudioTrack : VADAnalyzerError("No audio track found in asset")
  class ReaderInitFailed(reason: String) : VADAnalyzerError("AVAssetReader failed: $reason")
  class Cancelled : VADAnalyzerError("Analysis cancelled")
}

/**
 * 1:1 port of ios/NativeVADAnalyzer.swift.
 *
 * AVAssetReader (decode → mono → Float32 → resample to 8k/12k) is reproduced with
 * MediaExtractor + MediaCodec + channel downmix + band-limited windowed-sinc resampler,
 * so frame counts, frame boundaries, RMS / peak envelopes and every downstream
 * threshold computation run on the same sample grid as iOS.
 */
object NativeVADAnalyzer {

  /**
   * 작업 A 롤백 스위치: `false` 로 두면 항상 단일 패스(`decodeAudioFrames`)로 분석한다.
   * 강등 경로가 이미 단일 패스를 포함하므로 코드 삭제 없이 즉시 복귀할 수 있다.
   */
  private const val PARALLEL_ANALYSIS = true

  class DecodedEnvelope(
    val rmsFrames: FloatArray,
    val rmsDb: FloatArray,
    val peakDb: FloatArray,
    val framesPerSecond: Int,
    val globalPeakAmp: Float,
    val peakDbMax: Float
  )

  private sealed class ResolvedSource {
    class FilePath(val file: File) : ResolvedSource()
    class ContentUri(val uri: Uri) : ResolvedSource()
  }

  private fun resolveLocalSource(raw: String): ResolvedSource? {
    val trimmed = raw.trim()
    if (trimmed.isEmpty()) return null
    if (trimmed.startsWith("file://")) {
      val parsed = Uri.parse(trimmed).path
      if (!parsed.isNullOrEmpty()) {
        val candidate = File(parsed)
        if (candidate.exists()) return ResolvedSource.FilePath(candidate)
      }
      val stripped = trimmed.removePrefix("file://")
      val decoded = runCatching { URLDecoder.decode(stripped.replace("+", "%2B"), "UTF-8") }.getOrDefault(stripped)
      val decodedFile = File(decoded)
      if (decodedFile.exists()) return ResolvedSource.FilePath(decodedFile)
      if (!parsed.isNullOrEmpty()) return ResolvedSource.FilePath(File(parsed))
      return ResolvedSource.FilePath(decodedFile)
    }
    if (trimmed.startsWith("/")) return ResolvedSource.FilePath(File(trimmed))
    if (trimmed.startsWith("content://")) return ResolvedSource.ContentUri(Uri.parse(trimmed))
    return null
  }

  fun analyze(
    context: Context,
    localUri: String,
    mediaKey: String,
    sensitivity: SoundDetectionSensitivity,
    targetDuration: Double,
    onPartial: ((List<SentenceSegment>, Double) -> Unit)? = null,
    onProgress: ((Double) -> Unit)? = null,
    isCancelled: () -> Boolean = { false }
  ): WaveformAnalysisResult {
    if (isCancelled()) throw VADAnalyzerError.Cancelled()

    val source = resolveLocalSource(localUri) ?: throw VADAnalyzerError.InvalidURL(localUri)
    if (source is ResolvedSource.FilePath && !source.file.exists()) {
      throw VADAnalyzerError.FileNotFound(source.file.path)
    }

    WaveformCacheManager.loadWaveform(mediaKey)?.let { cachedWaveform ->
      val segs = WaveformCacheManager.loadSegments(mediaKey, sensitivity, targetDuration)
        ?: segment(cachedWaveform, sensitivity, targetDuration)
      WaveformCacheManager.saveSegments(segs, mediaKey, sensitivity, targetDuration)
      return WaveformAnalysisResult(cachedWaveform, segs)
    }

    val extractor = MediaExtractor()
    try {
      try {
        when (source) {
          is ResolvedSource.FilePath -> extractor.setDataSource(source.file.absolutePath)
          is ResolvedSource.ContentUri -> extractor.setDataSource(context, source.uri, null)
        }
      } catch (e: Exception) {
        throw VADAnalyzerError.AssetNotReadable()
      }
      // AVAsset.hasProtectedContent equivalent
      val hasProtected = try {
        extractor.drmInitData != null
      } catch (_: Throwable) {
        false
      }
      if (hasProtected) throw VADAnalyzerError.AssetNotReadable()

      val track = findDecodableAudioTrack(extractor) ?: throw VADAnalyzerError.NoAudioTrack()

      val totalDuration = resolveDuration(context, source, track.format)
      if (!(totalDuration.isFinite() && totalDuration > 0.15)) {
        throw VADAnalyzerError.NoAudioTrack()
      }
      if (isCancelled()) throw VADAnalyzerError.Cancelled()

      val grid = frameGrid(totalDuration)

      // Partial envelope emission: identical for the parallel and single-pass paths.
      val onPartialEnvelope: ((DecodedEnvelope, Double) -> Unit)? = if (onPartial == null) {
        null
      } else {
        { partialEnv, partialDur ->
          val partialSegs = buildSegments(
            decoded = partialEnv,
            totalDuration = partialDur,
            sensitivity = sensitivity,
            minSilenceDuration = 0.35,
            targetSegmentDuration = targetDuration
          )
          if (partialSegs.isNotEmpty()) {
            val progress = if (totalDuration > 0) min(0.95, partialDur / totalDuration) else 0.3
            onPartial(partialSegs, progress)
          }
        }
      }

      // Parallel path conditions: not raw PCM, long enough, and at least 2 cores / 2 chunks of 30s.
      val isRawPcm = track.mime.equals(MediaFormat.MIMETYPE_AUDIO_RAW, ignoreCase = true)
      val cores = Runtime.getRuntime().availableProcessors()
      val maxByLength = max(1, grid.targetFrames / (grid.framesPerSecond * 30))
      val workers = min(4, min(cores, maxByLength))

      var decodedEnvelope: DecodedEnvelope? = null
      if (PARALLEL_ANALYSIS && !isRawPcm && totalDuration >= 60.0 && workers >= 2) {
        var attempt = workers
        while (attempt >= 2 && decodedEnvelope == null) {
          try {
            decodedEnvelope = decodeParallel(
              context = context,
              source = source,
              track = track,
              totalDuration = totalDuration,
              grid = grid,
              workers = attempt,
              onProgress = onProgress,
              onPartialEnvelope = onPartialEnvelope,
              isCancelled = isCancelled
            )
          } catch (e: VADAnalyzerError.Cancelled) {
            throw e
          } catch (e: Throwable) {
            // One worker failed → abort the whole attempt and degrade (never emit silent partial data).
            if (attempt > 2) {
              Log.w("SpeaterVad", "parallel degraded to 2: ${e.message ?: e.toString()}")
              attempt = 2
            } else {
              Log.w("SpeaterVad", "parallel degraded to single pass: ${e.message ?: e.toString()}")
              attempt = 1
            }
          }
        }
      }

      val decoded = decodedEnvelope ?: decodeAudioFrames(
        extractor = extractor,
        track = track,
        totalDuration = totalDuration,
        onPartialEnvelope = onPartialEnvelope,
        isCancelled = isCancelled
      )

      val waveform = makeWaveformData(decoded, totalDuration)
      WaveformCacheManager.save(waveform, mediaKey)

      val segments = buildSegments(
        decoded = decoded,
        totalDuration = totalDuration,
        sensitivity = sensitivity,
        minSilenceDuration = 0.35,
        targetSegmentDuration = targetDuration
      )
      WaveformCacheManager.saveSegments(segments, mediaKey, sensitivity, targetDuration)
      return WaveformAnalysisResult(waveform, segments)
    } finally {
      runCatching { extractor.release() }
    }
  }

  fun segment(
    waveform: WaveformData,
    sensitivity: SoundDetectionSensitivity,
    targetDuration: Double
  ): List<SentenceSegment> {
    var globalPeakAmp = 1.0e-4f
    if (waveform.amplitudes.isNotEmpty()) {
      var m = waveform.amplitudes[0]
      for (v in waveform.amplitudes) if (v > m) m = v
      globalPeakAmp = m
    }
    val env = DecodedEnvelope(
      rmsFrames = waveform.amplitudes,
      rmsDb = waveform.dbLevels,
      peakDb = waveform.peakDBLevels,
      framesPerSecond = waveform.samplesPerSecond,
      globalPeakAmp = max(globalPeakAmp, 1.0e-4f),
      peakDbMax = waveform.peakDB
    )
    return buildSegments(
      decoded = env,
      totalDuration = waveform.duration,
      sensitivity = sensitivity,
      minSilenceDuration = 0.35,
      targetSegmentDuration = targetDuration
    )
  }

  /**
   * Decodes an audio time slice [startSec, endSec) and resamples it to 16kHz 16-bit mono PCM.
   * Used by speech recognition engines requiring raw PCM streams.
   */
  internal fun extractPcm16(
    context: Context,
    localUri: String,
    startSec: Double,
    endSec: Double,
    targetRate: Int = 16000,
    isCancelled: () -> Boolean = { false }
  ): ByteArray? {
    val source = resolveLocalSource(localUri) ?: return null
    val extractor = MediaExtractor()
    try {
      when (source) {
        is ResolvedSource.FilePath -> extractor.setDataSource(source.file.absolutePath)
        is ResolvedSource.ContentUri -> extractor.setDataSource(context, source.uri, null)
      }
      val track = findDecodableAudioTrack(extractor) ?: return null
      val duration = max(0.1, endSec - startSec)
      val estimatedSamples = (duration * targetRate).toInt() + 1000
      val sink = Pcm16Sink(estimatedSamples)

      decodeRange(
        context = context,
        source = source,
        trackIndex = track.index,
        mime = track.mime,
        decoderName = track.decoderName,
        startSec = startSec,
        endSec = endSec,
        targetRate = targetRate,
        sink = sink,
        directSamplePush = true,
        isCancelled = isCancelled
      )

      return sink.toByteArray()
    } catch (e: VADAnalyzerError.Cancelled) {
      throw e
    } catch (t: Throwable) {
      Log.w("SpeaterVad", "extractPcm16 failed: ${t.message ?: t}", t)
      return null
    } finally {
      runCatching { extractor.release() }
    }
  }

  // region Track Discovery & Streaming PCM Decode

  private class SelectedTrack(
    val index: Int,
    val format: MediaFormat,
    val mime: String,
    val decoderName: String?
  )

  private fun findDecodableAudioTrack(extractor: MediaExtractor): SelectedTrack? {
    val codecList = MediaCodecList(MediaCodecList.REGULAR_CODECS)
    val allCodecs = codecList.codecInfos
    for (i in 0 until extractor.trackCount) {
      val format = extractor.getTrackFormat(i)
      val mime = format.getString(MediaFormat.KEY_MIME) ?: continue
      if (!mime.startsWith("audio/")) continue
      // Swift: skip AC3 / E-AC3 / DTS ('dts ')
      val lower = mime.lowercase()
      if (lower == MediaFormat.MIMETYPE_AUDIO_AC3 ||
        lower == MediaFormat.MIMETYPE_AUDIO_EAC3 ||
        lower == "audio/eac3-joc" ||
        lower.startsWith("audio/vnd.dts")
      ) continue
      // Raw PCM (WAV) can always be read directly without MediaCodec quirks
      if (lower == MediaFormat.MIMETYPE_AUDIO_RAW) {
        return SelectedTrack(i, format, mime, null)
      }
      val exactName = runCatching { codecList.findDecoderForFormat(format) }.getOrNull()
      if (exactName != null) {
        return SelectedTrack(i, format, mime, exactName)
      }
      // Fallback: MediaExtractor formats often carry extra container keys that make
      // findDecoderForFormat return null even when a standard MIME decoder exists.
      val hasMimeDecoder = allCodecs.any { info ->
        !info.isEncoder && info.supportedTypes.any { it.equals(mime, ignoreCase = true) }
      }
      if (hasMimeDecoder) {
        return SelectedTrack(i, format, mime, null)
      }
    }
    return null
  }

  private fun resolveDuration(context: Context, source: ResolvedSource, format: MediaFormat): Double {
    val formatUs = runCatching {
      if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L
    }.getOrDefault(0L)
    if (formatUs > 0L) return formatUs / 1_000_000.0
    val retriever = MediaMetadataRetriever()
    return try {
      when (source) {
        is ResolvedSource.FilePath -> retriever.setDataSource(source.file.absolutePath)
        is ResolvedSource.ContentUri -> retriever.setDataSource(context, source.uri)
      }
      val ms = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
      ms / 1000.0
    } catch (_: Throwable) {
      0.0
    } finally {
      runCatching { retriever.release() }
    }
  }

  /** Growable primitive float list (avoids boxing for hour-long envelopes). */
  internal class FloatList(capacity: Int) {
    var data = FloatArray(max(16, capacity))
    var size = 0
    fun add(v: Float) {
      if (size == data.size) data = data.copyOf(data.size * 2)
      data[size++] = v
    }
    fun toArray(): FloatArray = data.copyOf(size)
  }

  /**
   * Frame accumulation target shared by the single-pass framer and the parallel grid writer.
   *
   * `sumSq`/`peak`/`count` are exposed as mutable properties because [FastResampler] keeps them in
   * local variables inside its hot loop and only writes them back once per `process()` call.
   */
  internal interface FrameSink {
    val samplesPerFrame: Int
    val eps: Float
    var sumSq: Double
    var peak: Float
    var count: Int

    /** Values arrive un-clamped; the sink itself applies `max(value, eps)`. */
    fun emitFrame(rms: Float, peakValue: Float)
    fun push(sample: Float)
    fun flushRemainder()
  }

  /**
   * Accumulates resampled mono samples into fixed-size frames
   * (vDSP_rmsqv / vDSP_maxmgv per `samplesPerFrame` window, remainder carried over).
   */
  internal class Framer(
    override val samplesPerFrame: Int,
    override val eps: Float,
    estimatedFrames: Int
  ) : FrameSink {
    val rmsFrames = FloatList(estimatedFrames)
    val peakFrames = FloatList(estimatedFrames)
    override var sumSq = 0.0
    override var peak = 0f
    override var count = 0

    override fun push(sample: Float) {
      sumSq += sample.toDouble() * sample.toDouble()
      val a = if (sample < 0f) -sample else sample
      if (a > peak) peak = a
      count++
      if (count == samplesPerFrame) emit()
    }

    fun emit() {
      val rms = sqrt(sumSq / count).toFloat()
      emitFrame(rms, peak)
      sumSq = 0.0
      peak = 0f
      count = 0
    }

    override fun emitFrame(rms: Float, peakValue: Float) {
      rmsFrames.add(max(rms, eps))
      peakFrames.add(max(peakValue, eps))
    }

    override fun flushRemainder() {
      if (count > 0) emit()
    }
  }

  /**
   * Writes frames straight into a pre-allocated global envelope grid, so parallel workers never
   * need a merge step. Frames outside `[startIndex, endIndexExclusive)` are discarded.
   *
   * [push]/[emitFrame] intentionally duplicate [Framer] semantics so a chunked run produces the
   * same numbers as a single pass.
   */
  internal class GridSink(
    private val rmsOut: FloatArray,
    private val peakOut: FloatArray,
    private val startIndex: Int,
    override val samplesPerFrame: Int,
    override val eps: Float
  ) : FrameSink {
    override var sumSq = 0.0
    override var peak = 0f
    override var count = 0

    /** Frame count may only be finalized after the run; set before decoding starts. */
    var endIndexExclusive = Int.MAX_VALUE

    private var next = startIndex

    /** Exclusive index of the last frame actually written (== [startIndex] when nothing was written). */
    var writtenEnd = startIndex
      private set

    override fun emitFrame(rms: Float, peakValue: Float) {
      val idx = next
      next++
      if (idx >= endIndexExclusive || idx >= rmsOut.size || idx < 0) return
      rmsOut[idx] = max(rms, eps)
      peakOut[idx] = max(peakValue, eps)
      if (idx + 1 > writtenEnd) writtenEnd = idx + 1
    }

    override fun push(sample: Float) {
      sumSq += sample.toDouble() * sample.toDouble()
      val a = if (sample < 0f) -sample else sample
      if (a > peak) peak = a
      count++
      if (count == samplesPerFrame) emitAndReset()
    }

    override fun flushRemainder() {
      if (count > 0) emitAndReset()
    }

    private fun emitAndReset() {
      val rms = sqrt(sumSq / count).toFloat()
      emitFrame(rms, peak)
      sumSq = 0.0
      peak = 0f
      count = 0
    }
  }

  /** Buffered little-endian 16-bit signed PCM sink for [FastResampler] (`directSamplePush = true`). */
  internal class Pcm16Sink(estimatedSamples: Int) : FrameSink {
    override val samplesPerFrame: Int = 1
    override val eps: Float = 1.0e-5f
    override var sumSq: Double = 0.0
    override var peak: Float = 0f
    override var count: Int = 0

    private val bos = java.io.ByteArrayOutputStream(max(1024, estimatedSamples * 2))
    private val chunkBuf = ByteArray(8192)
    private var chunkPos = 0

    override fun emitFrame(rms: Float, peakValue: Float) {}

    override fun push(sample: Float) {
      val clamped = sample.coerceIn(-1.0f, 1.0f)
      val s16 = (clamped * 32767.0f).toInt().coerceIn(-32768, 32767)
      chunkBuf[chunkPos++] = (s16 and 0xFF).toByte()
      chunkBuf[chunkPos++] = ((s16 ushr 8) and 0xFF).toByte()
      if (chunkPos >= chunkBuf.size) {
        bos.write(chunkBuf, 0, chunkPos)
        chunkPos = 0
      }
    }

    override fun flushRemainder() {
      if (chunkPos > 0) {
        bos.write(chunkBuf, 0, chunkPos)
        chunkPos = 0
      }
    }

    fun toByteArray(): ByteArray {
      flushRemainder()
      return bos.toByteArray()
    }
  }

  /**
   * Frame grid rules — MUST stay byte-for-byte identical to the historical single pass
   * (32ms cap / 20-25-40 fps picks keep the grid aligned with iOS golden vectors).
   */
  internal class FrameGrid(
    val framesPerSecond: Int,
    val sampleRate: Double,
    val samplesPerFrame: Int,
    val eps: Float,
    val targetFrames: Int
  )

  private fun frameGrid(totalDuration: Double): FrameGrid {
    val framesPerSecond: Int
    val sampleRate: Double
    if (totalDuration > 3600.0) {
      framesPerSecond = 20
      sampleRate = 8000.0
    } else if (totalDuration > 600.0) {
      framesPerSecond = 25
      sampleRate = 8000.0
    } else {
      framesPerSecond = 40
      sampleRate = 12000.0
    }
    val safeSampleRate = max(8000.0, min(sampleRate, 48000.0))
    val samplesPerFrame = max(1, (safeSampleRate / framesPerSecond.toDouble()).toInt())
    val eps = 1.0e-5f
    val targetFrames = max(1, ceil(totalDuration * framesPerSecond.toDouble()).toInt())
    return FrameGrid(framesPerSecond, safeSampleRate, samplesPerFrame, eps, targetFrames)
  }

  private fun decodeAudioFrames(
    extractor: MediaExtractor,
    track: SelectedTrack,
    totalDuration: Double,
    onPartialEnvelope: ((DecodedEnvelope, Double) -> Unit)?,
    isCancelled: () -> Boolean
  ): DecodedEnvelope {
    val grid = frameGrid(totalDuration)
    val framesPerSecond = grid.framesPerSecond
    val safeSampleRate = grid.sampleRate
    val samplesPerFrame = grid.samplesPerFrame
    val eps = grid.eps
    val estimatedFrames = grid.targetFrames
    val framer = Framer(samplesPerFrame, eps, estimatedFrames)

    val firstEmitThreshold = framesPerSecond * 35
    val secondEmitThreshold = framesPerSecond * 120
    var didEmitFirst = false
    var didEmitSecond = false

    fun maybeEmitPartial() {
      if (didEmitSecond) return
      val count = framer.rmsFrames.size
      if (!didEmitFirst && count >= firstEmitThreshold) {
        didEmitFirst = true
        if (onPartialEnvelope != null) {
          val partialDur = count.toDouble() / framesPerSecond.toDouble()
          onPartialEnvelope(
            makeEnvelope(framer.rmsFrames.toArray(), framer.peakFrames.toArray(), framesPerSecond, eps),
            partialDur
          )
        }
      } else if (!didEmitSecond && count >= secondEmitThreshold) {
        didEmitSecond = true
        if (onPartialEnvelope != null) {
          val partialDur = count.toDouble() / framesPerSecond.toDouble()
          onPartialEnvelope(
            makeEnvelope(framer.rmsFrames.toArray(), framer.peakFrames.toArray(), framesPerSecond, eps),
            partialDur
          )
        }
      }
    }

    /** Reusable primitive arrays so `toMono` uses a single bulk JNI copy per buffer instead of per-sample DirectByteBuffer gets. */
    val monoScratch = MonoScratch()

    // Direct raw PCM path for WAV (audio/raw) — avoids MediaCodec raw decoder quirks
    if (track.mime.equals(MediaFormat.MIMETYPE_AUDIO_RAW, ignoreCase = true)) {
      extractor.selectTrack(track.index)
      val channels = max(1, track.format.safeInt(MediaFormat.KEY_CHANNEL_COUNT, 1))
      val inRate = max(1, track.format.safeInt(MediaFormat.KEY_SAMPLE_RATE, 44100))
      val encoding = track.format.safeInt(MediaFormat.KEY_PCM_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
      val resampler = FastResampler(inRate, safeSampleRate.toInt(), framer)
      val rawBuf = ByteBuffer.allocateDirect(64 * 1024).order(ByteOrder.LITTLE_ENDIAN)
      while (true) {
        if (isCancelled()) throw VADAnalyzerError.Cancelled()
        rawBuf.clear()
        val read = extractor.readSampleData(rawBuf, 0)
        if (read < 0) break
        if (read > 0) {
          rawBuf.limit(read)
          val frames = toMono(rawBuf, read, channels, encoding, monoScratch)
          resampler.process(monoScratch.mono, frames)
          maybeEmitPartial()
        }
        if (!extractor.advance()) break
      }
      resampler.flush()
      framer.flushRemainder()
      if (framer.rmsFrames.size == 0) {
        throw VADAnalyzerError.ReaderInitFailed("No audio frames decoded")
      }
      return makeEnvelope(framer.rmsFrames.toArray(), framer.peakFrames.toArray(), framesPerSecond, eps)
    }

    val codec = try {
      if (track.decoderName != null) {
        MediaCodec.createByCodecName(track.decoderName)
      } else {
        MediaCodec.createDecoderByType(track.mime)
      }
    } catch (e: Exception) {
      throw VADAnalyzerError.ReaderInitFailed(e.message ?: "Cannot create decoder")
    }

    try {
      try {
        codec.configure(track.format, null, null, 0)
        codec.start()
      } catch (e: Exception) {
        throw VADAnalyzerError.ReaderInitFailed(e.message ?: "Cannot add audio track output")
      }
      extractor.selectTrack(track.index)

      var outChannels = max(1, track.format.safeInt(MediaFormat.KEY_CHANNEL_COUNT, 1))
      var outRate = max(1, track.format.safeInt(MediaFormat.KEY_SAMPLE_RATE, 44100))
      var pcmEncoding = AudioFormat.ENCODING_PCM_16BIT
      var resampler: FastResampler? = null

      fun applyOutputFormat(fmt: MediaFormat) {
        outChannels = max(1, fmt.safeInt(MediaFormat.KEY_CHANNEL_COUNT, outChannels))
        val newRate = max(1, fmt.safeInt(MediaFormat.KEY_SAMPLE_RATE, outRate))
        pcmEncoding = fmt.safeInt(MediaFormat.KEY_PCM_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
        if (resampler == null || newRate != outRate) {
          resampler?.flush()
          outRate = newRate
          resampler = FastResampler(outRate, safeSampleRate.toInt(), framer)
        }
      }

      val info = MediaCodec.BufferInfo()
      var inputDone = false
      var outputDone = false
      var idleSpins = 0
      var failure: String? = null

      while (!outputDone) {
        if (isCancelled()) throw VADAnalyzerError.Cancelled()

        var progressed = false

        // Non-blocking drain of all ready input buffers (avoids 10ms sleeps per frame)
        while (!inputDone) {
          val inIdx = codec.dequeueInputBuffer(0)
          if (inIdx < 0) break
          progressed = true
          val inBuf = codec.getInputBuffer(inIdx)
          val size = if (inBuf != null) {
            inBuf.clear()
            runCatching { extractor.readSampleData(inBuf, 0) }.getOrDefault(-1)
          } else -1
          if (size < 0) {
            codec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            inputDone = true
          } else {
            codec.queueInputBuffer(inIdx, 0, size, max(0L, extractor.sampleTime), 0)
            extractor.advance()
          }
        }

        // Drain all ready output buffers; only block briefly (250us) if neither input nor output made progress
        var firstOut = true
        while (!outputDone) {
          val timeoutUs = if (firstOut && !progressed) 250L else 0L
          firstOut = false
          val outIdx = try {
            codec.dequeueOutputBuffer(info, timeoutUs)
          } catch (e: IllegalStateException) {
            failure = e.message ?: "Decoder failed"
            outputDone = true
            break
          }
          when {
            outIdx >= 0 -> {
              progressed = true
              idleSpins = 0
              if (resampler == null) applyOutputFormat(codec.outputFormat)
              val isConfig = (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0
              val outBuf = codec.getOutputBuffer(outIdx)
              if (!isConfig && outBuf != null && info.size > 0) {
                outBuf.position(info.offset)
                outBuf.limit(info.offset + info.size)
                outBuf.order(ByteOrder.nativeOrder())
                val frames = toMono(outBuf, info.size, outChannels, pcmEncoding, monoScratch)
                resampler!!.process(monoScratch.mono, frames)
              }
              codec.releaseOutputBuffer(outIdx, false)
              if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outputDone = true

              // Progressive partial emissions (same thresholds & else-if gating as Swift)
              maybeEmitPartial()
            }
            outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
              progressed = true
              applyOutputFormat(codec.outputFormat)
            }
            else -> {
              if (!progressed && inputDone) {
                idleSpins++
                if (idleSpins > 1500) outputDone = true // ~3s with no output after EOS
              }
              break
            }
          }
        }
      }

      resampler?.flush()
      framer.flushRemainder()

      if (failure != null || framer.rmsFrames.size == 0) {
        throw VADAnalyzerError.ReaderInitFailed(failure ?: "No audio frames decoded")
      }
      return makeEnvelope(framer.rmsFrames.toArray(), framer.peakFrames.toArray(), framesPerSecond, eps)
    } finally {
      runCatching { codec.stop() }
      runCatching { codec.release() }
    }
  }

  /**
   * Worker path: decodes `[startSec, endSec)` with its own [MediaExtractor] and [MediaCodec]
   * (parallel-safe by construction — no shared state with the parent or the other workers),
   * downmixes + resamples to [targetRate] and streams frames into [sink].
   *
   * Boundary alignment: seek 0.5 s early and then drop `(startSec - firstPts) * outRate` mono
   * samples, so the frame grid keeps the same absolute origin as the single pass.
   */
  private fun decodeRange(
    context: Context,
    source: ResolvedSource,
    trackIndex: Int,
    mime: String,
    decoderName: String?,
    startSec: Double,
    endSec: Double,
    targetRate: Int,
    sink: FrameSink,
    directSamplePush: Boolean = false,
    isCancelled: () -> Boolean
  ) {
    val extractor = MediaExtractor()
    var codec: MediaCodec? = null
    try {
      when (source) {
        is ResolvedSource.FilePath -> extractor.setDataSource(source.file.absolutePath)
        is ResolvedSource.ContentUri -> extractor.setDataSource(context, source.uri, null)
      }
      extractor.selectTrack(trackIndex)
      // Every worker reads its own MediaFormat instance; the parent's is never shared.
      val format = extractor.getTrackFormat(trackIndex)

      val startUs = max(0L, (startSec * 1_000_000.0).toLong())
      val endUs = max(startUs, (endSec * 1_000_000.0).toLong())
      val seekStartSec = max(0.0, startSec - 0.5)
      extractor.seekTo((seekStartSec * 1_000_000.0).toLong(), MediaExtractor.SEEK_TO_CLOSEST_SYNC)

      if (mime.equals(MediaFormat.MIMETYPE_AUDIO_RAW, ignoreCase = true)) {
        val channels = max(1, format.safeInt(MediaFormat.KEY_CHANNEL_COUNT, 1))
        val inRate = max(1, format.safeInt(MediaFormat.KEY_SAMPLE_RATE, 44100))
        val encoding = format.safeInt(MediaFormat.KEY_PCM_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
        val monoScratch = MonoScratch()
        val resampler = FastResampler(inRate, targetRate, sink, directSamplePush)
        val rawBuf = ByteBuffer.allocateDirect(64 * 1024).order(ByteOrder.LITTLE_ENDIAN)
        var pendingSkip = -1L
        while (true) {
          if (isCancelled()) throw VADAnalyzerError.Cancelled()
          val sampleTime = runCatching { extractor.sampleTime }.getOrDefault(-1L)
          if (sampleTime < 0L || sampleTime >= endUs) break
          rawBuf.clear()
          val read = extractor.readSampleData(rawBuf, 0)
          if (read < 0) break
          if (read > 0) {
            rawBuf.limit(read)
            var frames = toMono(rawBuf, read, channels, encoding, monoScratch)
            if (pendingSkip < 0L) {
              val skipSec = max(0.0, startSec - sampleTime / 1_000_000.0)
              val maxPlausible = max(0.0, startSec - seekStartSec) + 0.25
              pendingSkip = (min(skipSec, maxPlausible) * inRate + 0.5).toLong()
            }
            if (frames > 0 && pendingSkip > 0L) {
              val skip = min(frames.toLong(), pendingSkip).toInt()
              pendingSkip -= skip
              if (skip >= frames) {
                frames = 0
              } else {
                System.arraycopy(monoScratch.mono, skip, monoScratch.mono, 0, frames - skip)
                frames -= skip
              }
            }
            if (frames > 0) resampler.process(monoScratch.mono, frames)
          }
          if (!extractor.advance()) break
        }
        resampler.flush()
        sink.flushRemainder()
        return
      }

      val created = try {
        if (decoderName != null) {
          MediaCodec.createByCodecName(decoderName)
        } else {
          MediaCodec.createDecoderByType(mime)
        }
      } catch (e: Exception) {
        throw VADAnalyzerError.ReaderInitFailed(e.message ?: "Cannot create decoder")
      }
      codec = created
      try {
        created.configure(format, null, null, 0)
        created.start()
      } catch (e: Exception) {
        throw VADAnalyzerError.ReaderInitFailed(e.message ?: "Cannot add audio track output")
      }

      val monoScratch = MonoScratch()
      var outChannels = max(1, format.safeInt(MediaFormat.KEY_CHANNEL_COUNT, 1))
      var outRate = max(1, format.safeInt(MediaFormat.KEY_SAMPLE_RATE, 44100))
      var pcmEncoding = AudioFormat.ENCODING_PCM_16BIT
      var resampler: FastResampler? = null
      /** Mono samples to drop before the chunk origin; -1 until the first output PTS is known. */
      var pendingSkip = -1L

      fun applyOutputFormat(fmt: MediaFormat) {
        outChannels = max(1, fmt.safeInt(MediaFormat.KEY_CHANNEL_COUNT, outChannels))
        val newRate = max(1, fmt.safeInt(MediaFormat.KEY_SAMPLE_RATE, outRate))
        pcmEncoding = fmt.safeInt(MediaFormat.KEY_PCM_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
        if (resampler == null || newRate != outRate) {
          resampler?.flush()
          outRate = newRate
          resampler = FastResampler(outRate, targetRate, sink, directSamplePush)
        }
      }

      val info = MediaCodec.BufferInfo()
      var inputDone = false
      var outputDone = false
      var idleSpins = 0
      var failure: String? = null
      // Container PTS of the first sample read — fallback when a decoder reports a bogus first
      // output PTS (0 or negative priming PTS).
      var firstInputPtsUs = Long.MIN_VALUE

      while (!outputDone) {
        if (isCancelled()) throw VADAnalyzerError.Cancelled()

        var progressed = false

        while (!inputDone) {
          val inIdx = created.dequeueInputBuffer(0)
          if (inIdx < 0) break
          progressed = true
          val inBuf = created.getInputBuffer(inIdx)
          val sampleTime = runCatching { extractor.sampleTime }.getOrDefault(-1L)
          val size = if (inBuf == null || sampleTime < 0L || sampleTime >= endUs) {
            -1
          } else {
            inBuf.clear()
            runCatching { extractor.readSampleData(inBuf, 0) }.getOrDefault(-1)
          }
          if (size < 0) {
            created.queueInputBuffer(inIdx, 0, 0, max(0L, sampleTime), MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            inputDone = true
          } else {
            if (firstInputPtsUs == Long.MIN_VALUE) firstInputPtsUs = sampleTime
            created.queueInputBuffer(inIdx, 0, size, max(0L, sampleTime), 0)
            extractor.advance()
          }
        }

        var firstOut = true
        while (!outputDone) {
          val timeoutUs = if (firstOut && !progressed) 250L else 0L
          firstOut = false
          val outIdx = try {
            created.dequeueOutputBuffer(info, timeoutUs)
          } catch (e: IllegalStateException) {
            failure = e.message ?: "Decoder failed"
            outputDone = true
            break
          }
          when {
            outIdx >= 0 -> {
              progressed = true
              idleSpins = 0
              if (resampler == null) applyOutputFormat(created.outputFormat)
              val isConfig = (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0
              val outBuf = created.getOutputBuffer(outIdx)
              if (!isConfig && outBuf != null && info.size > 0) {
                outBuf.position(info.offset)
                outBuf.limit(info.offset + info.size)
                outBuf.order(ByteOrder.nativeOrder())
                var frames = toMono(outBuf, info.size, outChannels, pcmEncoding, monoScratch)
                if (pendingSkip < 0L) {
                  // Prefer the first output PTS (it is the true decode origin). Decoders that report
                  // 0/negative for the first buffer fall back to the container PTS of the first
                  // sample read, and the result is clamped to what the 0.5s seek padding can
                  // legitimately require — a bogus PTS must never swallow a whole chunk.
                  val outPtsUs = info.presentationTimeUs
                  val originUs = if (outPtsUs > 0L) outPtsUs else firstInputPtsUs
                  val skipSec = if (originUs == Long.MIN_VALUE) {
                    0.0
                  } else {
                    max(0.0, startSec - originUs / 1_000_000.0)
                  }
                  val maxPlausible = max(0.0, startSec - seekStartSec) + 0.25
                  pendingSkip = (min(skipSec, maxPlausible) * outRate + 0.5).toLong()
                }
                if (frames > 0 && pendingSkip > 0L) {
                  val skip = min(frames.toLong(), pendingSkip).toInt()
                  pendingSkip -= skip
                  if (skip >= frames) {
                    frames = 0
                  } else {
                    System.arraycopy(monoScratch.mono, skip, monoScratch.mono, 0, frames - skip)
                    frames -= skip
                  }
                }
                if (frames > 0) resampler!!.process(monoScratch.mono, frames)
              }
              created.releaseOutputBuffer(outIdx, false)
              if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outputDone = true
            }
            outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
              progressed = true
              applyOutputFormat(created.outputFormat)
            }
            else -> {
              if (!progressed && inputDone) {
                idleSpins++
                if (idleSpins > 1500) outputDone = true // ~3s with no output after EOS
              }
              break
            }
          }
        }
      }

      resampler?.flush()
      sink.flushRemainder()

      if (failure != null) {
        throw VADAnalyzerError.ReaderInitFailed(failure)
      }
    } finally {
      codec?.let {
        runCatching { it.stop() }
        runCatching { it.release() }
      }
      runCatching { extractor.release() }
    }
  }

  /**
   * Chunk split arithmetic, shared by the orchestrator and the JVM equivalence tests so the tests
   * validate the real boundaries instead of a copy.
   */
  internal class ChunkPlan(
    val startFrame: Int,
    val endFrameExclusive: Int,
    val startSec: Double,
    val endSec: Double
  )

  internal fun planChunks(
    targetFrames: Int,
    framesPerSecond: Int,
    workers: Int,
    totalDuration: Double
  ): List<ChunkPlan> {
    val chunkFrames = max(1, ceil(targetFrames.toDouble() / workers).toInt())
    return (0 until workers).map { k ->
      val startFrame = k * chunkFrames
      val endSec = if (k == workers - 1) {
        totalDuration
      } else {
        min(totalDuration, (k + 1) * chunkFrames.toDouble() / framesPerSecond.toDouble())
      }
      ChunkPlan(
        startFrame = startFrame,
        endFrameExclusive = min(targetFrames, (k + 1) * chunkFrames),
        startSec = startFrame.toDouble() / framesPerSecond.toDouble(),
        endSec = endSec
      )
    }
  }

  /**
   * Splits the timeline into [workers] contiguous chunks, decodes them in parallel and writes the
   * envelopes straight into one pre-allocated grid (no merge step).
   *
   * Throws [VADAnalyzerError.Cancelled] for user cancellation; any other throwable means the
   * attempt failed and the caller should degrade to fewer workers / the single pass.
   */
  private fun decodeParallel(
    context: Context,
    source: ResolvedSource,
    track: SelectedTrack,
    totalDuration: Double,
    grid: FrameGrid,
    workers: Int,
    onProgress: ((Double) -> Unit)?,
    onPartialEnvelope: ((DecodedEnvelope, Double) -> Unit)?,
    isCancelled: () -> Boolean
  ): DecodedEnvelope {
    val fps = grid.framesPerSecond
    val eps = grid.eps
    val targetFrames = grid.targetFrames
    val rmsOut = FloatArray(targetFrames + fps * 2)
    val peakOut = FloatArray(targetFrames + fps * 2)
    val chunks = planChunks(targetFrames, fps, workers, totalDuration)

    Log.d(
      "SpeaterVad",
      "parallel analyze workers=$workers targetFrames=$targetFrames fps=$fps"
    )

    val lock = Any()
    val internalAbort = AtomicBoolean(false)
    val chunkEnds = IntArray(workers)
    val completed = BooleanArray(workers)
    var firstFailure: Throwable? = null
    var doneCount = 0
    var halfEmitted = false

    val pool = Executors.newFixedThreadPool(workers) { runnable ->
      Thread(runnable, "SpeaterVad-VadWorker").apply { isDaemon = true }
    }
    val futures = ArrayList<Future<*>>(workers)
    try {
      for (k in 0 until workers) {
        val workerIndex = k
        pool.submit(
          Runnable {
            val plan = chunks[workerIndex]
            val startFrame = plan.startFrame
            val startedAt = System.nanoTime()
            try {
              if (!internalAbort.get() && !isCancelled()) {
                val sink = GridSink(rmsOut, peakOut, startFrame, grid.samplesPerFrame, eps)
                // +1s of boundary slack; anything past that is dropped by the sink.
                sink.endIndexExclusive = min(rmsOut.size, plan.endFrameExclusive + fps)
                decodeRange(
                  context = context,
                  source = source,
                  trackIndex = track.index,
                  mime = track.mime,
                  decoderName = track.decoderName,
                  startSec = plan.startSec,
                  endSec = plan.endSec,
                  targetRate = grid.sampleRate.toInt(),
                  sink = sink,
                  isCancelled = {
                    internalAbort.get() || isCancelled() || Thread.currentThread().isInterrupted
                  }
                )

                Log.d(
                  "SpeaterVad",
                  "chunk ${workerIndex + 1}/$workers done in ${(System.nanoTime() - startedAt) / 1_000_000}ms"
                )

                synchronized(lock) {
                  chunkEnds[workerIndex] = max(startFrame, sink.writtenEnd)
                  completed[workerIndex] = true
                  doneCount++
                  // JS listener failures must never abort a decode that already succeeded.
                  runCatching { onProgress?.invoke(doneCount.toDouble() / workers.toDouble() * 0.98) }

                  // Emit one partial envelope once the contiguous prefix crosses 50%.
                  if (!halfEmitted && targetFrames >= fps * 120) {
                    var prefixFrames = 0
                    var j = 0
                    while (j < workers && completed[j]) {
                      prefixFrames = max(prefixFrames, chunkEnds[j])
                      j++
                    }
                    if (prefixFrames >= targetFrames / 2 && prefixFrames > 0) {
                      halfEmitted = true
                      runCatching {
                        onPartialEnvelope?.invoke(
                          makeEnvelope(
                            rmsOut.copyOf(prefixFrames),
                            peakOut.copyOf(prefixFrames),
                            fps,
                            eps
                          ),
                          prefixFrames.toDouble() / fps.toDouble()
                        )
                      }
                    }
                  }
                }
              }
            } catch (t: Throwable) {
              if (t !is VADAnalyzerError.Cancelled) {
                synchronized(lock) { if (firstFailure == null) firstFailure = t }
                internalAbort.set(true)
              }
            }
          }
        ).also { futures.add(it) }
      }

      for (future in futures) {
        try {
          future.get()
        } catch (_: InterruptedException) {
          internalAbort.set(true)
          Thread.currentThread().interrupt()
          throw VADAnalyzerError.Cancelled()
        } catch (_: ExecutionException) {
          // Worker bodies never rethrow; failures are recorded in `firstFailure`.
        }
      }

      if (isCancelled()) throw VADAnalyzerError.Cancelled()
      val failure = synchronized(lock) { firstFailure }
      if (failure != null) throw failure
      val allCompleted = synchronized(lock) { completed.all { it } }
      if (!allCompleted) throw VADAnalyzerError.Cancelled()

      val frameCount = synchronized(lock) { chunkEnds.maxOrNull() ?: 0 }
      if (frameCount <= 0) throw VADAnalyzerError.ReaderInitFailed("No audio frames decoded")

      return makeEnvelope(rmsOut.copyOf(frameCount), peakOut.copyOf(frameCount), fps, eps)
    } finally {
      pool.shutdownNow()
    }
  }

  private fun MediaFormat.safeInt(key: String, fallback: Int): Int =
    try {
      if (containsKey(key)) getInteger(key) else fallback
    } catch (_: Throwable) {
      fallback
    }

  internal class MonoScratch {
    var mono = FloatArray(16384)
    var shorts = ShortArray(32768)
    var floats = FloatArray(16384)
    var bytes = ByteArray(32768)
    var ints = IntArray(16384)
  }

  /** Interleaved PCM → mono Float32 in [-1, 1] using single bulk copy per buffer. */
  internal fun toMono(
    buf: ByteBuffer,
    byteSize: Int,
    channels: Int,
    encoding: Int,
    scratch: MonoScratch
  ): Int {
    val bytesPerSample = when (encoding) {
      AudioFormat.ENCODING_PCM_FLOAT -> 4
      AudioFormat.ENCODING_PCM_8BIT -> 1
      ENCODING_PCM_24BIT_PACKED -> 3
      ENCODING_PCM_32BIT -> 4
      else -> 2
    }
    val frames = byteSize / (bytesPerSample * channels)
    if (frames <= 0) return 0
    if (scratch.mono.size < frames) scratch.mono = FloatArray(frames)
    val out = scratch.mono
    val totalSamples = frames * channels
    val invCh = 1.0f / channels
    when (encoding) {
      AudioFormat.ENCODING_PCM_FLOAT -> {
        if (scratch.floats.size < totalSamples) scratch.floats = FloatArray(totalSamples)
        val arr = scratch.floats
        buf.asFloatBuffer().get(arr, 0, totalSamples)
        if (channels == 1) {
          System.arraycopy(arr, 0, out, 0, frames)
        } else {
          var idx = 0
          for (f in 0 until frames) {
            var acc = 0f
            for (c in 0 until channels) acc += arr[idx++]
            out[f] = acc * invCh
          }
        }
      }
      AudioFormat.ENCODING_PCM_8BIT -> {
        if (scratch.bytes.size < totalSamples) scratch.bytes = ByteArray(totalSamples)
        val arr = scratch.bytes
        buf.get(arr, 0, totalSamples)
        var idx = 0
        for (f in 0 until frames) {
          var acc = 0f
          for (c in 0 until channels) acc += ((arr[idx++].toInt() and 0xff) - 128) * (1f / 128f)
          out[f] = if (channels == 1) acc else acc * invCh
        }
      }
      ENCODING_PCM_24BIT_PACKED -> {
        val totalBytes = totalSamples * 3
        if (scratch.bytes.size < totalBytes) scratch.bytes = ByteArray(totalBytes)
        val arr = scratch.bytes
        buf.get(arr, 0, totalBytes)
        var idx = 0
        val little = buf.order() == ByteOrder.LITTLE_ENDIAN
        for (f in 0 until frames) {
          var acc = 0f
          for (c in 0 until channels) {
            val b0 = arr[idx].toInt() and 0xff
            val b1 = arr[idx + 1].toInt() and 0xff
            val b2 = arr[idx + 2].toInt()
            idx += 3
            val v = if (little) (b2 shl 16) or (b1 shl 8) or b0
            else ((b0.toByte().toInt()) shl 16) or (b1 shl 8) or (b2 and 0xff)
            acc += v * (1f / 8388608f)
          }
          out[f] = if (channels == 1) acc else acc * invCh
        }
      }
      ENCODING_PCM_32BIT -> {
        if (scratch.ints.size < totalSamples) scratch.ints = IntArray(totalSamples)
        val arr = scratch.ints
        buf.asIntBuffer().get(arr, 0, totalSamples)
        var idx = 0
        for (f in 0 until frames) {
          var acc = 0f
          for (c in 0 until channels) acc += (arr[idx++].toDouble() / 2147483648.0).toFloat()
          out[f] = if (channels == 1) acc else acc * invCh
        }
      }
      else -> {
        // 16-bit PCM (99.9% of Android MediaCodec decoders) — single bulk JNI copy into ShortArray
        if (scratch.shorts.size < totalSamples) scratch.shorts = ShortArray(totalSamples)
        val arr = scratch.shorts
        buf.asShortBuffer().get(arr, 0, totalSamples)
        val scale = (1.0f / 32768.0f) * invCh
        if (channels == 1) {
          for (f in 0 until frames) out[f] = arr[f] * scale
        } else if (channels == 2) {
          var idx = 0
          for (f in 0 until frames) {
            out[f] = (arr[idx].toInt() + arr[idx + 1].toInt()) * scale
            idx += 2
          }
        } else {
          var idx = 0
          for (f in 0 until frames) {
            var acc = 0
            for (c in 0 until channels) acc += arr[idx++].toInt()
            out[f] = acc * scale
          }
        }
      }
    }
    return frames
  }

  private const val ENCODING_PCM_24BIT_PACKED = 21 // AudioFormat.ENCODING_PCM_24BIT_PACKED (API 31)
  private const val ENCODING_PCM_32BIT = 22 // AudioFormat.ENCODING_PCM_32BIT (API 31)

  /**
   * Zero-allocation streaming resampler for VAD energy envelopes:
   * - Downsampling (inRate > outRate, the 99% case: 44.1/48 kHz → 8/12 kHz):
   *   exact fractional area-averaging (boxcar anti-aliasing filter), O(1) per input sample (~20x faster than FIR sinc).
   * - Upsampling (inRate < outRate, e.g. 8 kHz → 12 kHz):
   *   linear interpolation on the exact output sample grid.
   * - Equal rates: direct passthrough.
   */
  internal class FastResampler(
    private val inRate: Int,
    private val outRate: Int,
    private val sink: FrameSink,
    private val directSamplePush: Boolean = false
  ) {
    private val step = inRate.toDouble() / outRate.toDouble()
    private val invStep = outRate.toDouble() / inRate.toDouble()

    // Downsample state: integrates input across each [k*step, (k+1)*step) output interval
    private var binRem = step
    private var binAcc = 0.0

    // Upsample state
    private var prevSample = 0f
    private var hasPrev = false
    private var phase = 0.0

    fun process(input: FloatArray, count: Int) {
      if (count <= 0) return
      if (directSamplePush) {
        processDirectSamples(input, count)
        return
      }
      val spf = sink.samplesPerFrame
      var fSumSq = sink.sumSq
      var fPeak = sink.peak
      var fCount = sink.count

      if (inRate == outRate) {
        for (i in 0 until count) {
          val cur = input[i]
          val d = cur.toDouble()
          fSumSq += d * d
          val a = if (cur < 0f) -cur else cur
          if (a > fPeak) fPeak = a
          fCount++
          if (fCount == spf) {
            sink.emitFrame(sqrt(fSumSq / spf).toFloat(), fPeak)
            fSumSq = 0.0
            fPeak = 0f
            fCount = 0
          }
        }
        sink.sumSq = fSumSq
        sink.peak = fPeak
        sink.count = fCount
        return
      }

      if (inRate > outRate) {
        var rem = binRem
        var acc = binAcc
        val s = step
        val inv = invStep
        for (i in 0 until count) {
          val v = input[i].toDouble()
          if (rem > 1.0) {
            acc += v
            rem -= 1.0
          } else {
            acc += v * rem
            val outSample = (acc * inv).toFloat()
            val d = outSample.toDouble()
            fSumSq += d * d
            val a = if (outSample < 0f) -outSample else outSample
            if (a > fPeak) fPeak = a
            fCount++
            if (fCount == spf) {
              sink.emitFrame(sqrt(fSumSq / spf).toFloat(), fPeak)
              fSumSq = 0.0
              fPeak = 0f
              fCount = 0
            }
            val leftover = 1.0 - rem
            acc = v * leftover
            rem = s - leftover
          }
        }
        binRem = rem
        binAcc = acc
        sink.sumSq = fSumSq
        sink.peak = fPeak
        sink.count = fCount
      } else {
        // Upsampling (inRate < outRate): step < 1.0
        val s = step
        var ph = phase
        for (i in 0 until count) {
          val cur = input[i]
          if (!hasPrev) {
            prevSample = cur
            hasPrev = true
            val d = cur.toDouble()
            fSumSq += d * d
            val a = if (cur < 0f) -cur else cur
            if (a > fPeak) fPeak = a
            fCount++
            if (fCount == spf) {
              sink.emitFrame(sqrt(fSumSq / spf).toFloat(), fPeak)
              fSumSq = 0.0
              fPeak = 0f
              fCount = 0
            }
            ph = s
          } else {
            while (ph <= 1.0) {
              val interp = prevSample + (cur - prevSample) * ph.toFloat()
              val d = interp.toDouble()
              fSumSq += d * d
              val a = if (interp < 0f) -interp else interp
              if (a > fPeak) fPeak = a
              fCount++
              if (fCount == spf) {
                sink.emitFrame(sqrt(fSumSq / spf).toFloat(), fPeak)
                fSumSq = 0.0
                fPeak = 0f
                fCount = 0
              }
              ph += s
            }
            ph -= 1.0
            prevSample = cur
          }
        }
        phase = ph
        sink.sumSq = fSumSq
        sink.peak = fPeak
        sink.count = fCount
      }
    }

    private fun processDirectSamples(input: FloatArray, count: Int) {
      if (inRate == outRate) {
        for (i in 0 until count) {
          sink.push(input[i])
        }
        return
      }

      if (inRate > outRate) {
        var rem = binRem
        var acc = binAcc
        val s = step
        val inv = invStep
        for (i in 0 until count) {
          val v = input[i].toDouble()
          if (rem > 1.0) {
            acc += v
            rem -= 1.0
          } else {
            acc += v * rem
            sink.push((acc * inv).toFloat())
            val leftover = 1.0 - rem
            acc = v * leftover
            rem = s - leftover
          }
        }
        binRem = rem
        binAcc = acc
      } else {
        val s = step
        var ph = phase
        for (i in 0 until count) {
          val cur = input[i]
          if (!hasPrev) {
            prevSample = cur
            hasPrev = true
            sink.push(cur)
            ph = s
          } else {
            while (ph <= 1.0) {
              val interp = prevSample + (cur - prevSample) * ph.toFloat()
              sink.push(interp)
              ph += s
            }
            ph -= 1.0
            prevSample = cur
          }
        }
        phase = ph
      }
    }

    fun flush() {
      if (inRate > outRate) {
        val covered = step - binRem
        if (covered > 1e-6) {
          sink.push((binAcc / covered).toFloat())
        }
        binAcc = 0.0
        binRem = step
      }
    }
  }

  internal fun makeEnvelope(
    rmsFrames: FloatArray,
    peakFrames: FloatArray,
    framesPerSecond: Int,
    eps: Float
  ): DecodedEnvelope {
    val rmsDb = convertToDecibels(rmsFrames)
    val peakDb = convertToDecibels(peakFrames)
    var globalPeakAmp = eps
    if (rmsFrames.isNotEmpty()) {
      globalPeakAmp = rmsFrames[0]
      for (v in rmsFrames) if (v > globalPeakAmp) globalPeakAmp = v
    }
    var peakDbMax = -100.0f
    if (peakDb.isNotEmpty()) {
      peakDbMax = peakDb[0]
      for (v in peakDb) if (v > peakDbMax) peakDbMax = v
    }
    return DecodedEnvelope(rmsFrames, rmsDb, peakDb, framesPerSecond, globalPeakAmp, peakDbMax)
  }

  // Exact xpeater_audio Global-Peak Linear Scaling (Zero artificial compression/boost)
  internal fun makeWaveformData(decoded: DecodedEnvelope, duration: Double): WaveformData {
    val totalCount = decoded.rmsFrames.size
    var noiseFloorDb = -50.0f
    if (totalCount > 0) {
      val sorted = decoded.rmsDb.copyOf().also { it.sort() }
      val bottom = max(1, totalCount / 5)
      var s = 0f
      for (i in 0 until bottom) s += sorted[i]
      noiseFloorDb = s / bottom.toFloat()
    }
    val denom = max(decoded.globalPeakAmp, 1.0e-4f)
    val scale = 1.0f / denom
    val amps = FloatArray(totalCount)
    val rms = decoded.rmsFrames
    for (i in 0 until totalCount) {
      amps[i] = rms[i] * scale
    }
    return WaveformData(
      amplitudes = amps,
      dbLevels = decoded.rmsDb,
      peakDBLevels = decoded.peakDb,
      duration = duration,
      samplesPerSecond = decoded.framesPerSecond,
      averageNoiseFloorDB = noiseFloorDb,
      peakDB = decoded.peakDbMax
    )
  }

  /** vDSP_vdbcon(flag=1, ref=1) + vDSP_vclip(-100, 0) */
  private fun convertToDecibels(amplitudes: FloatArray): FloatArray {
    val db = FloatArray(amplitudes.size)
    for (i in amplitudes.indices) {
      val a = amplitudes[i]
      var v = if (a > 0f) (20.0 * log10(a.toDouble())).toFloat() else -100.0f
      if (v.isNaN() || v < -100.0f) v = -100.0f
      if (v > 0.0f) v = 0.0f
      db[i] = v
    }
    return db
  }

  // endregion

  // region VAD Segmentation & Valley Split (xpeater_audio 1:1)

  private data class Range(var start: Int, var end: Int)

  internal fun buildSegments(
    decoded: DecodedEnvelope,
    totalDuration: Double,
    sensitivity: SoundDetectionSensitivity,
    minSilenceDuration: Double,
    targetSegmentDuration: Double
  ): List<SentenceSegment> {
    val totalFrames = decoded.rmsDb.size
    if (totalFrames <= 0 || !(decoded.peakDbMax > -75.0f)) return emptyList()

    val rmsDb = decoded.rmsDb
    val peakDb = decoded.peakDb
    val silenceThresholdDb = sensitivity.thresholdDb
    val frameDur = totalDuration / totalFrames.toDouble()
    val sortedDb = rmsDb.copyOf().also { it.sort() }
    val bottomCount = max(1, totalFrames / 5)
    var bottomSum = 0f
    for (i in 0 until bottomCount) bottomSum += sortedDb[i]
    val noiseFloorDb = bottomSum / bottomCount.toFloat()
    val peakHeadroom = max(-6.0f, min(0.0f, decoded.peakDbMax + 12.0f))
    val enterThreshold = max(noiseFloorDb + sensitivity.snrMarginDb, silenceThresholdDb + peakHeadroom)
    val exitThreshold = enterThreshold - sensitivity.exitHysteresisDb

    val backScanFrames = max(1, (sensitivity.backScanSeconds / frameDur).toInt())
    val runs = ArrayList<Range>()
    var active = false
    var runStart = 0

    for (idx in 0 until totalFrames) {
      val entryDb = max(rmsDb[idx], peakDb[idx])
      if (active) {
        if (rmsDb[idx] < exitThreshold) {
          runs.add(Range(runStart, max(runStart, idx - 1)))
          active = false
        }
      } else if (entryDb >= enterThreshold) {
        active = true
        var back = idx
        while (back > 0 &&
          back > idx - backScanFrames &&
          max(rmsDb[back - 1], peakDb[back - 1]) >= exitThreshold
        ) {
          back -= 1
        }
        runStart = back
      }
    }
    if (active) runs.add(Range(runStart, totalFrames - 1))

    val minSilenceFrames = max(1, (max(0.12, minSilenceDuration) / frameDur).toInt())
    val minSpeechFrames = max(1, (0.20 / frameDur).toInt())
    var merged = ArrayList<Range>()
    for (run in runs) {
      val last = merged.lastOrNull()
      if (last != null && run.start <= last.end + minSilenceFrames) {
        last.end = max(last.end, run.end)
      } else {
        merged.add(Range(run.start, run.end))
      }
    }
    merged.removeAll { (it.end - it.start) < minSpeechFrames }

    if (merged.isEmpty()) merged = arrayListOf(Range(0, totalFrames - 1))

    val splitRanges: List<Range> = if (targetSegmentDuration > 0.5) {
      splitLongBlocksAtValleys(merged, rmsDb, frameDur, max(2.0, targetSegmentDuration))
    } else {
      merged
    }

    val segments = ArrayList<SentenceSegment>(splitRanges.size)
    for ((idx, range) in splitRanges.withIndex()) {
      val rawStart = range.start.toDouble() * frameDur
      val rawEnd = min(totalDuration, (range.end + 1).toDouble() * frameDur)

      val leadPad: Double = if (idx > 0) {
        val prevRawEnd = min(totalDuration, (splitRanges[idx - 1].end + 1).toDouble() * frameDur)
        val gap = max(0.0, rawStart - prevRawEnd)
        if (gap >= 0.10) min(0.03, gap * 0.18) else 0.0
      } else {
        min(0.04, rawStart)
      }

      val trailPad: Double = if (idx + 1 < splitRanges.size) {
        val nextRawStart = splitRanges[idx + 1].start.toDouble() * frameDur
        val gap = max(0.0, nextRawStart - rawEnd)
        if (gap >= 0.10) min(0.04, gap * 0.20) else 0.0
      } else {
        min(0.05, max(0.0, totalDuration - rawEnd))
      }

      val segStart = max(0.0, rawStart - leadPad)
      val segEnd = min(totalDuration, rawEnd + trailPad)
      if (segEnd - segStart < 0.20) continue

      segments.add(SentenceSegment.fromIndex(idx, segStart, segEnd))
    }
    return segments
  }

  private fun splitLongBlocksAtValleys(
    blocks: List<Range>,
    rmsDb: FloatArray,
    frameDur: Double,
    targetDuration: Double
  ): List<Range> {
    val totalFrames = rmsDb.size
    val maxFrames = max(6, ((targetDuration * 1.35) / frameDur).toInt())
    val minWinFrames = max(3, ((targetDuration * 0.70) / frameDur).toInt())
    val halfBreathGap = max(2, (0.11 / frameDur).toInt())
    val output = ArrayList<Range>()

    for (block in blocks) {
      var cursor = block.start
      while ((block.end - cursor) > maxFrames) {
        val winStart = min(block.end, cursor + minWinFrames)
        val winEnd = min(block.end, cursor + maxFrames)
        var bestFrame = (winStart + winEnd) / 2
        var lowestDb = 100.0f
        if (winStart <= winEnd) {
          for (f in winStart..winEnd) {
            val prev = rmsDb[max(0, f - 1)]
            val cur = rmsDb[min(totalFrames - 1, f)]
            val next = rmsDb[min(totalFrames - 1, f + 1)]
            val smooth = (prev + cur + next) / 3.0f
            if (smooth < lowestDb) {
              lowestDb = smooth
              bestFrame = f
            }
          }
        }
        var leftEnd = max(cursor + 1, bestFrame - halfBreathGap)
        while (leftEnd > cursor + 2 && rmsDb[leftEnd] <= lowestDb + 3.0f) {
          leftEnd -= 1
        }
        var rightStart = min(block.end, bestFrame + halfBreathGap + 1)
        while (rightStart < block.end - 2 && rmsDb[rightStart] <= lowestDb + 3.0f) {
          rightStart += 1
        }

        output.add(Range(cursor, leftEnd))
        cursor = rightStart
      }
      if (cursor <= block.end) output.add(Range(cursor, block.end))
    }
    return output
  }

  // endregion
}
