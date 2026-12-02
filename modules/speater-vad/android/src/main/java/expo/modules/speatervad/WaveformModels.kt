package expo.modules.speatervad

import org.json.JSONArray
import org.json.JSONObject

/** 1:1 port of ios/WaveformModels.swift */
data class SentenceSegment(
  val id: String,
  val start: Double,
  val end: Double
) {
  val duration: Double
    get() = maxOf(0.0, end - start)

  fun toDictionary(): Map<String, Any?> = mapOf(
    "id" to id,
    "start" to start,
    "end" to end
  )

  fun toJson(): JSONObject = JSONObject().apply {
    put("id", id)
    put("start", start)
    put("end", end)
  }

  companion object {
    /** Swift: `"seg_\(index)_\(Int((start * 1000.0).rounded()))"` (rounded = half away from zero) */
    fun fromIndex(index: Int, start: Double, end: Double): SentenceSegment {
      val ms = swiftRounded(start * 1000.0).toLong()
      return SentenceSegment("seg_${index}_$ms", start, end)
    }

    fun fromJson(obj: JSONObject): SentenceSegment = SentenceSegment(
      obj.getString("id"),
      obj.getDouble("start"),
      obj.getDouble("end")
    )

    fun listToJson(segments: List<SentenceSegment>): String {
      val arr = JSONArray()
      for (s in segments) arr.put(s.toJson())
      return arr.toString()
    }

    fun listFromJson(raw: String): List<SentenceSegment> {
      val arr = JSONArray(raw)
      val out = ArrayList<SentenceSegment>(arr.length())
      for (i in 0 until arr.length()) out.add(fromJson(arr.getJSONObject(i)))
      return out
    }
  }
}

class WaveformData(
  val amplitudes: FloatArray,
  val dbLevels: FloatArray,
  val peakDBLevels: FloatArray,
  val duration: Double,
  val samplesPerSecond: Int,
  val averageNoiseFloorDB: Float,
  val peakDB: Float
) {
  /** Same keys as Swift Codable synthesis. */
  fun toJsonString(): String {
    val sb = StringBuilder(amplitudes.size * 30 + 256)
    sb.append('{')
    sb.append("\"amplitudes\":"); appendFloatArray(sb, amplitudes); sb.append(',')
    sb.append("\"dbLevels\":"); appendFloatArray(sb, dbLevels); sb.append(',')
    sb.append("\"peakDBLevels\":"); appendFloatArray(sb, peakDBLevels); sb.append(',')
    sb.append("\"duration\":").append(jsonNumber(duration)).append(',')
    sb.append("\"samplesPerSecond\":").append(samplesPerSecond).append(',')
    sb.append("\"averageNoiseFloorDB\":").append(jsonNumber(averageNoiseFloorDB.toDouble())).append(',')
    sb.append("\"peakDB\":").append(jsonNumber(peakDB.toDouble()))
    sb.append('}')
    return sb.toString()
  }

  companion object {
    fun fromJsonString(raw: String): WaveformData {
      val obj = JSONObject(raw)
      return WaveformData(
        amplitudes = readFloatArray(obj.getJSONArray("amplitudes")),
        dbLevels = readFloatArray(obj.getJSONArray("dbLevels")),
        peakDBLevels = readFloatArray(obj.getJSONArray("peakDBLevels")),
        duration = obj.getDouble("duration"),
        samplesPerSecond = obj.getInt("samplesPerSecond"),
        averageNoiseFloorDB = obj.getDouble("averageNoiseFloorDB").toFloat(),
        peakDB = obj.getDouble("peakDB").toFloat()
      )
    }

    private fun appendFloatArray(sb: StringBuilder, arr: FloatArray) {
      sb.append('[')
      for (i in arr.indices) {
        if (i > 0) sb.append(',')
        sb.append(jsonNumber(arr[i].toDouble(), arr[i]))
      }
      sb.append(']')
    }

    private fun jsonNumber(value: Double, asFloat: Float? = null): String {
      if (value.isNaN() || value.isInfinite()) return "0"
      return asFloat?.toString() ?: value.toString()
    }

    private fun readFloatArray(arr: JSONArray): FloatArray {
      val out = FloatArray(arr.length())
      for (i in 0 until arr.length()) out[i] = arr.getDouble(i).toFloat()
      return out
    }
  }
}

enum class SoundDetectionSensitivity(val rawValue: String) {
  NOISY("noisy"),
  NORMAL("normal"),
  QUIET("quiet");

  val thresholdDb: Float
    get() = when (this) {
      NOISY -> -32.0f
      NORMAL -> -38.0f
      QUIET -> -44.0f
    }

  val snrMarginDb: Float
    get() = when (this) {
      NOISY -> 12.0f
      NORMAL -> 10.0f
      QUIET -> 8.0f
    }

  val exitHysteresisDb: Float
    get() = when (this) {
      NOISY -> 3.8f
      NORMAL -> 4.5f
      QUIET -> 5.0f
    }

  val backScanSeconds: Double
    get() = when (this) {
      NOISY -> 0.10
      NORMAL -> 0.12
      QUIET -> 0.16
    }

  companion object {
    fun from(raw: String?): SoundDetectionSensitivity = when (raw) {
      "veryNoisy", "noisy" -> NOISY
      "quiet", "veryQuiet" -> QUIET
      else -> NORMAL
    }

    fun fromThresholdDb(thresholdDb: Float): SoundDetectionSensitivity = when {
      thresholdDb < -41.0f -> QUIET
      thresholdDb < -35.0f -> NORMAL
      else -> NOISY
    }
  }
}

class WaveformAnalysisResult(
  val waveform: WaveformData,
  val segments: List<SentenceSegment>
)

/** Swift `Double.rounded()` = schoolbook rounding (half away from zero). */
internal fun swiftRounded(value: Double): Double =
  if (value >= 0) Math.floor(value + 0.5) else -Math.floor(-value + 0.5)
