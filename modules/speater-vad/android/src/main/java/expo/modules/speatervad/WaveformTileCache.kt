package expo.modules.speatervad

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import java.util.Objects
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/** sRGB color helpers mirroring SwiftUI `Color(red:green:blue:).opacity(x)` */
internal fun rgba(r: Double, g: Double, b: Double, a: Double = 1.0): Int =
  Color.argb(
    (a.coerceIn(0.0, 1.0) * 255.0).roundToInt(),
    (r.coerceIn(0.0, 1.0) * 255.0).roundToInt(),
    (g.coerceIn(0.0, 1.0) * 255.0).roundToInt(),
    (b.coerceIn(0.0, 1.0) * 255.0).roundToInt()
  )

internal fun Int.withOpacity(opacity: Double): Int {
  val a = Color.alpha(this) / 255.0 * opacity
  return Color.argb((a.coerceIn(0.0, 1.0) * 255.0).roundToInt(), Color.red(this), Color.green(this), Color.blue(this))
}

internal fun black(opacity: Double) = rgba(0.0, 0.0, 0.0, opacity)
internal fun white(opacity: Double) = rgba(1.0, 1.0, 1.0, opacity)

/** 1:1 port of `SpeaterThemeTokens` */
object SpeaterThemeTokens {
  val lightTrackBg = rgba(0.94, 0.94, 0.96)
  val darkTrackBg = rgba(16 / 255.0, 16 / 255.0, 18 / 255.0)
  val lightAccent = rgba(0.08, 0.45, 0.95)
  val darkAccent = rgba(56 / 255.0, 189 / 255.0, 248 / 255.0)
  val textPrimary = rgba(0.09, 0.10, 0.12)
  val textSecondary = rgba(0.42, 0.45, 0.50)
  val separator = black(0.18)
  val playerCard = rgba(0x2C / 255.0, 0x2C / 255.0, 0x2E / 255.0)
  val playerCardElevated = rgba(0x3A / 255.0, 0x3A / 255.0, 0x3C / 255.0)
  val playerHairline = white(0.12)
  val playerText = white(1.0)
  val playerTextSecondary = white(0.65)
}

/** 1:1 port of ios/WaveformTileCache.swift (FIFO tile cache, 90 tiles). */
object WaveformTileCache {
  const val tileDuration: Double = 10.0
  private const val maxTileCount = 90

  enum class TileType { DEFAULT, ACTIVE_PLAYED, ACTIVE_UNPLAYED }

  private data class CacheKey(
    val mediaHash: Int,
    val tileIndex: Int,
    val ppsInt: Int,
    val heightInt: Int,
    val scaleBucket: Int,
    val tileType: TileType,
    val isLightMode: Boolean
  )

  // Insertion-ordered → FIFO eviction identical to Swift accessOrder (append-on-insert only)
  private val cache = LinkedHashMap<CacheKey, Bitmap>()

  @Synchronized
  fun clear() {
    cache.clear()
  }

  @Synchronized
  fun tileImage(
    mediaKey: String,
    waveform: WaveformData,
    tileIndex: Int,
    pointsPerSecond: Float,
    waveformAreaH: Float,
    tileType: TileType = TileType.DEFAULT,
    scale: Float = 2.0f,
    isLightMode: Boolean = false
  ): Bitmap? {
    if (waveform.amplitudes.isEmpty() || waveform.duration <= 0) return null

    val key = CacheKey(
      mediaHash = Objects.hash(mediaKey, waveform.amplitudes.size, waveform.duration),
      tileIndex = tileIndex,
      ppsInt = Math.round(pointsPerSecond * 10.0).toInt(),
      heightInt = Math.round(waveformAreaH * 10.0).toInt(),
      scaleBucket = Math.round(scale * 10.0).toInt(),
      tileType = tileType,
      isLightMode = isLightMode
    )
    cache[key]?.let { return it }

    val image = renderTile(waveform, tileIndex, pointsPerSecond, waveformAreaH, tileType, scale, isLightMode)
    if (image != null) {
      if (cache.size >= maxTileCount && cache.isNotEmpty()) {
        val oldest = cache.keys.first()
        cache.remove(oldest)
      }
      cache[key] = image
    }
    return image
  }

  private val barPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }

  private fun renderTile(
    waveform: WaveformData,
    tileIndex: Int,
    pointsPerSecond: Float,
    waveformAreaH: Float,
    tileType: TileType,
    scale: Float,
    isLightMode: Boolean
  ): Bitmap? {
    val tileStartTime = tileIndex.toDouble() * tileDuration
    val tileEndTime = min(waveform.duration, tileStartTime + tileDuration)
    if (tileStartTime >= waveform.duration) return null

    val colWidth = 1.0f
    val colSpacing = 0.5f
    val colStep = colWidth + colSpacing
    val maxH = max(4.0f, waveformAreaH - 1.0f)

    val tileWidth = tileDuration.toFloat() * pointsPerSecond
    val widthPx = max(1, ceil(tileWidth * scale).toInt())
    val heightPx = max(1, ceil(waveformAreaH * scale).toInt())

    val bitmap = try {
      Bitmap.createBitmap(widthPx, heightPx, Bitmap.Config.ARGB_8888)
    } catch (_: Throwable) {
      return null
    }
    val canvas = Canvas(bitmap)

    val amps = waveform.amplitudes
    val totalBars = amps.size
    val samplesPerSec = totalBars.toDouble() / waveform.duration
    val timePerBar = (colStep / pointsPerSecond).toDouble()
    if (!(timePerBar > 0)) return null
    var maxAmp = amps[0]
    for (v in amps) if (v > maxAmp) maxAmp = v
    val effectivePeak = max(0.04f, maxAmp)

    barPaint.color = when (tileType) {
      TileType.DEFAULT -> if (isLightMode) black(0.38) else white(0.52)
      TileType.ACTIVE_PLAYED -> if (isLightMode) rgba(0.08, 0.45, 0.95) else rgba(56 / 255.0, 189 / 255.0, 248 / 255.0)
      TileType.ACTIVE_UNPLAYED -> if (isLightMode) black(0.75) else white(0.35)
    }

    val rect = RectF()
    var t = tileStartTime
    while (t <= tileEndTime + (timePerBar * 0.5)) {
      val relativeT = t - tileStartTime
      val barX = relativeT.toFloat() * pointsPerSecond

      val startSample = max(0, min(totalBars - 1, (t * samplesPerSec).toInt()))
      val endSample = max(0, min(totalBars - 1, ((t + timePerBar) * samplesPerSec).toInt()))

      var peakAmp = 0.0f
      if (startSample <= endSample) {
        for (s in startSample..endSample) {
          val amp = amps[s]
          if (amp > peakAmp) peakAmp = amp
        }
      } else {
        peakAmp = amps[startSample]
      }

      val rawAmp = max(0.0f, min(1.0f, peakAmp))
      val normalizedAmp = min(1.0f, rawAmp / effectivePeak)
      if (normalizedAmp > 0.015f) {
        val displayAmp = normalizedAmp.toDouble().pow(0.82).toFloat()
        val barH = max(1.5f, maxH * displayAmp)
        // CGContext origin is bottom-left → bars grow upward from the bitmap bottom
        rect.set(
          (barX - (colWidth / 2.0f)) * scale,
          heightPx - barH * scale,
          (barX - (colWidth / 2.0f)) * scale + colWidth * scale,
          heightPx.toFloat()
        )
        canvas.drawRect(rect, barPaint)
      }
      t += timePerBar
    }
    return bitmap
  }
}
