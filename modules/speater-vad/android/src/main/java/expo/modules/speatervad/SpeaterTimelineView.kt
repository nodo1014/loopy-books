package expo.modules.speatervad

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Build
import android.view.Choreographer
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.util.Locale
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/** Monotonic clock in seconds (Swift `Date()` deltas). */
private fun monoNow(): Double = System.nanoTime() / 1.0e9

/**
 * 1:1 port of `SpeaterTimelineModel` (SwiftUI ObservableObject).
 * `objectWillChange.send()` / @Published mutations → [onChange] (invalidate).
 */
class SpeaterTimelineModel(private val onChange: () -> Unit, private val onPlayingChanged: () -> Unit) {
  /**
   * mediaKey 가 "실제로" 바뀐 순간을 뷰에 알린다 (파형 비동기 로드 트리거).
   * `SpeaterVadModule` 의 `Prop("mediaKey")` 경로가 이 setter 를 거치므로
   * 디스크 접근 없이 여기서 로드를 시작할 수 있다. 기본값은 no-op.
   */
  var onMediaKeyChanged: ((String) -> Unit)? = null

  var mediaKey: String = ""
    set(v) {
      if (field == v) return
      field = v
      onMediaKeyChanged?.invoke(v)
      onChange()
    }
  var segments: List<SentenceSegment> = emptyList()
    set(v) {
      if (field == v) return
      field = v
      onChange()
    }
  var isPlaying: Boolean = false
    private set(v) { field = v; onChange(); onPlayingChanged() }
  var playbackRate: Double = 1.0
    private set(v) { field = v; onChange() }
  var duration: Double = 0.0
    set(v) {
      if (field == v) return
      field = v
      onChange()
    }
  var isLight: Boolean = true
    set(v) {
      if (field == v) return
      field = v
      onChange()
    }
  var segmentRepeatEnabled: Boolean = false
    set(v) {
      if (field == v) return
      field = v
      onChange()
    }
  var abLoopStart: Double = -1.0
    set(v) {
      if (field == v) return
      field = v
      onChange()
    }
  var abLoopEnd: Double = -1.0
    set(v) {
      if (field == v) return
      field = v
      onChange()
    }
  var bookmarks: List<Double> = emptyList()
    set(v) {
      if (field == v) return
      field = v
      onChange()
    }
  var visibleDuration: Double = 10.0
    set(v) {
      if (field == v) return
      field = v
      onChange()
    }

  private var segmentsVersion: Int = -1

  fun applySegmentsVersion(version: Int) {
    if (version == segmentsVersion) return
    val parsed = SpeaterTimelineSegmentStore.segments(version) ?: return
    segmentsVersion = version
    if (segments != parsed) {
      segments = parsed
    }
  }

  // Engine time state kept non-published while playing so 20Hz RN prop ticks never trigger rebuilds
  var currentTime: Double = 0.0
  var lastEngineTime: Double = 0.0
  var lastEngineDate: Double = monoNow()
  var seekGracePeriodUntil: Double = Double.NEGATIVE_INFINITY
  var seekTargetTime: Double = 0.0
  var preSeekTime: Double = 0.0
  var hasLandedSeekTarget: Boolean = false
  var lastSeekSnapSeq: Int = 0
  private var lastLocalSnapAt: Double = Double.NEGATIVE_INFINITY
  private var lastLocalSnapTime: Double = 0.0

  fun applySeekSnap(time: Double, seq: Int) {
    if (seq <= lastSeekSnapSeq) return
    lastSeekSnapSeq = seq
    val now = monoNow()
    // Ignore redundant JS echo of a tap/scrub snap that already updated the clock locally
    if (now - lastLocalSnapAt < 2.5 && abs(time - lastLocalSnapTime) < 0.05) {
      return
    }
    snapClock(time, holdSeek = true, fromLocalGesture = false)
  }

  fun syncEngineTime(newTime: Double) {
    val now = monoNow()
    val prev = currentTime
    currentTime = newTime

    // 1. Seek / Snap 보호 기간 (1.10초 동안 stale tick 및 overshoot 방어)
    if (now < seekGracePeriodUntil) {
      if (!hasLandedSeekTarget) {
        val movedAwayFromPre = abs(seekTargetTime - preSeekTime) <= 0.05 || abs(newTime - preSeekTime) > 0.04
        val closeToTarget = abs(newTime - seekTargetTime) <= 0.25 && movedAwayFromPre
        val landedForwardTarget =
          seekTargetTime > preSeekTime + 0.08 &&
            newTime > preSeekTime + 0.05 &&
            newTime >= seekTargetTime - 0.15 &&
            newTime <= seekTargetTime + 1.00
        val droppedToBackwardTarget =
          seekTargetTime < preSeekTime - 0.08 &&
            newTime < preSeekTime - 0.05 &&
            newTime >= seekTargetTime - 0.15 &&
            newTime <= seekTargetTime + 0.60

        if (closeToTarget || landedForwardTarget || droppedToBackwardTarget) {
          hasLandedSeekTarget = true
          lastEngineTime = newTime
          lastEngineDate = now
        }
        return
      }

      // 이미 착륙한 상태: 뒤늦게 도착하는 stale tick 무시
      val distFromTarget = newTime - seekTargetTime
      if (distFromTarget < -0.20 || distFromTarget > 1.20) return

      // 정상적인 전진 틱은 LPF로 부드럽게 흡수 (뒤로 역행 방지)
      if (isPlaying) {
        val elapsed = max(0.0, now - lastEngineDate)
        val projected = lastEngineTime + min(0.20, elapsed) * playbackRate
        val error = newTime - projected
        if (abs(error) < 0.45) {
          val smoothed = projected + (error * 0.20)
          lastEngineTime = if (newTime >= prev - 0.05) {
            max(projected, smoothed)
          } else {
            smoothed
          }
        } else if (newTime >= lastEngineTime) {
          lastEngineTime = newTime
        }
        lastEngineDate = now
      } else {
        lastEngineTime = newTime
        lastEngineDate = now
        if (abs(newTime - prev) > 0.001) onChange()
      }
      return
    }

    // 2. 일반 재생 모드 (보호 기간 만료 후)
    if (isPlaying) {
      val elapsed = max(0.0, now - lastEngineDate)
      val projected = lastEngineTime + min(0.20, elapsed) * playbackRate
      val error = newTime - projected
      if (abs(error) < 0.50) {
        val smoothed = projected + (error * 0.20)
        // 정상 전진 재생 중에는 엔진 시각이 절대 뒤로 역행(Rewind)하지 않도록 보장하여 마이크로 지터 제거
        lastEngineTime = if (newTime >= prev - 0.05) {
          max(projected, smoothed)
        } else {
          smoothed
        }
        lastEngineDate = now
        return
      }
      // Loop or seek jump
      lastEngineTime = newTime
      lastEngineDate = now
      onChange()
    } else {
      lastEngineTime = newTime
      lastEngineDate = now
      if (abs(newTime - prev) > 0.001) onChange()
    }
  }

  fun updatePlaying(playing: Boolean) {
    if (isPlaying == playing) return
    val now = monoNow()
    if (!playing) {
      if (hasLandedSeekTarget || now >= seekGracePeriodUntil) {
        val elapsed = max(0.0, now - lastEngineDate)
        val nextTime = lastEngineTime + min(0.15, elapsed) * playbackRate
        lastEngineTime = if (duration > 0) min(duration, max(0.0, nextTime)) else max(0.0, nextTime)
      }
    }
    lastEngineDate = now
    isPlaying = playing
  }

  fun updatePlaybackRate(rate: Double) {
    val safeRate = max(0.25, rate)
    if (abs(playbackRate - safeRate) <= 0.001) return
    val now = monoNow()
    if (isPlaying && now >= seekGracePeriodUntil) {
      val elapsed = max(0.0, now - lastEngineDate)
      lastEngineTime += min(0.15, elapsed) * playbackRate
      lastEngineDate = now
    }
    playbackRate = safeRate
  }

  fun snapClock(targetTime: Double, holdSeek: Boolean, fromLocalGesture: Boolean = true) {
    val now = monoNow()
    preSeekTime = lastEngineTime
    currentTime = targetTime
    lastEngineTime = targetTime
    lastEngineDate = now
    seekTargetTime = targetTime
    hasLandedSeekTarget = false
    seekGracePeriodUntil = if (holdSeek) now + 1.10 else Double.NEGATIVE_INFINITY
    if (fromLocalGesture) {
      lastLocalSnapAt = now
      lastLocalSnapTime = targetTime
    }
    onChange()
  }
}

/**
 * JS → 네이티브 세그먼트 전달 저장소 (iOS SpeaterTimelineSegmentStore 1:1).
 * 10Hz currentTime 갱신 때마다 수백~수천 개 segments 배열을 prop으로 재전달하지 않도록
 * 버전 단위로 한 번만 저장하고 prop에는 정수 버전만 싣는다.
 */
object SpeaterTimelineSegmentStore {
  private val lock = Any()
  private val store = LinkedHashMap<Int, List<SentenceSegment>>(8, 0.75f, false)

  fun set(version: Int, segments: List<SentenceSegment>) {
    synchronized(lock) {
      store[version] = segments
      while (store.size > 4) {
        val oldestKey = store.keys.firstOrNull() ?: break
        store.remove(oldestKey)
      }
    }
  }

  fun segments(version: Int): List<SentenceSegment>? = synchronized(lock) {
    store[version]
  }
}

/**
 * 1:1 port of `SpeaterTimelineExpoView` + `SpeaterTimelineRootView` + `WaveformTimelineCanvasView`.
 * All geometry is expressed in dp (== iOS points); the canvas is pre-scaled by display density.
 */
@SuppressLint("ViewConstructor")
class SpeaterTimelineExpoView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onSelectTime by EventDispatcher()
  private val onScrubTime by EventDispatcher()
  private val onLongPressWaveform by EventDispatcher()

  val model = SpeaterTimelineModel(
    onChange = { postInvalidateOnAnimation() },
    onPlayingChanged = { updateFrameLoop() }
  )

  // xpeater_audio 1:1 geometry: 48pt total = 22pt boxes (top) + 22pt waveform bars (bottom)
  private val windowDuration get() = max(2.0, model.visibleDuration)
  private val trackHeight = 48.0f
  private val boxHeight = 22.0f
  private val maxBarHeight = 22.0f
  private val snapToleranceSec = 0.28

  private val density = resources.displayMetrics.density

  // Gesture state (@State in SwiftUI)
  private var isScrubbing = false
  private var scrubStartTime = 0.0
  private var scrubPreviewTime = 0.0
  private var lastTickSecond = -1
  private var snappedBoundary: Double? = null

  init {
    WaveformCacheManager.ensureInitialized(context)
    setWillNotDraw(false)
    clipChildren = true
    setBackgroundColor(android.graphics.Color.TRANSPARENT)
    isHapticFeedbackEnabled = true
    // Prop("mediaKey") 는 model.mediaKey setter 를 거친다 → 여기서 비동기 로드를 시작.
    model.onMediaKeyChanged = { newKey -> applyMediaKey(newKey) }
  }

  // region Frame loop — smooth 60fps vsync loop while playing or scrubbing

  private var frameLoopActive = false
  private var lastFrameNanos = 0L
  private val frameCallback = object : Choreographer.FrameCallback {
    override fun doFrame(frameTimeNanos: Long) {
      if (!frameLoopActive) return
      // 32ms cap locks timeline animation to 30fps, exactly matching iOS TimelineView(.animation(minimumInterval: 1.0 / 30.0))
      // This slashes Main UI Thread CPU and GPU overhead by 50% on Android tablets
      if (frameTimeNanos - lastFrameNanos >= 32_000_000L) {
        lastFrameNanos = frameTimeNanos
        invalidate()
      }
      Choreographer.getInstance().postFrameCallback(this)
    }
  }

  private fun updateFrameLoop() {
    val shouldRun = (model.isPlaying || isScrubbing) && isAttachedToWindow
    if (shouldRun && !frameLoopActive) {
      frameLoopActive = true
      lastFrameNanos = 0L
      Choreographer.getInstance().postFrameCallback(frameCallback)
    } else if (!shouldRun && frameLoopActive) {
      frameLoopActive = false
      Choreographer.getInstance().removeFrameCallback(frameCallback)
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    // 화면 복귀/재부착 시 파형이 아직 없으면 한 번 더 비동기 로드를 시도한다
    // (분석 완료 후 새로 마운트된 뷰, 프로세스 재시작 후 복원 등).
    if (model.mediaKey != cachedWaveformKey || (cachedWaveform == null && model.mediaKey.isNotEmpty())) {
      applyMediaKey(model.mediaKey)
    }
    updateFrameLoop()
  }

  override fun onDetachedFromWindow() {
    removeCallbacks(longPressRunnable)
    frameLoopActive = false
    Choreographer.getInstance().removeFrameCallback(frameCallback)
    super.onDetachedFromWindow()
  }

  // endregion

  private fun interpolatedTime(
    now: Double,
    maxTimelineDuration: Double,
    segs: List<SentenceSegment>
  ): Double {
    if (isScrubbing) return scrubPreviewTime
    if (model.isPlaying) {
      val elapsed = max(0.0, now - model.lastEngineDate)
      if (!model.hasLandedSeekTarget && now < model.seekGracePeriodUntil && elapsed < 0.65) {
        return model.lastEngineTime
      }
      val safeElapsed = min(0.20, elapsed)
      var raw = min(maxTimelineDuration, max(0.0, model.lastEngineTime + safeElapsed * model.playbackRate))
      if (model.segmentRepeatEnabled && elapsed < 0.65) {
        val lockIdx = binarySearchSegmentIndex(segs, model.lastEngineTime)
        if (lockIdx != null) {
          val lockSeg = segs[lockIdx]
          if (model.lastEngineTime >= lockSeg.start - 0.02 && model.lastEngineTime < lockSeg.end) {
            raw = min(raw, max(lockSeg.start, lockSeg.end - 0.002))
          }
        }
      }
      return raw
    }
    return model.lastEngineTime
  }

  private fun binarySearchSegmentIndex(segments: List<SentenceSegment>, time: Double): Int? {
    if (segments.isEmpty()) return null
    var low = 0
    var high = segments.size - 1
    var candidate: Int? = null
    while (low <= high) {
      val mid = (low + high) / 2
      val seg = segments[mid]
      if (time >= seg.start && time < seg.end) return mid
      if (time < seg.start) {
        if (time >= seg.start - 0.02) candidate = mid
        high = mid - 1
      } else {
        if (time < seg.end + 0.02 && candidate == null) candidate = mid
        low = mid + 1
      }
    }
    return candidate
  }

  private fun segmentsToRender(): List<SentenceSegment> =
    if (model.segments.isNotEmpty()) model.segments
    else (WaveformCacheManager.loadLatestMemorySegments(model.mediaKey) ?: emptyList())

  private fun maxTimelineDuration(segs: List<SentenceSegment>): Double =
    max(max(model.duration, segs.lastOrNull()?.end ?: 0.0), 1.0)

  // region Drawing

  private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
  private val bitmapPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
  private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 10f }
  private val typefaceSemibold: Typeface = weightedTypeface(600)
  private val typefaceMedium: Typeface = weightedTypeface(500)
  private val tmpRect = RectF()
  private val boxRect = RectF()
  private val tileDstRect = RectF()
  private val tmpPath = Path()
  private val clipPath = Path()
  private val inactiveBlockPath = Path()
  private val activeBlockPath = Path()
  private val dividerPath = Path()
  private val tickPath = Path()
  private val trianglePath = Path()
  private var fontBaselineOffset = Float.NaN
  private val durationTextCache = HashMap<Int, String>()

  private fun weightedTypeface(weight: Int): Typeface =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      Typeface.create(Typeface.DEFAULT, weight, false)
    } else {
      if (weight >= 600) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
    }

  private val abRed = rgba(1.0, 0.23, 0.19)

  // region Waveform cache — 비동기 로드 전용. onDraw 는 디스크를 절대 건드리지 않는다 (spec §4 B-4).

  private var cachedWaveformKey: String = ""
  private var cachedWaveform: WaveformData? = null
  private var waveformLoadGeneration = 0
  private var lastWaveformLoadRequestSec: Double = Double.NEGATIVE_INFINITY

  /** mediaKey 변경 시: 메모리 캐시 즉시 조회 → 없으면 ioExecutor 에서 비동기 로드. */
  private fun applyMediaKey(newKey: String) {
    waveformLoadGeneration++ // 이전 키의 in-flight 콜백 무효화
    cachedWaveformKey = newKey
    cachedWaveform = if (newKey.isEmpty()) null else WaveformCacheManager.peekMemory(newKey)
    invalidate()
    if (cachedWaveform == null && newKey.isNotEmpty()) {
      requestWaveformLoad(newKey)
    }
  }

  /**
   * 비동기 로드 시작. 세대 카운터를 올려 이전 로드의 콜백을 버리고,
   * 완료 시 메인 스레드에서 `cachedWaveform` 을 갱신한 뒤 invalidate 한다.
   */
  private fun requestWaveformLoad(key: String) {
    if (key.isEmpty()) return
    lastWaveformLoadRequestSec = monoNow()
    val generation = ++waveformLoadGeneration
    WaveformCacheManager.loadWaveformAsync(key) { loaded ->
      if (generation == waveformLoadGeneration && key == model.mediaKey) {
        cachedWaveform = loaded
        if (loaded != null) invalidate()
      }
    }
  }

  /**
   * onDraw 경로: **메모리 캐시 조회만** 수행한다 (디스크 접근·파싱 없음).
   * 아직 로드되지 않았으면 최대 1초에 1회까지 백그라운드 재로드를 예약한다
   * (분석이 끝나 캐시가 나중에 생기는 경우 대비 — 실제 I/O 는 ioExecutor 담당).
   */
  private fun resolveWaveform(): WaveformData? {
    val key = model.mediaKey
    if (key.isEmpty()) return null
    if (key != cachedWaveformKey) {
      // setter 경로를 거치지 않은 키 변경 대비: 이전 파형을 즉시 버린다 (디스크 접근 없음)
      cachedWaveformKey = key
      cachedWaveform = null
    }
    cachedWaveform?.let { return it }
    // 메모리 캐시만 재조회: 같은 프로세스에서 분석이 방금 끝난 경우 다음 프레임에 바로 표시
    WaveformCacheManager.peekMemory(key)?.let {
      cachedWaveform = it
      return it
    }
    if (isAttachedToWindow && monoNow() - lastWaveformLoadRequestSec >= 1.0) {
      requestWaveformLoad(key)
    }
    return null
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    if (width <= 0 || height <= 0) return
    val widthDp = max(1.0f, width / density)
    val heightDp = height / density

    val segs = segmentsToRender()
    val pointsPerSecond = max(2.0f, widthDp / windowDuration.toFloat())
    val centerX = widthDp * 0.5f
    val halfWindowSec = (centerX / pointsPerSecond).toDouble()
    val maxTimelineDuration = maxTimelineDuration(segs)
    val interpolated = interpolatedTime(monoNow(), maxTimelineDuration, segs)
    val minVisibleSec = interpolated - halfWindowSec
    val maxVisibleSec = interpolated + halfWindowSec
    val waveform = resolveWaveform()
    val activeIdx = binarySearchSegmentIndex(segs, interpolated) ?: -1
    val isLight = model.isLight

    canvas.save()
    canvas.scale(density, density)
    // `.frame(height: 48)` centered inside the host bounds
    canvas.translate(0f, max(0f, (heightDp - trackHeight) / 2f))

    // clipShape(RoundedRectangle(cornerRadius: 6))
    tmpRect.set(0f, 0f, widthDp, trackHeight)
    clipPath.reset()
    clipPath.addRoundRect(tmpRect, 6f, 6f, Path.Direction.CW)
    canvas.clipPath(clipPath)

    // Track background + 0.8pt border
    fillPaint.color = if (isLight) SpeaterThemeTokens.lightTrackBg else SpeaterThemeTokens.darkTrackBg
    canvas.drawRoundRect(tmpRect, 6f, 6f, fillPaint)
    strokePaint.color = if (isLight) black(0.12) else white(0.12)
    strokePaint.strokeWidth = 0.8f
    canvas.drawRoundRect(tmpRect, 6f, 6f, strokePaint)

    drawTimelineCanvas(
      canvas = canvas,
      sizeW = widthDp,
      sizeH = trackHeight,
      waveformData = waveform,
      sentences = segs,
      currentSentenceIndex = activeIdx,
      anchorTime = interpolated,
      minVisibleSec = minVisibleSec,
      maxVisibleSec = maxVisibleSec,
      centerX = centerX,
      pointsPerSecond = pointsPerSecond,
      isLoopActive = model.segmentRepeatEnabled,
      isLightAppearance = isLight
    )

    // Central Fixed Playhead (xpeater_audio 1:1) — pure hardware-accelerated halo + core
    val haloColor = if (isLight) SpeaterThemeTokens.lightAccent.withOpacity(0.22)
    else (if (isScrubbing) rgba(0.0, 122 / 255.0, 1.0, 0.35) else white(0.35))
    fillPaint.color = haloColor
    tmpRect.set(centerX - 2.0f, 0f, centerX + 2.0f, trackHeight)
    canvas.drawRoundRect(tmpRect, 1.5f, 1.5f, fillPaint)

    fillPaint.color = if (isLight) SpeaterThemeTokens.lightAccent
    else (if (isScrubbing) SpeaterThemeTokens.darkAccent else white(1.0))
    tmpRect.set(centerX - 1f, 0f, centerX + 1f, trackHeight)
    canvas.drawRoundRect(tmpRect, 1f, 1f, fillPaint)

    canvas.restore()
  }

  private fun drawTimelineCanvas(
    canvas: Canvas,
    sizeW: Float,
    sizeH: Float,
    waveformData: WaveformData?,
    sentences: List<SentenceSegment>,
    currentSentenceIndex: Int,
    anchorTime: Double,
    minVisibleSec: Double,
    maxVisibleSec: Double,
    centerX: Float,
    pointsPerSecond: Float,
    isLoopActive: Boolean,
    isLightAppearance: Boolean
  ) {
    fun xOf(t: Double): Float = centerX + (t - anchorTime).toFloat() * pointsPerSecond

    val repeatSegBgColor = if (isLightAppearance) white(1.0) else rgba(34 / 255.0, 34 / 255.0, 38 / 255.0)
    val baselineColor = if (isLightAppearance) black(0.12) else white(0.20)
    val dividerColor = if (isLightAppearance) black(0.08) else white(0.25)

    // 0. AB 루프 반투명 틴트
    drawABRangeTint(canvas, sizeH, anchorTime, centerX, pointsPerSecond)

    // 0.5. 상단 시간 박스 ("%.1fs")
    drawSegmentBoxes(canvas, sizeW, sentences, currentSentenceIndex, anchorTime, minVisibleSec, maxVisibleSec, centerX, pointsPerSecond, isLightAppearance)

    val baselineY = sizeH - 2.0f
    val maxBarH = max(2.0f, maxBarHeight)
    val activeIdx: Int? = if (currentSentenceIndex >= 0 && currentSentenceIndex < sentences.size) currentSentenceIndex else null

    inactiveBlockPath.reset()
    activeBlockPath.reset()
    dividerPath.reset()

    val startSegIdx = lowerVisibleIndex(sentences, minVisibleSec)
    for (idx in startSegIdx until sentences.size) {
      val seg = sentences[idx]
      if (seg.start > maxVisibleSec + 4.0) break
      val startX = xOf(seg.start)
      val endX = xOf(seg.end)
      if (!(endX >= -4.0f && startX <= sizeW + 4.0f)) continue

      val segW = max(2.0f, endX - startX)
      val blockTop = max(0.0f, baselineY - maxBarHeight)
      if (idx == activeIdx) {
        activeBlockPath.addRect(startX, blockTop, startX + segW, blockTop + maxBarHeight, Path.Direction.CW)
      } else {
        inactiveBlockPath.addRect(startX, blockTop, startX + segW, blockTop + maxBarHeight, Path.Direction.CW)
      }
      dividerPath.addRect(endX - 0.75f, blockTop, endX, blockTop + maxBarHeight, Path.Direction.CW)
    }

    if (!inactiveBlockPath.isEmpty) {
      fillPaint.color = repeatSegBgColor
      canvas.drawPath(inactiveBlockPath, fillPaint)
      if (isLightAppearance) {
        strokePaint.color = black(0.08)
        strokePaint.strokeWidth = 0.6f
        canvas.drawPath(inactiveBlockPath, strokePaint)
      }
    }

    if (!activeBlockPath.isEmpty) {
      fillPaint.color = if (isLightAppearance) rgba(0.08, 0.45, 0.95, 0.12)
      else (if (isLoopActive) rgba(40 / 255.0, 40 / 255.0, 44 / 255.0) else white(0.08))
      canvas.drawPath(activeBlockPath, fillPaint)
      if (isLightAppearance) {
        strokePaint.color = rgba(0.08, 0.45, 0.95, 0.50)
        strokePaint.strokeWidth = 0.8f
        canvas.drawPath(activeBlockPath, strokePaint)
      }
      if (activeIdx != null && activeIdx < sentences.size) {
        val activeSeg = sentences[activeIdx]
        val startX = xOf(activeSeg.start)
        val endX = xOf(activeSeg.end)
        val blockEndX = min(endX, centerX)
        val blockClipW = if (centerX >= startX) max(0.0f, blockEndX - startX) else 0.0f
        if (blockClipW > 0) {
          canvas.save()
          canvas.clipRect(startX, 0f, startX + blockClipW, sizeH)
          fillPaint.color = if (isLightAppearance) rgba(0.08, 0.45, 0.95, 0.10)
          else (if (isLoopActive) SpeaterThemeTokens.darkAccent.withOpacity(0.24) else white(0.14))
          canvas.drawPath(activeBlockPath, fillPaint)
          canvas.restore()
        }
      }
    }

    if (!dividerPath.isEmpty) {
      fillPaint.color = dividerColor
      canvas.drawPath(dividerPath, fillPaint)
    }

    // 3. 바닥 0dB 수평 기준선
    fillPaint.color = baselineColor
    canvas.drawRect(0f, baselineY - 0.4f, sizeW, baselineY + 0.4f, fillPaint)

    // 4. 3-종 타일 캐시 블릿 (xpeater_audio 1:1)
    val visibleSpanSec = max(2.0, maxVisibleSec - minVisibleSec)
    if (waveformData != null && waveformData.duration > 0 && waveformData.amplitudes.isNotEmpty()) {
      drawCachedWaveformTiles(
        canvas, waveformData, baselineY, maxBarH,
        if (activeIdx != null && activeIdx < sentences.size) sentences[activeIdx] else null,
        anchorTime, minVisibleSec, maxVisibleSec, centerX, pointsPerSecond, isLightAppearance
      )
    }

    // 5. 상하단 눈금자
    drawRulersAndTicks(canvas, sizeW, sizeH, visibleSpanSec, anchorTime, minVisibleSec, maxVisibleSec, centerX, pointsPerSecond, isLightAppearance)

    // 6. A-B 마커 및 트랙마크 핀 (빨간줄 + 상단 작은 빨간 역삼각형)
    drawABMarkers(canvas, sizeH, anchorTime, minVisibleSec, maxVisibleSec, centerX, pointsPerSecond)
    val redColor = Color.rgb(255, 59, 48) // #FF3B30
    fillPaint.color = redColor
    for (mark in model.bookmarks) {
      if (mark >= minVisibleSec && mark <= maxVisibleSec) {
        val mx = xOf(mark)
        // 1. 파형 관통 빨간 줄 (두께 1.5dp)
        canvas.drawRect(mx - 0.75f, 5.5f, mx + 0.75f, sizeH, fillPaint)

        // 2. 상단 아주 작은 빨간 역삼각형 (▼)
        trianglePath.reset()
        trianglePath.moveTo(mx - 3.5f, 0f)
        trianglePath.lineTo(mx + 3.5f, 0f)
        trianglePath.lineTo(mx, 5.5f)
        trianglePath.close()
        canvas.drawPath(trianglePath, fillPaint)
      }
    }
  }

  private fun lowerVisibleIndex(sentences: List<SentenceSegment>, minVisibleSec: Double): Int {
    var startIdx = 0
    if (sentences.isNotEmpty()) {
      var low = 0
      var high = sentences.size - 1
      while (low <= high) {
        val mid = (low + high) / 2
        if (sentences[mid].end < minVisibleSec) {
          low = mid + 1
        } else {
          startIdx = mid
          high = mid - 1
        }
      }
    }
    return startIdx
  }

  private fun drawABRangeTint(canvas: Canvas, sizeH: Float, anchorTime: Double, centerX: Float, pps: Float) {
    val a = model.abLoopStart
    val b = model.abLoopEnd
    if (!(b > a && a >= 0)) return
    val aX = centerX + (a - anchorTime).toFloat() * pps
    val bX = centerX + (b - anchorTime).toFloat() * pps
    val rangeWidth = max(2f, bX - aX)
    fillPaint.color = abRed.withOpacity(0.12)
    canvas.drawRect(aX, 0f, aX + rangeWidth, sizeH, fillPaint)
    if (anchorTime >= a && anchorTime <= b) {
      val progressWidth = max(0f, min(rangeWidth, (anchorTime - a).toFloat() * pps))
      fillPaint.color = abRed.withOpacity(0.16)
      canvas.drawRect(aX, 0f, aX + progressWidth, sizeH, fillPaint)
    }
  }

  private fun formatDuration(seconds: Double): String {
    if (!seconds.isFinite()) return "0.0s"
    val deciSec = (seconds * 10.0).toInt()
    var cached = durationTextCache[deciSec]
    if (cached == null) {
      cached = String.format(Locale.US, "%.1fs", seconds)
      durationTextCache[deciSec] = cached
    }
    return cached
  }

  private fun drawSegmentBoxes(
    canvas: Canvas,
    sizeW: Float,
    sentences: List<SentenceSegment>,
    currentSentenceIndex: Int,
    anchorTime: Double,
    minVisibleSec: Double,
    maxVisibleSec: Double,
    centerX: Float,
    pps: Float,
    isLightAppearance: Boolean
  ) {
    if (sentences.isEmpty()) return
    val startIdx = lowerVisibleIndex(sentences, minVisibleSec)

    val activeBgColor = if (isLightAppearance) rgba(0.85, 0.91, 0.99) else SpeaterThemeTokens.playerCardElevated
    val inactiveBgColor = if (isLightAppearance) white(1.0) else SpeaterThemeTokens.playerCard
    val activeProgressColor = if (isLightAppearance) SpeaterThemeTokens.lightAccent.withOpacity(0.28)
    else SpeaterThemeTokens.darkAccent.withOpacity(0.38)
    val borderColor = if (isLightAppearance) SpeaterThemeTokens.separator.withOpacity(0.45)
    else SpeaterThemeTokens.playerHairline

    val blockMargin = 1.5f
    for (i in startIdx until sentences.size) {
      val seg = sentences[i]
      if (seg.start > maxVisibleSec) break

      val rawWidth = seg.duration.toFloat() * pps
      val boxWidth = max(4.0f, rawWidth - blockMargin)
      val startX = centerX + (seg.start - anchorTime).toFloat() * pps + (blockMargin * 0.5f)
      if (!(startX + boxWidth >= -4.0f && startX <= sizeW + 4.0f)) continue

      val isLoopTargetActive = i == currentSentenceIndex
      val fillRatio = if (!isLoopTargetActive || seg.duration <= 0) 0f
      else min(1.0, max(0.0, (anchorTime - seg.start) / seg.duration)).toFloat()

      boxRect.set(startX, 2.0f, startX + boxWidth, 2.0f + boxHeight)
      fillPaint.color = if (isLoopTargetActive) activeBgColor else inactiveBgColor
      canvas.drawRoundRect(boxRect, 4f, 4f, fillPaint)

      if (isLoopTargetActive && fillRatio > 0) {
        canvas.save()
        tmpPath.reset()
        tmpPath.addRoundRect(boxRect, 4f, 4f, Path.Direction.CW)
        canvas.clipPath(tmpPath)
        fillPaint.color = activeProgressColor
        canvas.drawRect(startX, 2.0f, startX + boxWidth * fillRatio, 2.0f + boxHeight, fillPaint)
        canvas.restore()
      }

      strokePaint.color = borderColor
      strokePaint.strokeWidth = 0.8f
      canvas.drawRoundRect(boxRect, 4f, 4f, strokePaint)

      if (boxWidth >= 14) {
        val displayText = formatDuration(seg.duration)
        textPaint.color = if (isLoopTargetActive) {
          if (isLightAppearance) SpeaterThemeTokens.textPrimary else SpeaterThemeTokens.playerText
        } else {
          if (isLightAppearance) SpeaterThemeTokens.textSecondary else SpeaterThemeTokens.playerTextSecondary
        }
        textPaint.typeface = if (isLoopTargetActive) typefaceSemibold else typefaceMedium
        val innerLeft = boxRect.left + 4f
        val innerRight = boxRect.right - 4f
        val innerW = innerRight - innerLeft
        if (innerW > 2) {
          canvas.save()
          canvas.clipRect(innerLeft, boxRect.top, innerRight, boxRect.bottom)
          val textW = textPaint.measureText(displayText)
          val drawX = innerLeft + max(0f, (innerW - textW) * 0.5f)
          val baselineOffset = if (!fontBaselineOffset.isNaN()) fontBaselineOffset else {
            val fm = textPaint.fontMetrics
            val off = (fm.ascent + fm.descent) * 0.5f
            fontBaselineOffset = off
            off
          }
          val baseline = boxRect.top + boxHeight * 0.5f - baselineOffset
          canvas.drawText(displayText, drawX, baseline, textPaint)
          canvas.restore()
        }
      }
    }
  }

  private fun drawRulersAndTicks(
    canvas: Canvas,
    sizeW: Float,
    sizeH: Float,
    visibleSpanSec: Double,
    anchorTime: Double,
    minVisibleSec: Double,
    maxVisibleSec: Double,
    centerX: Float,
    pps: Float,
    isLightAppearance: Boolean
  ) {
    fillPaint.color = if (isLightAppearance) black(0.10) else white(0.12)
    canvas.drawRect(0f, 0f, sizeW, 0.6f, fillPaint)
    canvas.drawRect(0f, sizeH - 0.6f, sizeW, sizeH, fillPaint)

    val tickSpacing = if (visibleSpanSec <= 12.0) 1.0 else (if (visibleSpanSec <= 28.0) 2.0 else 5.0)
    val majorSpacing = if (visibleSpanSec <= 12.0) 5.0 else 10.0
    val firstTick = ceil(max(0.0, minVisibleSec) / tickSpacing) * tickSpacing
    var t = firstTick
    tickPath.reset()
    while (t <= maxVisibleSec) {
      val tickX = centerX + (t - anchorTime).toFloat() * pps
      if (tickX >= 0 && tickX <= sizeW) {
        val isMajor = abs(t % majorSpacing) < 0.01
        val tickH = if (isMajor) 5.0f else 3.0f
        tickPath.addRect(tickX - 0.35f, 0f, tickX + 0.35f, tickH, Path.Direction.CW)
        tickPath.addRect(tickX - 0.35f, sizeH - tickH, tickX + 0.35f, sizeH, Path.Direction.CW)
      }
      t += tickSpacing
    }
    if (!tickPath.isEmpty) {
      fillPaint.color = if (isLightAppearance) black(0.25) else white(0.25)
      canvas.drawPath(tickPath, fillPaint)
    }
  }

  private fun drawCachedWaveformTiles(
    canvas: Canvas,
    waveform: WaveformData,
    baselineY: Float,
    maxBarH: Float,
    activeSeg: SentenceSegment?,
    anchorTime: Double,
    minVisibleSec: Double,
    maxVisibleSec: Double,
    centerX: Float,
    pps: Float,
    isLightAppearance: Boolean
  ) {
    val tileDuration = WaveformTileCache.tileDuration
    val startTile = max(0, floor(minVisibleSec / tileDuration).toInt())
    val endTile = ceil(maxVisibleSec / tileDuration).toInt()
    val tileWidth = tileDuration.toFloat() * pps
    val tileTopY = baselineY - maxBarH
    val mediaKey = model.mediaKey
    val dst = tileDstRect

    fun tile(idx: Int, type: WaveformTileCache.TileType) = WaveformTileCache.tileImage(
      mediaKey = mediaKey,
      waveform = waveform,
      tileIndex = idx,
      pointsPerSecond = pps,
      waveformAreaH = maxBarH,
      tileType = type,
      scale = density,
      isLightMode = isLightAppearance
    )

    for (tileIdx in startTile..endTile) {
      val tileStartSec = tileIdx.toDouble() * tileDuration
      if (tileStartSec >= waveform.duration) break
      val tileX = centerX + (tileStartSec - anchorTime).toFloat() * pps
      dst.set(tileX, tileTopY, tileX + tileWidth, tileTopY + maxBarH)
      val overlaps = activeSeg != null && activeSeg.end > tileStartSec && activeSeg.start < (tileStartSec + tileDuration)

      tile(tileIdx, WaveformTileCache.TileType.DEFAULT)?.let { img ->
        if (overlaps) {
          val segStartX = centerX + (activeSeg!!.start - anchorTime).toFloat() * pps
          val segEndX = centerX + (activeSeg.end - anchorTime).toFloat() * pps
          val leftW = max(0f, min(tileX + tileWidth, segStartX) - tileX)
          if (leftW > 0.5f) {
            canvas.save()
            canvas.clipRect(tileX, tileTopY, tileX + leftW, tileTopY + maxBarH)
            canvas.drawBitmap(img, null, dst, bitmapPaint)
            canvas.restore()
          }
          val rightStart = max(tileX, segEndX)
          val rightW = max(0f, (tileX + tileWidth) - rightStart)
          if (rightW > 0.5f) {
            canvas.save()
            canvas.clipRect(rightStart, tileTopY, rightStart + rightW, tileTopY + maxBarH)
            canvas.drawBitmap(img, null, dst, bitmapPaint)
            canvas.restore()
          }
        } else {
          canvas.drawBitmap(img, null, dst, bitmapPaint)
        }
      }

      if (!overlaps) continue
      val seg = activeSeg!!
      val segStartX = centerX + (seg.start - anchorTime).toFloat() * pps
      val segEndX = centerX + (seg.end - anchorTime).toFloat() * pps

      val playedRightX = min(centerX, segEndX)
      if (playedRightX > segStartX) {
        val playedW = max(0f, min(tileX + tileWidth, playedRightX) - max(tileX, segStartX))
        if (playedW > 0) {
          tile(tileIdx, WaveformTileCache.TileType.ACTIVE_PLAYED)?.let { img ->
            val left = max(tileX, segStartX)
            canvas.save()
            canvas.clipRect(left, tileTopY, left + playedW, tileTopY + maxBarH)
            canvas.drawBitmap(img, null, dst, bitmapPaint)
            canvas.restore()
          }
        }
      }

      val unplayedLeftX = max(centerX, segStartX)
      if (segEndX > unplayedLeftX) {
        val unplayedW = max(0f, min(tileX + tileWidth, segEndX) - max(tileX, unplayedLeftX))
        if (unplayedW > 0) {
          tile(tileIdx, WaveformTileCache.TileType.ACTIVE_UNPLAYED)?.let { img ->
            val left = max(tileX, unplayedLeftX)
            canvas.save()
            canvas.clipRect(left, tileTopY, left + unplayedW, tileTopY + maxBarH)
            canvas.drawBitmap(img, null, dst, bitmapPaint)
            canvas.restore()
          }
        }
      }
    }
  }

  private fun drawABMarkers(
    canvas: Canvas,
    sizeH: Float,
    anchorTime: Double,
    minVisibleSec: Double,
    maxVisibleSec: Double,
    centerX: Float,
    pps: Float
  ) {
    val a = model.abLoopStart
    val b = model.abLoopEnd
    if (!(b > a && a >= 0)) return
    for (pinTime in doubleArrayOf(a, b)) {
      if (!(pinTime >= minVisibleSec - 2.0 && pinTime <= maxVisibleSec + 2.0)) continue
      val pinX = centerX + (pinTime - anchorTime).toFloat() * pps
      tmpPath.reset()
      tmpPath.moveTo(pinX - 4.5f, 0f)
      tmpPath.lineTo(pinX + 4.5f, 0f)
      tmpPath.lineTo(pinX, 7f)
      tmpPath.close()
      fillPaint.color = abRed
      canvas.drawPath(tmpPath, fillPaint)
      fillPaint.color = abRed.withOpacity(0.85)
      canvas.drawRect(pinX - 0.5f, 7f, pinX + 0.5f, 7f + max(0f, sizeH - 7f), fillPaint)
    }
  }

  // endregion

  // region Gestures — onLongPressGesture(0.35s) + simultaneous SpatialTapGesture + DragGesture(minimumDistance: 5)

  private var downX = 0f
  private var downY = 0f
  private var longPressFired = false
  private var gestureActive = false
  private val longPressRunnable = Runnable {
    if (!gestureActive || isScrubbing) return@Runnable
    longPressFired = true
    haptic(HapticStyle.MEDIUM)
    onLongPressWaveform(mapOf())
  }

  private enum class HapticStyle { LIGHT, MEDIUM, SELECTION }

  private fun haptic(style: HapticStyle) {
    val constant = when (style) {
      HapticStyle.LIGHT -> HapticFeedbackConstants.KEYBOARD_TAP
      HapticStyle.MEDIUM -> HapticFeedbackConstants.LONG_PRESS
      HapticStyle.SELECTION -> HapticFeedbackConstants.CLOCK_TICK
    }
    performHapticFeedback(constant)
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    val xDp = event.x / density
    val yDp = event.y / density
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = xDp
        downY = yDp
        longPressFired = false
        gestureActive = true
        parent?.requestDisallowInterceptTouchEvent(true)
        removeCallbacks(longPressRunnable)
        postDelayed(longPressRunnable, 350L)
        return true
      }
      MotionEvent.ACTION_MOVE -> {
        if (!gestureActive) return true
        val dx = xDp - downX
        val dy = yDp - downY
        val absDx = abs(dx)
        val absDy = abs(dy)
        if (!isScrubbing && !longPressFired && absDx >= 12f && absDx > absDy * 1.2f) {
          removeCallbacks(longPressRunnable)
          parent?.requestDisallowInterceptTouchEvent(true)
          // MUST capture live interpolated time BEFORE setting isScrubbing = true (which returns scrubPreviewTime)
          val segs = segmentsToRender()
          val interpolated = interpolatedTime(monoNow(), maxTimelineDuration(segs), segs)
          scrubStartTime = interpolated
          scrubPreviewTime = interpolated
          lastTickSecond = interpolated.toInt()
          isScrubbing = true
          haptic(HapticStyle.SELECTION)
          updateFrameLoop()
        }
        if (isScrubbing) handleDragChanged(dx)
        return true
      }
      MotionEvent.ACTION_UP -> {
        removeCallbacks(longPressRunnable)
        if (!gestureActive) return true
        gestureActive = false
        if (isScrubbing) {
          handleDragEnded()
        } else if (!longPressFired) {
          handleTap(xDp)
        }
        parent?.requestDisallowInterceptTouchEvent(false)
        return true
      }
      MotionEvent.ACTION_CANCEL -> {
        removeCallbacks(longPressRunnable)
        gestureActive = false
        if (isScrubbing) handleDragEnded()
        parent?.requestDisallowInterceptTouchEvent(false)
        return true
      }
    }
    return true
  }

  private fun handleTap(xDp: Float) {
    if (isScrubbing) return
    val segs = segmentsToRender()
    val maxDur = maxTimelineDuration(segs)
    val pps = max(2.0f, max(1.0f, width / density) / windowDuration.toFloat())
    val centerX = max(1.0f, width / density) * 0.5f
    if (pps <= 0) return
    val interpolated = interpolatedTime(monoNow(), maxDur, segs)
    val tappedTime = interpolated + ((xDp - centerX) / pps).toDouble()
    val matchIndex = binarySearchSegmentIndex(segs, tappedTime)
    haptic(HapticStyle.LIGHT)
    if (matchIndex != null) {
      val seg = segs[matchIndex]
      model.snapClock(seg.start, holdSeek = true)
      onSelectTime(mapOf("time" to seg.start, "segmentIndex" to matchIndex))
    } else {
      val clamped = max(0.0, min(maxDur, tappedTime))
      model.snapClock(clamped, holdSeek = true)
      onSelectTime(mapOf("time" to clamped, "segmentIndex" to -1))
    }
  }

  private fun handleDragChanged(translationXDp: Float) {
    val segs = segmentsToRender()
    val maxDur = maxTimelineDuration(segs)
    val pps = max(2.0f, max(1.0f, width / density) / windowDuration.toFloat())
    val deltaSec = -(translationXDp / pps).toDouble()
    var candidate = min(max(0.0, scrubStartTime + deltaSec), maxDur)

    var snapped: Double? = null
    for (seg in segs) {
      if (abs(seg.start - candidate) <= snapToleranceSec * 0.45) {
        snapped = seg.start
        candidate = seg.start
        break
      }
    }
    if (snapped != null) {
      if (snappedBoundary != snapped) {
        snappedBoundary = snapped
        haptic(HapticStyle.MEDIUM)
      }
    } else {
      snappedBoundary = null
      val secBucket = candidate.toInt()
      if (secBucket != lastTickSecond) {
        lastTickSecond = secBucket
        haptic(HapticStyle.SELECTION)
      }
    }
    scrubPreviewTime = candidate
    invalidate()
    onScrubTime(mapOf("time" to candidate, "phase" to "changed"))
  }

  private fun handleDragEnded() {
    val finalTime = scrubPreviewTime
    isScrubbing = false
    snappedBoundary = null
    updateFrameLoop()
    model.snapClock(finalTime, holdSeek = true)
    onScrubTime(mapOf("time" to finalTime, "phase" to "ended"))
  }

  // endregion
}
